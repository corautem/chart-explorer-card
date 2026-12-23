// Headless Chromium checks of the test page: screenshots plus scripted clicks.
// Usage: npm run check            (all checks)
//        npm run check -- --perf  (also the load check)
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';

const OUT = 'dev-output/screens';
mkdirSync(OUT, { recursive: true });
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

const server = await createServer({ configFile: 'vite.config.ts', logLevel: 'error' });
await server.listen();
const base = 'http://127.0.0.1:5173/';
const browser = await chromium.launch({
  executablePath: '/usr/bin/chromium',
  args: ['--no-sandbox', '--enable-precise-memory-info', '--js-flags=--expose-gc'],
});

async function open(query = '', viewport = { width: 820, height: 1000 }, extra = {}) {
  const context = await browser.newContext({ viewport, acceptDownloads: true, deviceScaleFactor: 1, locale: 'en-GB', ...extra });
  // The checks read the help under every setting; a page opened with help=default starts as a new user's editor does.
  if (!query.includes('help=default')) {
    await context.addInitScript(() => {
      if (sessionStorage.getItem('__help')) return;
      sessionStorage.setItem('__help', '1');
      localStorage.setItem('chart-explorer-card-editor-help', 'on');
    });
  }
  // Seasonal effects would draw over the pictures on their four days; the effects checks name the setting in their query.
  if (!query.includes('effects')) await context.addInitScript(() => localStorage.setItem('chart-explorer-card-effects', 'off'));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto(base + query);
  return { page, context, errors };
}

const card = (n = 1) => `.slot:nth-of-type(${n}) chart-explorer-card`;
const label = async (page, n = 1) => (await page.locator(`${card(n)} .label`).innerText()).replace(/\s*\n\s*/g, ' ');
// Picks a quick range from the top of the Presets menu.
async function quick(page, id, n = 1) {
  await page.locator(`${card(n)} .with-icon`).click();
  await page.locator(`${card(n)} .menu .chips button`, { hasText: id }).first().click();
}
// The quick range marked as picked at the top of the Presets menu.
async function activeQuick(page, n = 1) {
  await page.locator(`${card(n)} .with-icon`).click();
  const active = page.locator(`${card(n)} .menu .chips button.active`);
  const text = (await active.count()) ? (await active.textContent()).trim() : '';
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  return text;
}
// Waits for the first card's first load, then wraps its callWS: window.__calls counts
// calls and window.__mode makes them 'ok', 'fail' (after 20 ms), 'failnow' or 'slow' (1.5 s).
async function instrument(page) {
  await page.waitForFunction((sel) => document.querySelector(sel)?._data && !document.querySelector(sel)._loading, card());
  await page.waitForTimeout(300);
  await page.evaluate((sel) => {
    const hass = document.querySelector(sel)._hass;
    const original = hass.callWS.bind(hass);
    window.__calls = 0;
    window.__mode = 'ok';
    hass.callWS = (msg) => {
      window.__calls++;
      if (window.__mode === 'fail') return new Promise((_, rej) => setTimeout(() => rej({ code: 'unknown_error', message: 'Simulated failure' }), 20));
      if (window.__mode === 'failnow') return Promise.reject({ code: 'unknown_error', message: 'Simulated failure' });
      if (window.__mode === 'slow') return new Promise((r) => setTimeout(r, 1500)).then(() => original(msg));
      return original(msg);
    };
  }, card());
}
// Drags the first card's chart from one fraction of its width to another.
async function drag(page, from = 0.1, to = 0.95) {
  const box = await page.locator(`${card()} .chart-wrap`).boundingBox({ timeout: 5000 });
  await page.mouse.move(box.x + box.width * from, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * to, box.y + box.height * 0.5, { steps: 8 });
  await page.mouse.up();
}
const within = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`timeout: ${what}`)), ms))]);
try {
  // ---- Screenshots ----
  for (const theme of ['light', 'dark']) {
    const { page, context, errors } = await open(`?theme=${theme}&live=0`);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/desktop-${theme}.png`, fullPage: true });
    check(`page loads without errors (${theme})`, errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    const { page, context } = await open('?width=390&live=0', { width: 420, height: 1100 }, { hasTouch: true, isMobile: true });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/phone-light.png`, fullPage: true });
    check('narrow card: no quick ranges in the toolbar', (await page.locator(`${card(1)} .toolbar .quick`).count()) === 0);
    const short = (await page.locator(`${card(1)} .with-icon`).innerText()).trim();
    check('narrow card: the menu button names the window briefly', short === '24h', short);
    check('narrow card: the dates are not cut short', (await page.locator(`${card(1)} .toolbar.shrink`).count()) === 0);
    await page.locator(`${card(1)} .with-icon`).click();
    const quickInMenu = await page.locator(`${card(1)} .menu .chips button`, { hasText: '24h' }).count();
    check('narrow card: menu lists the quick ranges', quickInMenu === 1);
    await page.screenshot({ path: `${OUT}/phone-menu.png`, fullPage: true });
    await context.close();
  }

  // ---- Interaction ----
  {
    const { page, context, errors } = await open('?only=1&live=0&delay=150');
    await page.waitForTimeout(1200);
    const first = await label(page);
    check('label shows the range', /\d{2}:\d{2} - /.test(first), first);
    const values = await page.locator(`${card()} .item`).count();
    check('values row has one item per entity', values === 4, String(values));

    await quick(page, '7d');
    await page.waitForTimeout(900);
    const ws = await page.evaluate(() => window.__wsLog.map((m) => `${m.type}:${m.period ?? ''}`));
    check('7d loads 5-minute statistics', ws.includes('recorder/statistics_during_period:5minute'), ws.slice(-3).join(', '));
    const sevenDays = await label(page);

    await page.locator(`${card()} .icon-button[aria-label="Previous period"]`).click();
    await page.waitForTimeout(900);
    const previous = await label(page);
    check('previous arrow moves the window back', previous !== sevenDays, previous);

    await page.locator(`${card()} .toolbar button`, { hasText: 'Now' }).click();
    await page.waitForTimeout(900);
    const active = await activeQuick(page);
    check('Now returns to the live 7d window', active === '7d', active);

    await page.locator(`${card()} .with-icon`).click();
    await page.locator(`${card()} .menu button`, { hasText: 'Last week' }).click();
    await page.waitForTimeout(900);
    const lastWeek = await label(page);
    check('Last week runs Monday 00:00 to Sunday 23:59 (en-GB)', /^Mon .* 00:00 - Sun .* 23:59$/.test(lastWeek), lastWeek);
    await page.screenshot({ path: `${OUT}/last-week.png` });
    const chartLabel = () => page.locator(`${card()} .chart`).first().getAttribute('aria-label');
    const weekLabel = await chartLabel();
    check('chart container is an image with a label naming the range', (await page.locator(`${card()} .chart[role="img"]`).count()) === 1 && !!weekLabel && weekLabel.includes(lastWeek), weekLabel ?? '');

    await quick(page, '24h');
    await page.waitForTimeout(900);
    check('chart label changes after a range is picked', (await chartLabel()) !== weekLabel);
    // Open a menu: no element may claim a menu role without the arrow-key handling it promises.
    await page.locator(`${card()} .with-icon`).click();
    check('open menu has no role menu, menuitem or menuitemradio', (await page.locator(`${card()} [role="menu"], ${card()} [role="menuitem"], ${card()} [role="menuitemradio"]`).count()) === 0);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    const box = await page.locator(`${card()} .chart-wrap`).boundingBox();
    const before = await label(page);
    await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.4);
    await page.waitForTimeout(150);
    const hoverValues = await page.locator(`${card()} .values`).innerText();
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.4);
    await page.waitForTimeout(150);
    const hoverValues2 = await page.locator(`${card()} .values`).innerText();
    check('values follow the cursor', hoverValues !== hoverValues2);
    await page.screenshot({ path: `${OUT}/hover.png` });

    const span = (text) => {
      const [a, b] = text.split(' - ');
      return { a, b };
    };
    const windowLength = () => page.evaluate((sel) => {
      const el = document.querySelector(sel);
      return el._window.end - el._window.start;
    }, card());
    const lengthBefore = await windowLength();

    // Drag right: the window moves back in time and keeps its length; data for
    // the newly shown part is requested while the drag is still going.
    const requestsBefore = await page.evaluate(() => window.__wsLog.length);
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5, { steps: 5 });
    await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.5, { steps: 5 });
    await page.waitForTimeout(400);
    const requestedDuring = (await page.evaluate(() => window.__wsLog.length)) > requestsBefore;
    const drawnDuring = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      return el._data.window.start < el._preview.start;
    }, card());
    check('data loads while dragging, not only after letting go', requestedDuring && drawnDuring);
    const during = await label(page);
    await page.screenshot({ path: `${OUT}/drag-pan.png` });
    await page.mouse.up();
    await page.waitForTimeout(900);
    const panned = await label(page);
    check('the label follows a drag while it happens', during !== before, during);
    check('dragging moves the window back in time', panned !== before && span(panned).a !== span(before).a, panned);
    check('dragging keeps the window length', Math.abs((await windowLength()) - lengthBefore) < 1000);

    // Shift + drag selects a part to zoom into.
    await page.keyboard.down('Shift');
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.5, { steps: 6 });
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5, { steps: 6 });
    await page.screenshot({ path: `${OUT}/drag-selection.png` });
    await page.mouse.up();
    await page.keyboard.up('Shift');
    await page.waitForTimeout(900);
    check('Shift + drag zooms into the selection', (await windowLength()) < lengthBefore * 0.5, `${Math.round((await windowLength()) / 60000)} min`);

    // Ctrl + wheel zooms out around the pointer.
    const beforeWheel = await windowLength();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, 300);
    await page.keyboard.up('Control');
    await page.waitForTimeout(900);
    check('Ctrl + wheel zooms', (await windowLength()) > beforeWheel * 1.5, `${Math.round(beforeWheel / 60000)} to ${Math.round((await windowLength()) / 60000)} min`);

    await page.mouse.dblclick(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.waitForTimeout(900);
    const back = await activeQuick(page);
    check('double-click goes back to the window picked in the toolbar', back === '24h', back);

    await page.mouse.move(0, 0);
    await page.locator(`${card()} .item .name`).nth(3).click();
    const faded = await page.locator(`${card()} .item.faded`).count();
    check('clicking a name fades it', faded === 1);
    await page.screenshot({ path: `${OUT}/faded.png` });

    await page.locator(`${card()} .item .value`).first().click();
    const info = await page.locator('#log').innerText();
    check('clicking a value opens more-info', info === 'more-info: sensor.demo_flow_temperature', info);

    await page.locator(`${card()} .icon-button[aria-label="Download"]`).click();
    const [csvDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator(`${card()} .menu button`, { hasText: 'CSV' }).click(),
    ]);
    const csvPath = await csvDownload.path();
    const csv = readFileSync(csvPath, 'utf8');
    const lines = csv.split('\r\n').filter(Boolean);
    check('CSV starts with a BOM', csv.charCodeAt(0) === 0xfeff);
    check('CSV header has time and the bright entities', lines[0] === '\uFEFFtime,Flow (°C),Return (°C),Outdoor (°C),time_utc', lines[0]);
    check('CSV has rows', lines.length > 100, `${lines.length - 1} rows`);
    check('CSV file name has title and dates', /^Heating_\d{4}-\d{2}-\d{2}_\d{4}_\d{4}-\d{2}-\d{2}_\d{4}\.csv$/.test(csvDownload.suggestedFilename()), csvDownload.suggestedFilename());
    const timeOk = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2},/.test(lines[1]);
    check('CSV time column is YYYY-MM-DD HH:mm:ss', timeOk, lines[1]);
    check('CSV first row carries every value into the window', lines[1].split(',').every((cell) => cell !== ''), lines[1]);

    await page.locator(`${card()} .icon-button[aria-label="Download"]`).click();
    const [pngDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator(`${card()} .menu button`, { hasText: 'PNG' }).click(),
    ]);
    const png = readFileSync(await pngDownload.path());
    check('PNG export is a PNG image', png.subarray(1, 4).toString() === 'PNG', `${png.length} bytes`);

    await page.locator(`${card()} .label`).click();
    await page.locator(`${card()} #from`).fill('2026-10-01T06:00');
    await page.locator(`${card()} #to`).fill('2026-10-02T18:30');
    await page.locator(`${card()} .popover button`, { hasText: 'Apply' }).click();
    await page.waitForTimeout(900);
    const custom = await label(page);
    check('custom range applies', custom === 'Thu 1 Oct 06:00 - Fri 2 Oct 18:30', custom);
    check('no page errors during interaction', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    // Range clicks load without the 300 ms wait, and the reset button goes back to the starting window.
    const { page, context, errors } = await open('?only=1&live=0&delay=50');
    await page.waitForFunction((sel) => document.querySelector(sel)?._data && !document.querySelector(sel)._loading, card());
    await page.waitForTimeout(300);
    const history = () => page.evaluate(() => window.__wsLog.filter((m) => m.type === 'history/history_during_period').length);
    const reset = page.locator(`${card()} .icon-button[aria-label="Back to the starting window"]`);
    const greyed = async () => (await reset.getAttribute('aria-disabled')) === 'true';
    const previous = page.locator(`${card()} .icon-button[aria-label="Previous period"]`);
    check('the reset button is greyed out at the starting window', (await greyed()) && (await reset.evaluate((b) => getComputedStyle(b).opacity)) === '0.4');

    const atStart = await history();
    await previous.click();
    await page.waitForTimeout(150);
    const single = (await history()) - atStart;
    check('one click on an arrow sends its request without a wait', single >= 1, String(single));
    check('after an arrow the reset button is active', !(await greyed()));
    await page.waitForTimeout(600);
    const settled = await history();
    for (let i = 0; i < 5; i++) await previous.click();
    await page.waitForTimeout(900);
    const run = (await history()) - settled;
    check('five fast clicks load the first and the last window only', run >= single && run <= 2 * single, `${run} after ${single}`);

    await reset.focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
    const focused = await page.evaluate((sel) => document.querySelector(sel).shadowRoot.activeElement?.getAttribute('aria-label'), card());
    check('the reset button keeps focus once pressed', focused === 'Back to the starting window' && (await greyed()), String(focused));
    const back = await activeQuick(page);
    check('reset goes back to the starting window', back === '24h', back);

    await quick(page, '7d');
    await page.waitForTimeout(600);
    const afterPick = !(await greyed());
    await reset.click();
    await page.waitForTimeout(600);
    check('reset works after a pick from the menu', afterPick && (await greyed()) && (await activeQuick(page)) === '24h');

    // Now keeps the zoomed length and clears the zoom history, so a double-click no longer goes back.
    const box = await page.locator(`${card()} .chart-wrap`).boundingBox();
    await page.keyboard.down('Shift');
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5, { steps: 8 });
    await page.mouse.up();
    await page.keyboard.up('Shift');
    await page.waitForTimeout(900);
    await page.locator(`${card()} .toolbar button`, { hasText: 'Now' }).click();
    await page.waitForTimeout(600);
    const afterNow = !(await greyed());
    await reset.click();
    await page.waitForTimeout(600);
    check('reset works after a zoom and Now', afterNow && (await greyed()) && (await activeQuick(page)) === '24h');

    // A pan keeps the length, so Now lands on the starting window again, written as 1d where the default says 24h.
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(900);
    const afterPan = !(await greyed());
    await page.locator(`${card()} .toolbar button`, { hasText: 'Now' }).click();
    await page.waitForTimeout(600);
    check('Now after a pan greys the reset button out again', afterPan && (await greyed()));
    check('no page errors with the reset button', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- Loading indicator and errors ----
  {
    const { page, context } = await open('?only=1&live=0&delay=4500');
    await page.waitForTimeout(400);
    const bar = await page.locator(`${card()} .loading-bar`).count();
    check('loading bar shows while data loads', bar === 1);
    await page.waitForTimeout(3200);
    const slow = await page.locator(`${card()} .message`).innerText();
    check('"Loading…" appears after 3 seconds', slow.includes('Loading'), slow);
    await page.screenshot({ path: `${OUT}/loading.png` });
    await context.close();
  }
  {
    const { page, context } = await open('?only=1&live=0&fail=1&delay=50');
    await page.waitForTimeout(800);
    const message = await page.locator(`${card()} .message`).innerText();
    check('failed load shows a message with Retry', message.includes('Could not load') && message.includes('Retry'), message.replace(/\n/g, ' / '));
    await page.screenshot({ path: `${OUT}/error.png` });
    await context.close();
  }
  {
    const { page, context } = await open('?only=2&live=0');
    await page.waitForTimeout(1200);
    await page.locator(`${card()} .with-icon`).click();
    const menu = await page.locator(`${card()} .menu`).boundingBox();
    const bar = await page.locator(`${card()} .toolbar`).boundingBox();
    check('bottom toolbar: menu opens upwards', menu && bar && menu.y + menu.height <= bar.y + 2);
    await context.close();
  }
  {
    // A narrow card with the toolbar at the bottom: the menu must stay inside
    // the card, keep the quick ranges in view and scroll the rest.
    const { page, context } = await open('?only=2&live=0&width=390', { width: 420, height: 900 });
    await page.waitForTimeout(1200);
    await page.locator(`${card()} .with-icon`).click();
    await page.waitForTimeout(200);
    const cardBox = await page.locator(`${card()} ha-card`).boundingBox();
    const menuBox = await page.locator(`${card()} .menu`).boundingBox();
    const chips = await page.locator(`${card()} .menu-top .chips`).boundingBox();
    const scrolls = await page.locator(`${card()} .menu-list`).evaluate((el) => el.scrollHeight > el.clientHeight);
    check('narrow card: the menu stays inside the card', menuBox.y >= cardBox.y - 1, `menu top ${Math.round(menuBox.y)}, card top ${Math.round(cardBox.y)}`);
    check('narrow card: quick ranges stay at the top of the menu', chips && chips.y >= menuBox.y);
    check('narrow card: the entry list scrolls', scrolls);
    const cue = await page.locator(`${card()} .menu-list`).evaluate((el) => getComputedStyle(el).backgroundAttachment);
    check('narrow card: the entry list shades the edge with more entries beyond it', cue === 'local, local, scroll, scroll', cue);
    await page.screenshot({ path: `${OUT}/narrow-bottom-menu.png` });
    await page.screenshot({ path: `${OUT}/bottom-toolbar-menu.png` });
    await context.close();
  }
  {
    // A dark theme whose text colour is not hex: Home Assistant leaves --rgb-primary-text-color at its default
    // (33, 33, 33) while --primary-text-color is light. The toolbar's track must follow the light colour.
    const { page, context } = await open('?only=1&live=0&theme=dark');
    await page.waitForTimeout(800);
    await page.locator(card()).evaluate((el) => {
      el.style.setProperty('--rgb-primary-text-color', '33, 33, 33');
      el.style.setProperty('--primary-text-color', 'rgb(225, 225, 225)');
    });
    const track = await page.locator(`${card()} .toolbar`).evaluate((el) => getComputedStyle(el).backgroundColor);
    // Chromium reports rgba(r, g, b, a) or color(srgb r g b / a); read the first channel on a 0-255 scale.
    const channel = (value) => {
      const [first] = value.match(/[\d.]+/g).map(Number);
      return value.startsWith('color(') ? first * 255 : first;
    };
    check('dark theme: the toolbar track follows the text colour, not the rgb default', Math.abs(channel(track) - 225) < 2, track);
    await context.close();
  }
  {
    // Windows contrast themes: the dot on Now stays visible.
    const { page, context } = await open('?only=1&live=0', undefined, { forcedColors: 'active' });
    await page.waitForTimeout(800);
    const dot = await page.locator(`${card()} .now`).evaluate((el) => {
      const dotColour = getComputedStyle(el, '::before').backgroundColor;
      return { dot: dotColour, bar: getComputedStyle(el.closest('.toolbar')).backgroundColor, live: el.classList.contains('live') };
    });
    // The colour without its alpha: a forced dot is Canvas-coloured, the same as the bar under it.
    const rgb = (value) => value.match(/[\d.]+/g).slice(0, 3).join(',');
    check('forced colours: the live dot on Now has a colour of its own', dot.live && rgb(dot.dot) !== rgb(dot.bar) && dot.dot !== 'rgba(0, 0, 0, 0)', JSON.stringify(dot));
    await context.close();
  }
  {
    // The Presets menu names its two parts for screen readers, and the chosen quick range says so.
    const { page, context } = await open('?only=1&live=0');
    await page.waitForTimeout(800);
    await page.locator(`${card()} .with-icon`).click();
    const quick = page.locator(card()).getByRole('group', { name: 'Quick ranges' });
    const presets = page.locator(card()).getByRole('group', { name: 'Presets' });
    const chosen = quick.getByRole('button', { pressed: true });
    const seen = {
      quick: await quick.count(),
      presets: await presets.count(),
      chosen: await chosen.count(),
      sameAsMarked: (await chosen.count()) === 1 && (await chosen.textContent()).trim() === (await page.locator(`${card()} .menu .chips button.active`).textContent()).trim(),
    };
    check('the Presets menu has a Quick ranges group and a Presets group, and the chosen quick range is pressed',
      seen.quick === 1 && seen.presets === 1 && seen.chosen === 1 && seen.sameAsMarked, JSON.stringify(seen));
    await context.close();
  }
  {
    // corner_radius: the chosen toolbar button sits 2 px inside the capsule, and 0 squares every pill.
    const radius = async (query, selector) => {
      const { page, context } = await open(query);
      await page.waitForTimeout(800);
      const value = await page.locator(`${card()} ${selector}`).first().evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
      await context.close();
      return value;
    };
    const square = encodeURIComponent(JSON.stringify({ corner_radius: 0 }));
    const chosen = await radius('?only=1&live=0', '.toolbar button.active');
    const chosenSquare = await radius(`?only=1&live=0&set=${square}`, '.toolbar button.active');
    check('corner_radius: the chosen toolbar button is 18px by default and 0px at 0', chosen === '18px' && chosenSquare === '0px', `${chosen} | ${chosenSquare}`);
    const narrow = await radius(`?only=1&live=0&width=370&set=${square}`, '.toolbar.stacked .label');
    check('corner_radius: the two-line date button on a narrow card is 0px at 0', narrow === '0px', narrow);
    // The chart's marks scale by corner_radius / 20: the largest rect corner the canvas holds.
    const markRadius = async (query) => {
      const { page, context } = await open(query);
      await page.waitForTimeout(1200);
      const value = await page.evaluate((sel) => Math.max(0, ...document.querySelector(sel)._chart.getZr().storage.getDisplayList()
        .map((el) => [el.shape?.r].flat().filter(Number.isFinite)).flat()), card());
      await context.close();
      return value;
    };
    const strip = [await markRadius('?only=4&live=0'), await markRadius(`?only=4&live=0&set=${square}`)];
    check('corner_radius: the status strips are rounded by default and square at 0', strip[0] > 0 && strip[1] === 0, strip.join(' | '));
    const cell = [await markRadius('?only=9&live=0'), await markRadius(`?only=9&live=0&set=${square}`)];
    check('corner_radius: the heatmap cells are rounded by default and square at 0', cell[0] === 2 && cell[1] === 0, cell.join(' | '));
  }
  {
    // At 240 px the range label must not be squeezed or cut: its text fits and each date stays on one line.
    for (const position of ['top', 'bottom']) {
      const set = encodeURIComponent(JSON.stringify({ toolbar_position: position }));
      const { page, context } = await open(`?only=1&live=0&width=240&set=${set}`, { width: 300, height: 900 });
      await page.waitForTimeout(800);
      const m = await page.locator(`${card()} .toolbar .label`).evaluate((el) => ({
        cut: [...el.children].some((s) => s.scrollWidth > s.clientWidth + 1),
        lines: [...el.children].map((s) => Math.round(s.getBoundingClientRect().height / parseFloat(getComputedStyle(s).lineHeight))),
        bar: el.closest('.toolbar').scrollWidth <= el.closest('.toolbar').clientWidth + 1,
      }));
      check(`toolbar at 240 px (${position}): each date of the range label is whole, on its own line, inside the bar`, !m.cut && m.lines.every((n) => n === 1) && m.bar, JSON.stringify(m));
      await context.close();
    }
  }
  {
    // compare: each line again from the window before, out of the values row and the CSV.
    const read = async (extra) => {
      const set = encodeURIComponent(JSON.stringify({ default_range: 'today', ...extra }));
      const { page, context } = await open(`?only=1&live=0&set=${set}`);
      await page.waitForFunction((sel) => document.querySelector(sel)?._data && !document.querySelector(sel)._loading, card());
      await page.waitForTimeout(600);
      const out = await page.evaluate(async (sel) => {
        const el = document.querySelector(sel);
        const lines = el._chart.getOption().series.filter((s) => s.type === 'line' && /^\d+:[^:]+$/.test(String(s.id)));
        // Home Assistant's order on a dashboard: the config first, hass afterwards.
        const fresh = document.createElement(el.localName);
        fresh.setConfig({ type: 'custom:chart-explorer-card', entities: ['sensor.demo_flow_temperature'], default_range: 'today', compare: true });
        document.body.append(fresh);
        fresh.hass = el._hass;
        await new Promise((done) => setTimeout(done, 300));
        const late = fresh._config.entities.filter((row) => row.before).length;
        fresh.remove();
        return {
          late,
          under: lines.every((s) => (s.z < 2) === String(s.id).endsWith('@before')),
          lines: lines.length,
          before: lines.filter((s) => String(s.id).endsWith('@before') && s.data.length > 2).length,
          values: el.shadowRoot.querySelectorAll('.item .value').length,
          columns: el._csvText(el._config, el._window).split('\n')[0].split(',').length,
        };
      }, card());
      if (extra.compare && !extra.chart_type) await page.screenshot({ path: `${OUT}/compare.png` });
      await context.close();
      return out;
    };
    const plain = await read({});
    const both = await read({ compare: true });
    check('compare: every line is drawn again from the day before', plain.before === 0 && both.before > 0 && both.lines === plain.lines + both.before, `${plain.lines} lines, then ${both.lines}`);
    check('compare: the earlier lines stay out of the values row and the CSV', both.values === plain.values && both.columns === plain.columns, `${both.values} values, ${both.columns} columns`);
    check('compare: the earlier lines are drawn under the current ones', both.under);
    check('compare: a card given its config before hass gets its copies', both.late === 1, String(both.late));
    const pie = await read({ compare: true, chart_type: 'area' });
    check('compare: an area chart gets no copies', pie.before === 0);
  }
  {
    // envelope: the dev page's Power sensor switches often; drawn as a band it has a shaded range and far fewer line points.
    const points = async (extra) => {
      const set = encodeURIComponent(JSON.stringify({ default_range: '7d', entities: [{ entity: 'sensor.demo_heat_pump_power', ...extra }] }));
      const { page, context } = await open(`?only=1&live=0&set=${set}`);
      await page.waitForFunction((sel) => document.querySelector(sel)?._data && !document.querySelector(sel)._loading, card());
      await page.waitForTimeout(600);
      const out = await page.evaluate((sel) => {
        const series = document.querySelector(sel)._chart.getOption().series;
        return { line: series.find((s) => s.type === 'line' && !String(s.id).startsWith('__'))?.data.length ?? 0, range: series.filter((s) => String(s.id).endsWith(':range')).length };
      }, card());
      if (extra.envelope) await page.screenshot({ path: `${OUT}/envelope.png` });
      await context.close();
      return out;
    };
    const plain = await points({});
    const band = await points({ envelope: true });
    check('envelope: a crowded line gets a band and fewer line points', plain.range === 0 && band.range === 1 && band.line > 0 && band.line < plain.line / 2, `${plain.line} points, then ${band.line}`);
  }
  {
    // A calendar window has longer dates than a rolling one: at widths where they no longer fit beside the buttons, the label takes its own row.
    for (const width of [388, 380, 372]) {
      const { page, context } = await open(`?only=1&live=0&width=${width}`, { width: width + 40, height: 900 });
      await page.waitForTimeout(1000);
      await page.locator(`${card()} .with-icon`).click();
      await page.locator(`${card()} .menu-list button`, { hasText: 'This week' }).first().click();
      await page.waitForTimeout(500);
      const cut = await page.locator(`${card()} .toolbar .label`).evaluate((el) => [...el.children].some((s) => s.scrollWidth > s.clientWidth + 1));
      check(`toolbar at ${width} px with This week: the dates are whole`, !cut);
      await context.close();
    }
  }
  {
    // The reset button gives way before the dates are cut short, and returns when the card is wide again.
    const { page, context } = await open('?only=1&live=0&width=440', { width: 520, height: 900 });
    await page.waitForFunction((sel) => document.querySelector(sel)?._data && !document.querySelector(sel)._loading, card());
    await page.waitForTimeout(300);
    // A ResizeObserver loop reaches only window 'error' events.
    await page.evaluate(() => {
      window.__win = [];
      window.addEventListener('error', (e) => window.__win.push(String(e.message)));
    });
    const resize = async (width) => {
      await page.evaluate((px) => document.body.style.setProperty('--slot-width', `${px}px`), width);
      await page.waitForTimeout(200);
      return page.evaluate((sel) => {
        const bar = document.querySelector(sel).shadowRoot.querySelector('.toolbar');
        return {
          reset: bar.querySelectorAll('[aria-label="Back to the starting window"]').length,
          whole: !bar.classList.contains('wrap') && [...bar.querySelector('.label').children].every((s) => s.scrollWidth <= s.clientWidth + 1),
          rows: bar.classList.contains('wrap') ? 2 : 1,
        };
      }, card());
    };
    let width = 440;
    const wide = await resize(width);
    let narrow = wide;
    while (narrow.reset && width > 300) narrow = await resize((width -= 4));
    const back = await resize(440);
    check('narrow card: the reset button gives way before the dates are cut short, and returns on a wide card',
      wide.reset === 1 && wide.whole && narrow.reset === 0 && narrow.whole && back.reset === 1, `${width} px ${JSON.stringify(narrow)}`);
    const two = await resize(260);
    const one = await resize(440);
    const win = await page.evaluate(() => window.__win);
    check('narrow card: going onto two rows and back fires no window error event', two.rows === 2 && one.rows === 1 && win.length === 0, `${two.rows} rows, then ${one.rows}; ${win.join(' | ')}`);
    await context.close();
  }
  {
    // toolbar_color and toolbar_background, each through set=.
    const read = async (settings, theme, fn, accent) => {
      const { page, context } = await open(`?only=1&live=0${theme ? '&theme=dark' : ''}&set=${encodeURIComponent(JSON.stringify(settings))}`);
      await page.waitForTimeout(800);
      // The dev page defines no --accent-color, so give it one and render again.
      if (accent) await page.locator(card()).evaluate(async (el) => {
        document.documentElement.style.setProperty('--accent-color', '#ff9800');
        el.requestUpdate();
        await el.updateComplete;
      });
      const value = await page.locator(`${card()} .toolbar`).evaluate(fn);
      await context.close();
      return value;
    };
    const channels = (value) => value.match(/[\d.]+/g).slice(0, 3).map(Number);
    const labelColour = (el) => getComputedStyle(el.querySelector('.label')).color;
    const onDark = channels(await read({ toolbar_color: '#202020' }, false, labelColour));
    const onLight = channels(await read({ toolbar_color: '#f0f0f0' }, true, labelColour));
    check('toolbar_color: a dark capsule gets light text, a light one dark text',
      onDark.every((c) => c > 180) && onLight.every((c) => c < 80), `${onDark} | ${onLight}`);
    const off = await read({ toolbar_background: false, toolbar_color: '#202020' }, false, (el) => getComputedStyle(el).backgroundColor);
    check('toolbar_background: false leaves the capsule transparent, with a toolbar_color set too', off === 'rgba(0, 0, 0, 0)', off);
    // The chosen Presets button looks like ‹ and Now: no tint, no ring.
    const looks = await read({}, false, (el) => ['.with-icon.active', '.icon-button', '.now'].map((sel) => {
      const s = getComputedStyle(el.querySelector(sel));
      return `${s.backgroundColor} | ${s.boxShadow}`;
    }));
    check('the chosen Presets button has the background and box-shadow of ‹ and Now', looks[0] === looks[1] && looks[0] === looks[2], looks.join(' / '));
    // A var() or a misspelt colour: the canvas reads both as black, so the card asks the browser instead.
    const bgAndLabel = (el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el.querySelector('.label')).color];
    const fromVar = await read({ toolbar_color: 'var(--accent-color)' }, false, bgAndLabel, true);
    check('toolbar_color: var() gives the theme colour, with dark text on it',
      fromVar[0] === 'rgb(255, 152, 0)' && channels(fromVar[1]).every((c) => c < 80), fromVar.join(' | '));
    const grey = channels(await read({ toolbar_color: '#7c7c7c' }, false, labelColour));
    check('toolbar_color: on a mid grey the label takes the ink that contrasts more', grey.every((v) => v > 240), grey.join());
    const plain = await read({}, false, bgAndLabel);
    const typo = await read({ toolbar_color: 'oragne' }, false, bgAndLabel);
    check('toolbar_color: a misspelt colour leaves the default capsule', typo.join() === plain.join(), typo.join(' | '));
  }
  {
    // The chosen chip, row and Apply keep a tint and no ring; the chip keeps every chip's hairline, and the chip and row their tick.
    const { page, context } = await open('?only=1&live=0');
    await page.waitForTimeout(800);
    const look = (sel) => page.locator(`${card()} ${sel}`).evaluateAll((els) => els.map((el) => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, shadow: s.boxShadow, tick: Boolean(el.querySelector('svg')) };
    }));
    await page.mouse.move(0, 0);
    await page.locator(`${card()} .with-icon`).click();
    await page.waitForTimeout(300);
    const [chip] = await look('.menu .chips button.active');
    const [plainChip] = await look('.menu .chips button:not(.active)');
    check('the chosen chip in the Presets menu has its own background, the hairline of every chip and its tick',
      chip && plainChip && chip.bg !== plainChip.bg && chip.shadow === plainChip.shadow && chip.tick, JSON.stringify({ chip, plainChip }));
    // Choose a preset row, so that the list has a chosen row.
    await page.locator(`${card()} .menu-list button`).first().click();
    await page.waitForTimeout(500);
    await page.locator(`${card()} .with-icon`).click();
    await page.waitForTimeout(300);
    await page.mouse.move(0, 0);
    const [row] = await look('.menu-list button.active');
    const [plainRow] = await look('.menu-list button:not(.active)');
    check('the chosen row in the Presets menu has its own background, no box-shadow and its tick',
      row && plainRow && row.bg !== plainRow.bg && row.shadow === 'none' && row.tick, JSON.stringify({ row, plainRow }));
    await page.locator(`${card()} .label`).click();
    await page.waitForTimeout(300);
    await page.mouse.move(0, 0);
    const [cancel, apply] = await look('.popover .actions button');
    check('Apply in the custom range popover has a background other than Cancel\'s and no box-shadow',
      cancel && apply && apply.bg !== cancel.bg && apply.shadow === 'none', JSON.stringify({ cancel, apply }));
    await context.close();
  }
  {
    // Line focus, in lightweight mode (the default): one opacity patch, no full draw.
    const lines = (page) => page.locator(card()).evaluate((el) =>
      el._chart.getOption().series.filter((s) => s.type === 'line' && !String(s.id).includes(':live') && !String(s.id).startsWith('__now')).map((s) => s.lineStyle.opacity));
    const draws = (page) => page.evaluate(() => window.__draws);
    const countDraws = (page) => page.locator(card()).evaluate((el) => {
      window.__draws = 0;
      const draw = el._draw.bind(el);
      el._draw = () => { window.__draws++; draw(); };
    });
    const { page, context } = await open('?only=1&live=0');
    await page.waitForTimeout(1000);
    await countDraws(page);
    await page.locator(`${card()} .item .value`).first().hover();
    await page.waitForTimeout(200);
    const hovered = await lines(page);
    const drawn = await draws(page);
    check('line focus: resting the mouse on a value dims the other lines without a full draw',
      hovered[0] === 1 && hovered.length > 1 && hovered.slice(1).every((o) => o === 0.2) && drawn === 0, `${hovered} | ${drawn} draws`);
    await page.mouse.move(2, 2);
    await page.waitForTimeout(200);
    const left = await lines(page);
    check('line focus: moving away brings the lines back', left.every((o) => o === 1), String(left));
    await page.locator(`${card()} .toolbar button`).last().focus();
    await page.keyboard.press('Tab');
    await page.waitForTimeout(200);
    const tabbed = await lines(page);
    await page.keyboard.press('Tab');
    await page.waitForTimeout(200);
    const onName = await lines(page);
    const nameFocused = await page.locator(card()).evaluate((el) => el.shadowRoot.activeElement?.classList.contains('name'));
    check('line focus: Tab to a value picks out its line, and Tab on to its name keeps it',
      tabbed[0] === 1 && tabbed.slice(1).every((o) => o === 0.2) && nameFocused && onName[0] === 1 && onName.slice(1).every((o) => o === 0.2), `${tabbed} | ${onName} | name ${nameFocused}`);
    await page.locator(`${card()} .toolbar button`).first().focus();
    await page.waitForTimeout(200);
    const away = await lines(page);
    check('line focus: focus on a toolbar button brings the lines back', away.every((o) => o === 1), String(away));
    await context.close();
  }
  {
    const lines = (page) => page.locator(card()).evaluate((el) =>
      el._chart.getOption().series.filter((s) => s.type === 'line' && !String(s.id).includes(':live') && !String(s.id).startsWith('__now')).map((s) => s.lineStyle.opacity));
    const touch = await open('?only=1&live=0', { width: 390, height: 900 }, { hasTouch: true, isMobile: true });
    await touch.page.waitForTimeout(1000);
    await touch.page.locator(`${card()} .item .value`).first().tap();
    await touch.page.waitForTimeout(200);
    const tapped = await lines(touch.page);
    check('line focus: a tap on a value dims nothing', tapped.every((o) => o === 1), String(tapped));
    // F31: a long tap picks out the line, a second one brings the others back. Synthetic touch events keep the timing exact.
    const value = `${card()} .item .value`;
    const touchEvent = (type, dx = 0, index = 0, page = touch.page) => page.locator(value).nth(index).evaluate((el, [kind, move]) => {
      const box = el.getBoundingClientRect();
      el.dispatchEvent(new PointerEvent(kind, { pointerType: 'touch', bubbles: true, composed: true, clientX: box.left + 4 + move, clientY: box.top + 4 }));
    }, [type, dx]);
    const longTap = async (index = 0, hold = 650, page = touch.page, click = true) => {
      await touchEvent('pointerdown', 0, index, page);
      await page.waitForTimeout(hold);
      await touchEvent('pointerup', 0, index, page);
      if (click) await page.locator(value).nth(index).evaluate((el) => el.click());
      await page.waitForTimeout(150);
    };
    const countMore = (page) => page.locator(card()).evaluate((el) => {
      window.__more = 0;
      el.addEventListener('hass-more-info', () => window.__more++);
    });
    await countMore(touch.page);
    await longTap();
    const held = await lines(touch.page);
    check('line focus: a long tap on a value picks out its line and opens no more-info',
      held[0] === 1 && held.length > 1 && held.slice(1).every((o) => o === 0.2) && (await touch.page.evaluate(() => window.__more)) === 0, `${held}`);
    await longTap();
    const cleared = await lines(touch.page);
    check('line focus: a second long tap brings the other lines back', cleared.every((o) => o === 1), String(cleared));
    await touchEvent('pointerdown');
    await touchEvent('pointermove', 20);
    await touch.page.waitForTimeout(650);
    await touchEvent('pointerup', 20);
    const scrolled = await lines(touch.page);
    check('line focus: a touch that moves 20 px acts on nothing', scrolled.every((o) => o === 1), String(scrolled));
    await touch.page.locator(value).first().tap();
    await touch.page.waitForTimeout(200);
    check('a short tap on a value opens more-info and does not pick out the line', (await touch.page.evaluate(() => window.__more)) === 1 && (await lines(touch.page)).every((o) => o === 1));
    // F34: a long tap whose click never came must not swallow the next Enter; this leaves the line pinned, so it goes last.
    await longTap(0, 650, touch.page, false);
    await touch.page.locator(value).first().focus();
    await touch.page.keyboard.press('Enter');
    await touch.page.waitForTimeout(200);
    check('line focus: after a long tap with no click, Enter on the value opens more-info once', (await touch.page.evaluate(() => window.__more)) === 2, String(await touch.page.evaluate(() => window.__more)));
    await touch.context.close();
    // F37: where the hold is not line focus, or line focus is off, a long tap's click opens more-info.
    for (const set of [{ line_focus: false }, { value_hold_action: 'none' }]) {
      const other = await open(`?only=1&live=0&set=${encodeURIComponent(JSON.stringify(set))}`, { width: 390, height: 900 }, { hasTouch: true, isMobile: true });
      await other.page.waitForTimeout(1000);
      await countMore(other.page);
      await longTap(0, 650, other.page);
      const opened = await other.page.evaluate(() => window.__more);
      check(`with ${JSON.stringify(set)} a long tap on a value opens more-info`, opened === 1, String(opened));
      await other.context.close();
    }
    const swapped = await open(`?only=1&live=0&set=${encodeURIComponent(JSON.stringify({ value_tap_action: 'line_focus', value_hold_action: 'more_info' }))}`, { width: 390, height: 900 }, { hasTouch: true, isMobile: true });
    await swapped.page.waitForTimeout(1000);
    await swapped.page.locator(card()).evaluate((el) => {
      window.__more = 0;
      el.addEventListener('hass-more-info', () => window.__more++);
    });
    await swapped.page.locator(value).first().tap();
    await swapped.page.waitForTimeout(200);
    const tapFocus = await lines(swapped.page);
    await swapped.page.locator(value).first().evaluate((el) => {
      const box = el.getBoundingClientRect();
      el.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true, composed: true, clientX: box.left + 4, clientY: box.top + 4 }));
    });
    await swapped.page.waitForTimeout(650);
    check('value_tap_action line_focus and value_hold_action more_info swap the two',
      tapFocus[0] === 1 && tapFocus.slice(1).every((o) => o === 0.2) && (await swapped.page.evaluate(() => window.__more)) === 1, `${tapFocus} | ${await swapped.page.evaluate(() => window.__more)}`);
    await swapped.context.close();
    const off = await open(`?only=1&live=0&set=${encodeURIComponent(JSON.stringify({ line_focus: false }))}`);
    await off.page.waitForTimeout(1000);
    await off.page.locator(`${card()} .item .value`).first().hover();
    await off.page.waitForTimeout(200);
    const still = await lines(off.page);
    check('line focus: with line_focus false a hover dims nothing', still.every((o) => o === 1), String(still));
    check('line focus: with line_focus false the hold does not take over the phone\'s long press', (await off.page.locator(`${card()} .item.holdable`).count()) === 0);
    await off.context.close();
    // F34: with line_focus as the tap action, a click or Enter keeps the line the mouse or the keyboard picked out.
    const pin = await open(`?only=1&live=0&set=${encodeURIComponent(JSON.stringify({ value_tap_action: 'line_focus' }))}`);
    await pin.page.waitForTimeout(1000);
    const first = pin.page.locator(`${card()} .item .value`).first();
    await first.hover();
    await first.click();
    await pin.page.mouse.move(5, 5);
    await pin.page.waitForTimeout(200);
    const kept = await lines(pin.page);
    check('line focus: a click on a hovered value keeps its line after the mouse leaves', kept[0] === 1 && kept.slice(1).every((o) => o === 0.2), String(kept));
    await first.hover();
    await pin.page.mouse.move(5, 5);
    await pin.page.waitForTimeout(200);
    check('line focus: hovering the pinned value again does not unpin it', (await lines(pin.page))[1] === 0.2);
    await first.click();
    await pin.page.mouse.move(5, 5);
    await pin.page.waitForTimeout(200);
    check('line focus: a second click clears the pinned line', (await lines(pin.page)).every((o) => o === 1));
    await first.focus();
    await pin.page.keyboard.press('Tab');
    await pin.page.keyboard.press('Shift+Tab');
    await pin.page.keyboard.press('Enter');
    // A toolbar button, not the value's name: focus on the name picks out the same line without the pin.
    await pin.page.locator(`${card()} .toolbar button`).first().focus();
    await pin.page.waitForTimeout(200);
    const keyed = await lines(pin.page);
    check('line focus: Enter on a keyboard-focused value keeps its line when focus moves to the toolbar', keyed[0] === 1 && keyed.slice(1).every((o) => o === 0.2), String(keyed));
    await pin.context.close();
  }
  {
    // After a good first load, later loads fail: dragging must not start a request loop.
    const { page, context } = await open('?only=1&live=0&delay=50');
    await instrument(page);
    await page.evaluate(() => (window.__mode = 'fail'));
    await drag(page);
    await drag(page);
    await page.waitForTimeout(200);
    const a = await page.evaluate(() => window.__calls);
    await page.waitForTimeout(2000);
    const b = await page.evaluate(() => window.__calls);
    const message = await page.locator(`${card()} .message`).innerText().catch(() => '');
    check('failed loads while dragging stop instead of repeating', b - a <= 1 && message.includes('Retry'), `${b - a} calls in 2 s`);
    // Back to the first range, which the first load still covers: the error goes without a new call.
    const c = await page.evaluate((sel) => {
      window.__mode = 'ok';
      const el = document.querySelector(sel);
      el._applySpec(el._config.defaultRange, false, 0);
      return window.__calls;
    }, card());
    await page.waitForTimeout(500);
    const gone = (await page.locator(`${card()} .message`).count()) === 0;
    const d = await page.evaluate(() => window.__calls);
    check('the error clears when the window shown has data', gone && d === c, `message gone ${gone}, ${d - c} calls`);
    await context.close();
  }
  {
    // The same with calls rejected at once, which used to freeze the page.
    const { page, context } = await open('?only=1&live=0&delay=50');
    let answered = false;
    try {
      await within(instrument(page), 5000, 'instrument');
      await within(page.evaluate(() => (window.__mode = 'failnow')), 5000, 'mode');
      await within(drag(page), 5000, 'drag');
      answered = (await within(page.evaluate(() => 1), 2000, 'page')) === 1;
    } catch {
      answered = false;
    }
    check('calls rejected at once do not freeze the page', answered);
    await context.close().catch(() => undefined);
  }
  {
    // A background refresh that returns after the user panned must not replace the panned data.
    const { page, context } = await open('?only=1&live=0&delay=100');
    await instrument(page);
    await page.evaluate((sel) => {
      window.__mode = 'slow';
      document.querySelector(sel)._refresh();
      window.__mode = 'ok';
    }, card());
    await drag(page);
    await drag(page);
    await page.waitForTimeout(3100);
    const covers = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      return el._covers(el._data, el._window, Date.now());
    }, card());
    check('a late refresh does not replace the data of a window the user moved to', covers);
    const replaced = await page.evaluate(async (sel) => {
      const el = document.querySelector(sel);
      const before = el._data;
      el._refresh();
      await new Promise((r) => setTimeout(r, 500));
      return el._data !== before;
    }, card());
    check('a refresh of a window that has not moved still applies', replaced);
    await context.close();
  }
  {
    // Home Assistant sets hass.connected to false while the websocket is down: reload when it comes back.
    const { page, context } = await open('?only=1&live=0&delay=50');
    await page.waitForFunction((sel) => document.querySelector(sel)?._data && !document.querySelector(sel)._loading, card());
    await page.waitForTimeout(300);
    const history = () => page.evaluate(() => window.__wsLog.filter((m) => m.type === 'history/history_during_period').length);
    const a = await history();
    await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      el.hass = { ...el.hass, connected: true };
      el.hass = { ...el.hass, connected: true };
    }, card());
    await page.waitForTimeout(1000);
    const b = await history();
    await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      el.hass = { ...el.hass, connected: false };
      el.hass = { ...el.hass, connected: true };
    }, card());
    await page.waitForTimeout(1000);
    const c = await history();
    check('a connection that stays up loads nothing', b === a, `${b - a} calls`);
    check('the window reloads when the connection comes back', c - b === 1, `${c - b} calls`);
    await context.close();
  }
  {
    // A rolling window drops old points on the minute tick, from attribute series as well as entity series.
    const { page, context } = await open('?only=1&live=0&delay=50');
    await page.evaluate((sel) => {
      document.querySelector(sel).setConfig({ type: 'custom:chart-explorer-card', default_range: '24h', entities: [
        'sensor.demo_flow_temperature',
        { entity: 'planner.demo_import_rate', name: 'Low threshold', attribute: 'threshold' }] });
    }, card());
    await page.waitForFunction((sel) => document.querySelector(sel)._data?.attributes?.size > 0 && !document.querySelector(sel)._loading, card(), { timeout: 10000 });
    const before = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const old = el._window.start - 2 * 3600e3;
      const series = [...el._data.entities.values()].map((e) => e.raw).concat([...el._data.attributes.values()]);
      for (const x of series) for (const k of Object.keys(x)) if (Array.isArray(x[k])) x[k].unshift(k === 't' ? old : x[k][0]);
      el._tick();
      return series.map((x) => x.t.filter((t) => t < el._window.start).length);
    }, card());
    check('the minute tick trims attribute series too', before.every((n) => n <= 1), before.join(', '));
    await context.close();
  }
  {
    // Bars, pies and heatmaps refresh the period in progress only while the card can be seen.
    const { page, context } = await open('?only=6&live=0&delay=50');
    await instrument(page);
    const away = await page.evaluate(async (sel) => {
      const el = document.querySelector(sel);
      el._data.loadedAt -= 10 * 60e3;
      el._setOnScreen(false);
      const a = window.__calls;
      el._tick();
      await new Promise((r) => setTimeout(r, 500));
      return window.__calls - a;
    }, card());
    const back = await page.evaluate(async (sel) => {
      const a = window.__calls;
      document.querySelector(sel)._setOnScreen(true);
      await new Promise((r) => setTimeout(r, 500));
      return window.__calls - a;
    }, card());
    check('no period refresh while the card is out of view', away === 0, `${away} calls`);
    check('the period refresh runs when the card is back in view', back > 0, `${back} calls`);
    // Back after more than 5 minutes: one reload, without a period refresh that the reload would drop.
    const requests = await page.evaluate(async (sel) => {
      const el = document.querySelector(sel);
      el._data.loadedAt -= 10 * 60e3;
      el._setOnScreen(false);
      el._hiddenSince -= 6 * 60e3;
      const fetch = el._fetch;
      let n = 0;
      el._fetch = (...args) => (n++, fetch.apply(el, args));
      el._setOnScreen(true);
      await new Promise((r) => setTimeout(r, 500));
      return n;
    }, card());
    check('a card back after more than 5 minutes out of view loads once', requests === 1, `${requests} requests`);
    await context.close();
  }
  {
    // The same return after the minute timer stopped, as in a suspended page: the reload still runs, for the window as it is now.
    const { page, context } = await open('?only=1&live=0&delay=50');
    await instrument(page);
    const reloaded = await page.evaluate(async (sel) => {
      const el = document.querySelector(sel);
      el._window = { start: el._window.start - 2 * 3600e3, end: el._window.end - 2 * 3600e3 };
      el._setOnScreen(false);
      el._hiddenSince -= 6 * 60e3;
      const a = window.__calls;
      el._setOnScreen(true);
      await new Promise((r) => setTimeout(r, 500));
      return window.__calls > a && el._covers(el._data, el._window, Date.now()) && Date.now() - el._window.end < 60e3;
    }, card());
    check('a card back after its minute timer stopped reloads the current window', reloaded);
    await context.close();
  }
  {
    // Leaving the page while a new range loads and coming back within a minute: the card loads that range.
    const { page, context } = await open('?only=1&live=0&delay=50');
    await instrument(page);
    await page.evaluate(() => (window.__mode = 'slow'));
    await quick(page, '7d');
    const putBack = (sel) => {
      const el = document.querySelector(sel);
      const parent = el.parentNode;
      el.remove();
      parent.append(el);
    };
    await page.evaluate(putBack, card());
    await page.waitForFunction((sel) => !document.querySelector(sel)._loading, card(), { timeout: 10000 });
    const fits = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      return el._covers(el._data, el._window, Date.now());
    }, card());
    check('a card put back while a range loaded loads that range', fits);
    await page.evaluate(() => (window.__mode = 'ok'));
    const a = await page.evaluate(() => window.__calls);
    await page.evaluate(putBack, card());
    await page.waitForTimeout(500);
    const b = await page.evaluate(() => window.__calls);
    check('a card put back with data that fits loads nothing', b === a, `${b - a} calls`);
    // The same when leaving the page cuts off the load a drag started.
    await page.evaluate(() => (window.__mode = 'slow'));
    await drag(page);
    const inFlight = await page.evaluate((sel) => document.querySelector(sel)._extLoad !== undefined, card());
    await page.evaluate(putBack, card());
    await page.waitForFunction((sel) => !document.querySelector(sel)._loading && !document.querySelector(sel)._extLoad, card(), { timeout: 15000 });
    const fitsDrag = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      return Boolean(el._data) && el._covers(el._data, el._window, Date.now());
    }, card());
    check('a card put back while a drag loaded loads the dragged window', inFlight && fitsDrag, `load in flight ${inFlight}`);
    await context.close();
  }
  {
    // Screen readers hear whose value each legend button shows, and what the name button does.
    const { page, context } = await open('?only=1&live=0');
    const name = page.locator(`${card()} .item .name`).first();
    await name.waitFor();
    const entity = (await name.textContent()).trim();
    const valueLabel = (await page.locator(`${card()} .item .value`).first().getAttribute('aria-label')) ?? '';
    const nameLabel = (await name.getAttribute('aria-label')) ?? '';
    const action = (await name.getAttribute('title')) ?? '';
    check('a legend value button names its entity', entity !== '' && valueLabel.includes(entity), valueLabel);
    check('a legend name button names its entity and the action', nameLabel.includes(entity) && action !== '' && nameLabel.includes(action), nameLabel);
    await context.close();
  }
  {
    // A card set to animate stays still when the device asks for reduced motion.
    const animated = async (extra) => {
      const { page, context } = await open('?only=3&live=0', undefined, extra);
      await page.waitForFunction((sel) => document.querySelector(sel)?._chart?.getOption()?.series?.length, card(), { timeout: 10000 });
      const on = await page.evaluate((sel) => document.querySelector(sel)._chart.getOption().animation, card());
      await context.close();
      return on;
    };
    check('a card with animation on animates', (await animated({})) === true);
    check('reduced motion turns the animation off', (await animated({ reducedMotion: 'reduce' })) === false);
  }
  {
    // Legend names are at least 24 px tall on touch screens; the desktop legend keeps its size.
    const heights = async (viewport, extra) => {
      const { page, context } = await open('?only=1&live=0', viewport, extra);
      await page.locator(`${card()} .item .name`).first().waitFor();
      const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
      const all = await page.locator(`${card()} .item .name`).evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
      await context.close();
      return { coarse, all };
    };
    const touch = await heights({ width: 390, height: 900 }, { hasTouch: true, isMobile: true });
    check('legend names are at least 24 px tall on touch screens', touch.coarse && touch.all.length > 0 && touch.all.every((h) => h >= 24), touch.all.map((h) => h.toFixed(1)).join(' '));
    const desk = await heights();
    check('legend names keep their size on desktop', !desk.coarse && desk.all.length > 0 && desk.all.every((h) => h < 24), desk.all.map((h) => h.toFixed(1)).join(' '));
  }
  {
    // A failed export says so in the card, and the message goes when a menu next opens.
    const { page, context } = await open('?only=1&live=0');
    await page.waitForFunction((sel) => document.querySelector(sel)?._data, card(), { timeout: 10000 });
    await page.evaluate((sel) => {
      document.querySelector(sel)._csvText = () => {
        throw new Error('Simulated failure');
      };
    }, card());
    const download = page.locator(`${card()} .icon-button[aria-label="Download"]`);
    await download.click();
    await page.locator(`${card()} .menu button`, { hasText: 'CSV' }).click();
    const notice = page.locator(`${card()} .notice`);
    await notice.waitFor({ timeout: 3000 }).catch(() => {});
    const text = (await notice.count()) ? await notice.innerText() : '';
    check('a failed export shows a message in the card', text.includes('Simulated failure'), text);
    await download.click();
    check('the export message goes when a menu opens', (await notice.count()) === 0);
    await context.close();
  }
  // ---- Visual editor (with stand-ins for Home Assistant's form elements) ----
  {
    const { page, context, errors } = await open('?editor=1&only=1&live=0&delay=50', { width: 1400, height: 1400 });
    await page.waitForTimeout(1200);
    const ed = 'chart-explorer-card-editor';
    const saved = async () => JSON.parse((await page.locator('#saved-config').textContent()) || '{}');
    const names = async () => (await saved()).entities.map((e) => (typeof e === 'string' ? e : e.name ?? e.entity));
    const change = async (selector, value) => {
      const field = page.locator(selector).first();
      await field.fill(String(value));
      await field.dispatchEvent('change');
      await page.waitForTimeout(250);
    };
    const tab = (label) => page.locator(`${ed} .tabs button`, { hasText: label }).click();
    // Select boxes are radio groups: pick an option by the label it shows.
    const box = async (field, label) => {
      await page.locator(`${ed} [data-field="${field}"] label.opt`, { hasText: label }).click();
      await page.waitForTimeout(300);
    };
    // The toolbar parts are buttons in a picture of the toolbar, named as in the card.
    const PARTS = { show_arrows: 'Previous and next arrows', show_now_button: 'Now button', show_reset_button: 'Reset button', show_range_label: 'Dates and times', show_presets_menu: 'Presets menu', show_download: 'Download button' };
    const part = (field) => page.locator(PARTS[field] ? `${ed} .mock button[aria-label="${PARTS[field]}"]` : `${ed} [data-field="${field}"]`);
    const group = async (id) => {
      await page.locator(`${ed} .group[data-group="${id}"] .group-head`).click();
      await page.waitForTimeout(150);
    };
    // The editor is taller than the window, and the card draws only while it is on screen.
    const seeCard = async () => {
      await page.locator(card()).scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
    };
    const option = async (key) => {
      await seeCard();
      return page.evaluate(([sel, k]) => document.querySelector(sel)._chart.getOption()[k], [card(), key]);
    };

    // The first editor page of a run: the dev server is still compiling the editor's modules.
    await page.locator(`${ed} .tabs button`).first().waitFor();
    const tabCount = await page.locator(`${ed} .tabs button`).count();
    check('editor shows five tabs', tabCount === 5, String(tabCount));
    const chartHelp = (await page.locator(`${ed} [data-helper="chart_type"]`).textContent()) ?? '';
    check('the Chart type helper says each entity can be drawn its own way', /each entity can be drawn its own way, under Draw as/.test(chartHelp), chartHelp);
    const search = page.locator(`${ed} .search input`);
    const status = page.locator(`${ed} [role="status"]`);
    const statusBefore = await status.count();
    await search.fill('colour');
    await page.waitForTimeout(250);
    const found = (await status.textContent()) ?? '';
    check('the search status is there before a search and says how many were found', statusBefore === 1 && /^\d+ settings found$/.test(found), `${statusBefore} ${found}`);
    check('search results are not a tab panel', (await page.locator(`${ed} [role="tabpanel"]`).count()) === 0);
    await search.fill('zzzz');
    await page.waitForTimeout(250);
    check('a search with no results says so', (await status.textContent()) === 'No settings found');
    await search.fill('stack');
    await page.waitForTimeout(250);
    const when = await page.locator(`${ed} .hit .when`).allTextContents();
    check('a setting the chart type hides is found, with when it shows', when.includes('Shown for bar charts, or with an entity drawn as bars'), when.join(' | '));
    // F14: a crumb leaves focus on what it opens. F16: a hit's colour picker gets the colour in use.
    await search.fill('Background colour');
    await page.waitForTimeout(250);
    const hitColour = await page.evaluate((sel) => document.querySelector(sel).shadowRoot.querySelector('.hit ha-form')?.data?.toolbar_color, ed);
    check('a search hit hands the colour picker an RGB array', Array.isArray(hitColour) && hitColour.length === 3, JSON.stringify(hitColour));
    await page.locator(`${ed} .crumb`).first().click();
    await page.waitForTimeout(300);
    const focusId = await page.evaluate((sel) => document.querySelector(sel).shadowRoot.activeElement?.id, ed);
    check('a crumb leaves focus on the head of the group it opens', focusId === 'head-shape', String(focusId));
    // F18: the magnifier follows the reading direction.
    await page.evaluate((sel) => { document.querySelector(sel).dir = 'rtl'; }, ed);
    const rtl = await page.evaluate((sel) => {
      const r = document.querySelector(sel).shadowRoot;
      return r.querySelector('.search svg').getBoundingClientRect().left > r.querySelector('.search input').getBoundingClientRect().left + 100;
    }, ed);
    await page.evaluate((sel) => { document.querySelector(sel).dir = 'ltr'; }, ed);
    check('in a right-to-left editor the magnifier sits at the start, on the right', rtl);
    await page.locator(`${ed} .tabs button`).first().click();
    await search.fill('');
    await page.waitForTimeout(250);
    const addFirst = await page.evaluate((sel) => {
      const root = document.querySelector(sel).shadowRoot;
      const add = root.querySelector('.add');
      const list = root.querySelector('.entities');
      return Boolean(add && list && add.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING);
    }, ed);
    check('the add-entity search box sits above the list', addFirst);
    check('editor lists the entities', (await page.locator(`${ed} .row`).count()) === 4);
    await page.screenshot({ path: `${OUT}/editor-entities.png` });

    await change(`${ed} .add [data-field="entity"]`, 'sensor.demo_no_statistics');
    check('adding an entity from the search box', (await page.locator(`${ed} .row`).count()) === 5 && (await saved()).entities?.length === 5);
    await page.waitForTimeout(600);
    check('the preview shows the added entity', (await page.locator(`${card()} .item`).count()) === 5);

    const handle = page.locator(`${ed} .row .handle`).first();
    const hb = await handle.boundingBox();
    const rowHeight = (await page.locator(`${ed} .row`).first().boundingBox()).height;
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2 + rowHeight * 1.2, { steps: 6 });
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2 + rowHeight * 2.2, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const afterDrag = await names();
    check('dragging moves an entity', afterDrag[2] === 'Flow' && afterDrag[0] === 'Return', afterDrag.join(', '));
    await page.locator(`${ed} .row .handle`).nth(2).focus();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(300);
    check('arrow keys on the handle move an entity', (await names())[0] === 'Flow');

    await page.locator(`${ed} .row`).first().locator('.row-text').click();
    await group('e-data');
    check('the entity page is one scroll: scale and long-window value show straight away',
      (await page.locator(`${ed} [data-field="y_axis"]`).count()) === 1 && (await page.locator(`${ed} [data-field="statistic"]`).count()) === 1);
    const drawHelp = (await page.locator(`${ed} [data-helper="type"]`).textContent()) ?? '';
    check('the Draw as helper names the charts it applies to', /^For Lines, Areas and Bars charts\. Automatic draws numbers as lines/.test(drawHelp), drawHelp);
    await change(`${ed} [data-field="name"]`, 'Flow temp');
    await change(`${ed} [data-field="color"]`, '#ff0000');
    await group('e-line');
    await change(`${ed} [data-field="width"]`, 3);
    await page.locator(`${ed} [data-field="line_style"]`).selectOption('dotted');
    await page.waitForTimeout(250);
    await group('e-number');
    await page.locator(`${ed} [data-field="show_unit"]`).click();
    await page.waitForTimeout(400);
    const first = (await saved()).entities[0];
    check('editing name, colour, width, line type and unit switch',
      first.name === 'Flow temp' && first.color === '#ff0000' && first.width === 3 && first.line_style === 'dotted' && first.show_unit === false,
      JSON.stringify(first));
    check('the unit disappears from the value', (await page.locator(`${card()} .item`).first().locator('.unit').count()) === 0);
    await page.screenshot({ path: `${OUT}/editor-entity.png`, fullPage: true });
    await page.locator(`${ed} button[aria-label="All entities"]`).click();
    await page.locator(`${ed} .row`).last().locator('button[title="Remove"]').click();
    await page.waitForTimeout(250);
    check('removing an entity', (await saved()).entities.length === 4);

    await tab('Time');
    check('groups start folded', (await page.locator(`${ed} .group-body`).count()) === 0);
    await group('toolbar-buttons');
    await group('menu-entries');
    const toolbarList = `${ed} .range-list[data-list="quick_ranges"]`;
    const menuList = `${ed} .range-list[data-list="presets"]`;
    check('the presets row is gone from the toolbar buttons', (await page.locator(`${toolbarList} .toggle`, { hasText: 'Today' }).count()) === 0);
    check('the add row starts with "Past"', (await page.locator(`${toolbarList} .add-range .past`).textContent()) === 'Past');
    await page.locator(`${toolbarList} .toggle-main`, { hasText: 'Past 6 hours' }).click();
    await page.waitForTimeout(250);
    check('tapping a standard button hides it', !(await saved()).quick_ranges.includes('6h'));
    // F41: the chosen tab and a chosen chip keep their tint and lose the ring; the chip keeps its tick.
    await page.mouse.move(0, 0);
    const edLook = (sel) => page.locator(sel).first().evaluate((el) => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, shadow: s.boxShadow, tick: Boolean(el.querySelector('svg')) };
    });
    const tabs = [await edLook(`${ed} [role="tab"][aria-selected="true"]`), await edLook(`${ed} [role="tab"][aria-selected="false"]`)];
    const chips = [await edLook(`${toolbarList} .toggle.on:not(.custom)`), await edLook(`${toolbarList} .toggle:not(.on)`)];
    check('editor: the chosen tab and a chosen range chip have their own background, no box-shadow, and the chip its tick',
      tabs[0].bg !== tabs[1].bg && tabs[0].shadow === 'none' && chips[0].bg !== chips[1].bg && chips[0].shadow === 'none' && chips[0].tick, JSON.stringify({ tabs, chips }));
    await page.locator(`${toolbarList} .amount`).fill('45');
    await page.locator(`${toolbarList} .unit`).selectOption('m');
    await page.locator(`${toolbarList} .add-length`).click();
    await page.waitForTimeout(300);
    check('a custom length is added and switched on', (await saved()).quick_ranges[0] === '45m');
    check('custom lengths come after the standard ones, in their own shade',
      (await page.locator(`${toolbarList} .toggle`).last().getAttribute('class')).includes('custom'));
    await page.locator(`${card()} .with-icon`).click();
    const buttons = (await page.locator(`${card()} .menu .chips button`).allTextContents()).map((b) => b.trim());
    await page.keyboard.press('Escape');
    check('the menu shows 45m and not 6h', buttons.includes('45m') && !buttons.includes('6h'), buttons.join(' '));
    await page.locator(`${toolbarList} .toggle.custom .toggle-main`).click();
    await page.waitForTimeout(250);
    let cfg = await saved();
    check('switching a custom length off keeps it for later', !(cfg.quick_ranges ?? []).includes('45m') && cfg.unused_quick_ranges?.includes('45m'));
    await page.locator(`${toolbarList} .toggle.custom .chip-remove`).click();
    await page.locator(`${toolbarList} .toggle-main`, { hasText: 'Past 6 hours' }).click();
    await page.waitForTimeout(250);
    cfg = await saved();
    check('deleting a custom length removes it', !('unused_quick_ranges' in cfg) && !('quick_ranges' in cfg), JSON.stringify(cfg.quick_ranges));
    const menuOrder = await page.evaluate((sel) => {
      const list = document.querySelector(sel).shadowRoot.querySelector('.range-list[data-list="presets"]');
      const chips = list.querySelector('.chips');
      const add = list.querySelector('.add-range');
      return Boolean(chips.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING);
    }, ed);
    check('in the menu list the add row sits below the presets', menuOrder);
    await page.locator(`${menuList} .amount`).fill('6');
    await page.locator(`${menuList} .unit`).selectOption('d');
    await page.locator(`${menuList} .add-length`).click();
    await page.waitForTimeout(300);
    const menu = (await saved()).presets;
    check('custom menu lengths go behind the presets', menu?.[menu.length - 1] === '6d', JSON.stringify(menu));
    await page.locator(`${menuList} .direction`).selectOption('next');
    await page.locator(`${menuList} .amount`).fill('1');
    await page.locator(`${menuList} .unit`).selectOption('d');
    await page.locator(`${menuList} .add-length`).click();
    await page.waitForTimeout(300);
    const withNext = (await saved()).presets;
    check('a Next length can be added to the menu', withNext?.[withNext.length - 1] === '+1d', JSON.stringify(withNext));
    await page.locator(`${card()} .with-icon`).click();
    await page.locator(`${card()} .menu button`, { hasText: 'Next day' }).click();
    await page.waitForTimeout(500);
    const nextWindow = await page.evaluate((sel) => {
      const w = document.querySelector(sel)._window;
      return { startsNow: Math.abs(w.start - Date.now()) < 120000, hours: (w.end - w.start) / 3600000 };
    }, card());
    check('Next day runs from now into the future', nextWindow.startsNow && nextWindow.hours === 24, JSON.stringify(nextWindow));
    await quick(page, '24h');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/editor-general.png`, fullPage: true });
    check('dragging the chart sits under the starting window, outside the groups',
      (await page.locator(`${ed} [data-field="drag_action"]`).count()) === 1 &&
        (await page.locator(`${ed} .group [data-field="drag_action"]`).count()) === 0);
    const labelWidth = await page.evaluate((sel) => Math.round(document.querySelector(sel).shadowRoot.querySelector('.toolbar .label').getBoundingClientRect().width), card());
    await part('show_range_label').click();
    await page.waitForTimeout(400);
    check('the dates and times can be hidden', (await page.locator(`${card()} .toolbar .label:not(.placeholder)`).count()) === 0);
    const gap = await page.evaluate((sel) => {
      const root = document.querySelector(sel).shadowRoot;
      const placeholder = root.querySelector('.toolbar .label.placeholder');
      return placeholder ? { width: Math.round(placeholder.getBoundingClientRect().width), hidden: getComputedStyle(placeholder).visibility } : null;
    }, card());
    // The quick ranges go into the menu too, so the empty space is at least as wide as the dates were.
    check('without them their space stays, empty', gap && gap.hidden === 'hidden' && gap.width >= labelWidth, JSON.stringify(gap) + ` label was ${labelWidth}`);
    await page.screenshot({ path: `${OUT}/no-label-toolbar.png` });
    await part('show_range_label').click();
    await page.waitForTimeout(300);
    const resetShown = await page.locator(`${card()} .toolbar [aria-label="Back to the starting window"]`).count();
    for (const field of ['show_arrows', 'show_now_button', 'show_reset_button', 'show_download']) {
      await part(field).click();
      await page.waitForTimeout(200);
    }
    const controls = await page.evaluate((sel) => {
      const bar = document.querySelector(sel).shadowRoot.querySelector('.toolbar');
      return {
        arrows: bar.querySelectorAll('[aria-label="Previous period"], [aria-label="Next period"]').length,
        now: bar.querySelectorAll('.now').length,
        reset: bar.querySelectorAll('[aria-label="Back to the starting window"]').length,
        download: bar.querySelectorAll('[aria-label="Download"]').length,
      };
    }, card());
    check('arrows, Now, reset and download can each be hidden', resetShown === 1 && controls.arrows === 0 && controls.now === 0 && controls.reset === 0 && controls.download === 0, JSON.stringify(controls));
    for (const field of ['show_range_label', 'show_quick_ranges', 'show_presets_menu']) {
      await part(field).click();
      await page.waitForTimeout(200);
    }
    check('with every control off the toolbar row goes', (await page.locator(`${card()} .toolbar-wrap`).count()) === 0);
    await page.screenshot({ path: `${OUT}/no-toolbar.png` });
    await part('show_reset_button').click();
    await page.waitForTimeout(200);
    check('the reset button alone keeps the toolbar row', (await page.locator(`${card()} .toolbar-wrap`).count()) === 1);
    for (const field of ['show_arrows', 'show_now_button', 'show_download', 'show_range_label', 'show_quick_ranges', 'show_presets_menu']) {
      await part(field).click();
      await page.waitForTimeout(150);
    }
    check('and comes back', (await page.locator(`${card()} .toolbar .now`).count()) === 1);
    await box('toolbar_position', 'Off');
    check('toolbar position Off removes the toolbar', (await page.locator(`${card()} .toolbar-wrap`).count()) === 0);
    await box('toolbar_position', 'Top');

    await tab('Style');
    await group('values');
    await change(`${ed} [data-field="name_size"]`, 15);
    const nameSize = await page.evaluate((sel) => getComputedStyle(document.querySelector(sel).shadowRoot.querySelector('.item .name')).fontSize, card());
    check('name text size reaches the card', nameSize === '15px', nameSize);
    const styleTab = await page.getByRole('tab', { name: /^Style, \d+ changed$/ }).count();
    check('a tab with changed settings says so in its name', styleTab === 1);
    await page.locator(`${ed} [data-field="values_placement"]`).selectOption('below');
    await page.waitForTimeout(300);
    const below = await page.evaluate((sel) => {
      const root = document.querySelector(sel).shadowRoot;
      return Boolean(root.querySelector('.chart-wrap').compareDocumentPosition(root.querySelector('.values')) & Node.DOCUMENT_POSITION_FOLLOWING);
    }, card());
    check('the values row can sit below the chart', below);
    await page.screenshot({ path: `${OUT}/values-below.png` });
    await page.locator(`${ed} [data-field="values_placement"]`).selectOption('above');
    await page.locator(`${ed} [data-field="name_align"]`).selectOption('center');
    await page.waitForTimeout(300);
    const nameAlign = await page.evaluate((sel) => getComputedStyle(document.querySelector(sel).shadowRoot.querySelector('.item')).alignItems, card());
    check('names can be centred on their values', nameAlign === 'center', nameAlign);
    // evaluateAll: a missing option counts as a FAIL instead of a timeout that ends the run.
    const holdOption = (field) => page.locator(`${ed} [data-field="${field}"] option[value="line_focus"]`).evaluateAll((els) => els.map((el) => el.disabled));
    await page.locator(`${ed} [data-field="line_focus"]`).click();
    await page.waitForTimeout(300);
    const [holdOpts, tapOpts] = [await holdOption('value_hold_action'), await holdOption('value_tap_action')];
    const holdShown = await page.locator(`${ed} [data-field="value_hold_action"]`).evaluate((el) => el.selectedOptions[0]?.textContent.trim());
    check('with line focus off the two action selects keep a disabled line_focus choice, and the hold select still shows it',
      holdOpts.length === 1 && holdOpts[0] === true && tapOpts.length === 1 && tapOpts[0] === true && holdShown === 'Pick out the line, again to undo', `${holdOpts} | ${tapOpts} | ${holdShown}`);
    await page.locator(`${ed} [data-field="line_focus"]`).click();
    await page.waitForTimeout(300);
    await box('values_align', 'Spread');
    await change(`${ed} [data-field="values_gap"]`, 30);
    const layout = await page.evaluate((sel) => {
      const style = getComputedStyle(document.querySelector(sel).shadowRoot.querySelector('.values'));
      return `${style.justifyContent} ${style.columnGap}`;
    }, card());
    check('values spread to both edges with the chosen gap', layout === 'space-between 30px', layout);
    await group('chart');
    await page.locator(`${ed} [data-field="tooltip"]`).click();
    await seeCard();
    const chartBox = await page.locator(`${card()} .chart-wrap`).boundingBox();
    const live = await page.locator(`${card()} .values`).innerText();
    await page.mouse.move(chartBox.x + chartBox.width * 0.3, chartBox.y + chartBox.height * 0.5);
    await page.waitForTimeout(200);
    const hovered = await page.locator(`${card()} .values`).innerText();
    const tip = await page.locator(`${card()} .tooltip`).count();
    check('with the tooltip on, the values row keeps the current values', tip === 1 && hovered === live);
    await page.mouse.move(0, 0);
    await page.locator(`${ed} [data-field="tooltip"]`).click();
    await page.waitForTimeout(300);
    // Folded again, so the card stays on screen (it draws only there) while the axis settings are clicked.
    await group('chart');
    await group('space');
    check('chart height sits with the space settings', (await page.locator(`${ed} .group[data-group="space"] [data-field="height"]`).count()) === 1);
    await change(`${ed} [data-field="x_padding_right"]`, 10);
    const xAxis = (await option('xAxis'))[0];
    check('space after the end puts the now line inside the chart', xAxis.max > Date.now());
    check('the now line is drawn on a rolling window', (await option('series')).some((s) => /^__now(:|$)/.test(s.id)));
    await change(`${ed} [data-field="y_padding_top"]`, 0);
    await seeCard();
    const top = await page.evaluate((sel) => document.querySelector(sel)._chart.getOption().yAxis[0].max({ min: 20, max: 40 }), card());
    check('0 space above puts the highest value on the edge', top === 40, String(top));
    await group('axes');
    await page.locator(`${ed} [data-field="x_axis_grid"]`).selectOption('solid');
    await page.waitForTimeout(400);
    check('vertical grid lines for the time axis', (await option('xAxis'))[0].splitLine.show === true);
    // Two scales: the units show without the setting.
    await seeCard();
    const units = await page.evaluate((sel) => {
      const root = document.querySelector(sel).shadowRoot;
      const wrap = root.querySelector('.chart-wrap').getBoundingClientRect();
      const chart = document.querySelector(sel)._chart;
      const left = chart.convertToPixel({ xAxisIndex: 0 }, chart.getOption().xAxis[0].min);
      return [...root.querySelectorAll('.axis-unit')].map((el) => {
        const r = el.getBoundingClientRect();
        return { text: el.textContent, centre: r.left + r.width / 2 - wrap.left, plotLeft: left };
      });
    }, card());
    const leftUnit = units.find((u) => u.centre < u.plotLeft);
    check('units sit above the scales', units.length === 2, units.map((u) => u.text).join(' '));
    check('the left unit is centred over its numbers', leftUnit && Math.abs(leftUnit.centre - (4 + leftUnit.plotLeft - 8) / 2) < 2,
      leftUnit ? `centre ${leftUnit.centre.toFixed(1)}, column ${(4).toFixed(0)}-${(leftUnit.plotLeft - 8).toFixed(0)}` : 'none');
    await page.screenshot({ path: `${OUT}/editor-visual.png`, fullPage: true });
    check('units with two scales: nothing saved for them', (await saved()).y_axis_units === undefined);
    await page.locator(`${ed} [data-field="y_axis_units"]`).click();
    await seeCard();
    check('units switched off on two scales: saved as false and gone from the chart',
      (await saved()).y_axis_units === false && (await page.locator(`${card()} .axis-unit`).count()) === 0);
    await page.locator(`${ed} [data-field="y_axis_units"]`).click();
    await seeCard();
    check('units switched back on: the setting leaves the config', (await saved()).y_axis_units === undefined && (await page.locator(`${card()} .axis-unit`).count()) === 2);

    // The card's line width, which an entity's own width overrides.
    await group('chart');
    await change(`${ed} [data-field="line_width"]`, 4);
    await page.locator(card()).scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const wide = await saved();
    check('the card line width is saved', wide.line_width === 4, String(wide.line_width));
    const ownWidth = (index) => (typeof wide.entities[index] === 'string' ? undefined : wide.entities[index].width);
    const lineWidths = (await option('series'))
      .filter((s) => s.type === 'line' && /^\d+:[^#]+$/.test(s.id) && !s.id.includes(':live'))
      .map((s) => ({ id: s.id, width: s.lineStyle.width, expected: ownWidth(Number(s.id.split(':')[0])) ?? 4 }));
    check('lines take the card width unless their entity sets one',
      lineWidths.length > 1 && lineWidths.some((l) => l.expected !== 4) && lineWidths.every((l) => l.width === l.expected), JSON.stringify(lineWidths));
    await tab('Chart');
    const plain = wide.entities.findIndex((e) => typeof e === 'string' || e.width === undefined);
    await page.locator(`${ed} .row`).nth(plain).locator('.row-text').click();
    const startWidth = await page.locator(`${ed} [data-field="width"]`).first().inputValue();
    await change(`${ed} [data-field="name"]`, 'Card width');
    const renamed = (await saved()).entities[plain];
    check("an entity page starts at the card width and saves no width of its own", startWidth === '4' && renamed.name === 'Card width' && !('width' in renamed),
      `${startWidth} ${JSON.stringify(renamed)}`);
    await page.locator(`${ed} button[aria-label="All entities"]`).click();
    await tab('Style');
    await change(`${ed} [data-field="line_width"]`, 2);
    check('a card line width of 2 is not saved', !('line_width' in (await saved())));

    await tab('Data');
    for (const id of ['performance', 'data', 'csv']) await group(id);
    const helpers = await page.locator(`${ed} [data-helper]`).count();
    check('every Advanced setting has an explanation', helpers === 10, `${helpers} of 10`);
    await page.locator(`${ed} [data-field="lightweight"]`).click();
    await page.waitForTimeout(250);
    const advanced = await saved();
    check('lightweight off without writing animation', advanced.lightweight === false && !('animation' in advanced));
    await page.screenshot({ path: `${OUT}/editor-advanced.png`, fullPage: true });
    check('no page errors in the editor', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- Editor resets: one per field, the toolbar parts and each range list ----
  {
    const ed = 'chart-explorer-card-editor';
    const order = ['24h', '1h', '6h', '12h', '7d', '30d', '1y'];
    const { page, context, errors } = await open(`?editor=1&only=1&live=0&delay=50&set=${encodeURIComponent(JSON.stringify({ quick_ranges: order }))}`, { width: 1400, height: 1400 });
    await page.waitForTimeout(1200);
    const saved = async () => JSON.parse((await page.locator('#saved-config').textContent()) || '{}');
    const active = () => page.evaluate((sel) => {
      const el = document.querySelector(sel).shadowRoot.activeElement;
      return el ? (el.dataset.key ?? el.className) : null;
    }, ed);
    const resetOf = (key) => page.locator(`${ed} .field`).filter({ has: page.locator(`ha-form[data-key="${key}"]`) }).locator('.field-reset');
    check('the starting config is on the page before any change', isDeepStrictEqual((await saved()).quick_ranges, order));

    await page.locator(`${ed} .tabs button`, { hasText: 'Style' }).click();
    await page.locator(`${ed} .group[data-group="values"] .group-head`).click();
    await page.waitForTimeout(200);
    const noButton = await resetOf('value_position').count();
    await page.locator(`${ed} [data-field="value_position"] label.opt`, { hasText: 'Below' }).click();
    await page.waitForTimeout(300);
    const changed = await saved();
    const name = await resetOf('value_position').getAttribute('aria-label');
    check('a changed field gets a reset button named with its default', noButton === 0 && changed.value_position === 'below' && /^Reset .+ to Above$/.test(name ?? ''), `${noButton} ${name}`);
    await resetOf('value_position').click();
    await page.waitForTimeout(300);
    const expected = { ...changed };
    delete expected.value_position;
    check('its reset leaves the config as it was without that key', isDeepStrictEqual(await saved(), expected), JSON.stringify(await saved()));
    check('and puts focus in the field', (await active()) === 'value_position', String(await active()));
    check('the gutter stays when the button goes', (await resetOf('value_position').count()) === 0 &&
      (await page.locator(`${ed} .field`).filter({ has: page.locator('ha-form[data-key="value_position"]') }).locator('.gutter').count()) === 1);

    await page.locator(`${ed} .tabs button`, { hasText: 'Time' }).click();
    await page.locator(`${ed} .mock button[aria-label="Now button"]`).click();
    await page.waitForTimeout(300);
    await page.locator(`${ed} .mock button[aria-label="Reset button"]`).click();
    await page.waitForTimeout(300);
    const partsReset = page.locator(`${ed} .field`).filter({ has: page.locator('.mock') }).locator('.field-reset');
    const hidden = (await saved()).show_now_button === false && (await saved()).show_reset_button === false;
    await partsReset.click();
    await page.waitForTimeout(300);
    const restored = await saved();
    check('the toolbar parts reset shows them all again', hidden && !('show_now_button' in restored) && !('show_reset_button' in restored) && (await partsReset.count()) === 0);

    await page.locator(`${ed} .group[data-group="toolbar-buttons"] .group-head`).click();
    await page.waitForTimeout(200);
    await page.locator(`${ed} .range-list[data-list="quick_ranges"] .field-reset`).click();
    await page.waitForTimeout(300);
    check('the quick ranges reset restores the default order', !('quick_ranges' in (await saved())), JSON.stringify((await saved()).quick_ranges));
    check('and focuses the first entry', (await active()) === 'range-list' || /toggle-main/.test(String(await page.evaluate((sel) => document.querySelector(sel).shadowRoot.activeElement?.className, ed))));
    check('no page errors in the editor resets', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- Seasonal effects: a visit on the canvas under the chart, the note, the browser switch, reduced motion ----
  {
    const santa = `?only=1&live=0&set=${encodeURIComponent(JSON.stringify({ effects: ['santa'], effects_on_days: false }))}`;
    // Painted pixels on the effects canvas.
    const painted = (page) => page.locator(card()).evaluate((el) => {
      const canvas = el.shadowRoot.querySelector('canvas.effects');
      if (!canvas?.width) return 0;
      const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let n = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i]) n++;
      return n;
    });
    const stored = (page) => page.evaluate(() => localStorage.getItem('chart-explorer-card-effects'));
    const { page, context, errors } = await open(santa);
    const note = page.locator(`${card()} .effects-note`);
    await note.waitFor({ timeout: 8000 }).catch(() => {});
    let seen = 0;
    for (let i = 0; i < 40 && seen <= 50; i++) {
      await page.waitForTimeout(200);
      seen = await painted(page);
    }
    check('effects: a forced Santa draws on the canvas under the chart', seen > 50, `${seen} px`);
    check('effects: the first visit shows the note with its two buttons', (await note.locator('button').count()) === 2);
    check('effects: the canvas sits before the chart and takes no pointer', await page.locator(card()).evaluate((el) => {
      const canvas = el.shadowRoot.querySelector('canvas.effects');
      return canvas.nextElementSibling?.classList.contains('chart') && getComputedStyle(canvas).pointerEvents === 'none' && canvas.getAttribute('aria-hidden') === 'true';
    }));
    await page.screenshot({ path: `${OUT}/effects-santa.png` });
    await note.locator('button').last().click();
    await page.waitForTimeout(300);
    check('effects: Turn off in this browser stores the choice, wipes the canvas and removes the note', (await stored(page)) === 'off' && (await painted(page)) === 0 && (await note.count()) === 0, `${await stored(page)}, ${await painted(page)} px`);
    check('effects: a visit logs no error', errors.length === 0, errors.join(' | '));
    await context.close();

    // A sensor that changes several times a second keeps a redraw pending; visits must not wait for it (0.10.2 test build).
    const busy = await open(santa);
    await busy.page.locator(card()).evaluate((el) => setInterval(() => el._requestDraw(), 200));
    let busyPx = 0;
    for (let i = 0; i < 50 && busyPx <= 50; i++) {
      await busy.page.waitForTimeout(200);
      busyPx = await painted(busy.page);
    }
    check('effects: a visit plays on a card whose redraw is always pending', busyPx > 50, `${busyPx} px`);
    // Leaving the page ends the visit and clears the timer that hides the note, so the note has to go with them.
    const noteLeft = await busy.page.locator(card()).evaluate(async (el) => {
      const shown = () => el.shadowRoot.querySelector('.effects-note') !== null;
      const before = shown();
      const { parentNode, nextSibling } = el;
      el.remove();
      parentNode.insertBefore(el, nextSibling);
      await el.updateComplete;
      return [before, shown()];
    });
    check('effects: a card taken off the page during a visit comes back without the note', noteLeft[0] && !noteLeft[1], JSON.stringify(noteLeft));
    await busy.context.close();

    const still = await open(santa, undefined, { reducedMotion: 'reduce' });
    await still.page.waitForTimeout(3500);
    check('effects: nothing plays on a device set to reduce motion', (await painted(still.page)) === 0 && (await still.page.locator(`${card()} .effects-note`).count()) === 0);
    await still.context.close();

    // The setting left at its default, on the device's date; "effects" in the query keeps open() from turning them off.
    for (const [day, plays] of [['2026-12-24', true], ['2026-12-23', false], ['2027-01-01', true]]) {
      const context = await browser.newContext({ viewport: { width: 820, height: 1000 }, deviceScaleFactor: 1, locale: 'en-GB' });
      const dated = await context.newPage();
      await dated.clock.setFixedTime(new Date(`${day}T12:00:00`));
      await dated.goto(`${base}?only=1&live=0&effects=default`);
      let px = 0;
      for (let i = 0; i < 30 && px <= 50; i++) {
        await dated.waitForTimeout(200);
        px = await painted(dated);
      }
      check(`effects: with no setting, ${plays ? 'a visit plays' : 'nothing plays'} on ${day}`, plays ? px > 50 : px === 0, `${px} px`);
      await context.close();
    }

    // Presents stay behind on a line chart once the sled has gone, and a longer duration plays pass after pass.
    const state = (p, n = 0) => p.locator('chart-explorer-card').nth(n).evaluate((el) => ({ started: Number.isFinite(el._effects?._started), playing: el._effects?._frame !== undefined }));
    const gifts = await open(santa);
    let done = false;
    for (let i = 0; i < 300 && !done; i++) {
      await gifts.page.waitForTimeout(200);
      const s = await state(gifts.page);
      done = s.started && !s.playing;
    }
    const left = await painted(gifts.page);
    check('effects: Santa leaves presents behind on a line chart', done && left > 50, `${left} px after the visit`);
    await gifts.context.close();
    const longer = await open(`?only=1&live=0&set=${encodeURIComponent(JSON.stringify({ effects: ['santa'], effects_on_days: false, effects_duration: 1, effects_every: 1 }))}`);
    await longer.page.waitForTimeout(35_000);
    check('effects: with a duration of a minute the effect is still playing after 35 seconds', (await state(longer.page)).playing);
    await longer.context.close();

    // Two charts on one page take turns (0.10.2 test build: one card kept winning).
    const pair = await open(`?live=0&set=${encodeURIComponent(JSON.stringify({ effects: ['santa'], effects_on_days: false, effects_every: 0.25 }))}`, { width: 1400, height: 1600 });
    const cardsNow = () => pair.page.locator('chart-explorer-card').evaluateAll((els) => els.map((el) => ({ started: Number.isFinite(el._effects?._started), playing: el._effects?._frame !== undefined, can: Boolean(el._effects?.canTest()) })));
    let turns = [];
    let together = false;
    // Samples each card has played without a break; an effect another card cut short would end after a few.
    const runs = [];
    let shortest = Infinity;
    for (let i = 0; i < 300 && turns.filter(Boolean).length < 2; i++) {
      await pair.page.waitForTimeout(200);
      const all = await cardsNow();
      turns = all.map((s) => s.started);
      together ||= all.filter((s) => s.playing).length > 1;
      all.forEach((s, n) => {
        if (s.playing) runs[n] = (runs[n] ?? 0) + 1;
        else if (runs[n]) {
          shortest = Math.min(shortest, runs[n]);
          runs[n] = 0;
        }
      });
    }
    check('effects: two charts on one page both play, one at a time and to the end', turns.filter(Boolean).length >= 2 && !together && shortest >= 15, `${turns.filter(Boolean).length} of ${turns.length} played, together: ${together}, shortest ${shortest * 0.2} s`);
    // Play now goes to the newest chart that can play, and ends the effect of the one playing.
    let before = [];
    for (let i = 0; i < 150 && !before.some((s) => s.playing); i++) {
      await pair.page.waitForTimeout(200);
      before = await cardsNow();
    }
    const newest = before.map((s) => s.can).lastIndexOf(true);
    const wasPlaying = before.findIndex((s) => s.playing);
    await pair.page.evaluate(() => window.dispatchEvent(new CustomEvent('chart-explorer-card-effects-test')));
    await pair.page.waitForTimeout(300);
    const after = await cardsNow();
    check('effects: Play now takes over on the newest chart', wasPlaying >= 0 && after.filter((s) => s.playing).length === 1 && after.findIndex((s) => s.playing) === newest, `was ${wasPlaying}, newest ${newest}, now ${after.findIndex((s) => s.playing)}`);
    await pair.context.close();

    // open() turns effects off for the browser, which is the state the Effects tab offers the way back from.
    const editor = await open('?editor=1&only=1&live=0', { width: 1400, height: 1000 });
    const ed = 'chart-explorer-card-editor';
    await editor.page.locator(`${ed} .tabs button`, { hasText: 'Effects' }).click();
    await editor.page.waitForTimeout(300);
    check('effects: the Effects tab lists Santa and fireworks, both ticked, with handles', (await editor.page.locator(`${ed} .effect-row.order-row input:checked`).count()) === 2 && (await editor.page.locator(`${ed} .effect-row .handle`).count()) === 2);
    check('effects: the paste box has its hint with one link, to the Effects category', (await editor.page.locator(`${ed} .effect-paste a`).evaluateAll((els) => els.length === 1 && els[0].href.startsWith('https://github.com/') && els[0].href.endsWith('/discussions/categories/effects') && els[0].rel.includes('noopener'))));
    await editor.page.screenshot({ path: `${OUT}/editor-effects.png` });
    const browserBox = editor.page.locator(`${ed} [data-field="effects_browser"]`);
    const savedBefore = await editor.page.locator('#saved-config').textContent();
    const wasOff = (await browserBox.count()) === 1 && !(await browserBox.isChecked());
    await browserBox.click();
    await editor.page.waitForTimeout(200);
    check('effects: the browser switch sits under Effects on this card and shows off while the browser has effects off', wasOff && (await editor.page.locator(`${ed} [data-field="effects_on"], ${ed} [data-field="effects_browser"]`).evaluateAll((els) => els.map((el) => el.dataset.field).join())) === 'effects_on,effects_browser');
    check('effects: the browser switch turns effects on at once and changes nothing in the config', (await stored(editor.page)) === 'on' && (await browserBox.isChecked()) && (await editor.page.locator('#saved-config').textContent()) === savedBefore);
    await browserBox.click();
    await editor.page.waitForTimeout(200);
    check('effects: the browser switch turns them off again', (await stored(editor.page)) === 'off' && !(await browserBox.isChecked()));
    await editor.page.locator(`${ed} [data-field="effects_on"]`).click();
    await editor.page.waitForTimeout(300);
    check('effects: the browser switch stays while the card has effects off', (await browserBox.count()) === 1 && (await editor.page.locator(`${ed} .effects-list`).count()) === 0);
    await editor.context.close();

    // The path a user takes: choose an effect in the editor and watch the card.
    const pick = await open('?editor=1&only=1&live=0&effects=default', { width: 1400, height: 1000 });
    const savedEffects = async () => JSON.parse((await pick.page.locator('#saved-config').textContent()) || '{}');
    // Each row with the tick its box shows, which is what the user sees; the config is read apart from it.
    const ticks = () => pick.page.locator(`${ed} .effect-row.order-row`).evaluateAll((rows) => rows.map((row) => [row.dataset.effect, row.querySelector('input').checked]));
    await pick.page.locator(`${ed} .tabs button`, { hasText: 'Effects' }).click();
    await pick.page.locator(`${ed} [data-effect="fireworks"] input`).click();
    await pick.page.locator(`${ed} [data-field="effects_on_days"]`).click();
    let pickPx = 0;
    for (let i = 0; i < 40 && pickPx <= 50; i++) {
      await pick.page.waitForTimeout(200);
      pickPx = await painted(pick.page);
    }
    const picked = await savedEffects();
    check('effects: Santa alone, every day, chosen in the editor plays on the card', pickPx > 50 && JSON.stringify(picked.effects) === '["santa"]' && picked.effects_on_days === false && JSON.stringify(await ticks()) === '[["santa",true],["fireworks",false]]', `${pickPx} px, ${JSON.stringify(picked.effects)}`);
    // The browser switch and the card's own note are one setting: each shows what the other did, and the card stops and plays with it.
    const browserSwitch = pick.page.locator(`${ed} [data-field="effects_browser"]`);
    const onAtFirst = await browserSwitch.isChecked();
    await pick.page.locator(card()).locator('.effects-note button').last().click();
    await pick.page.waitForTimeout(300);
    check('effects: Turn off in this browser on the card shows on the open editor\'s switch', onAtFirst && !(await browserSwitch.isChecked()) && (await pick.page.evaluate(() => localStorage.getItem('chart-explorer-card-effects'))) === 'off' && (await painted(pick.page)) === 0, `${onAtFirst} ${await painted(pick.page)} px`);
    await browserSwitch.click();
    let backPx = 0;
    for (let i = 0; i < 40 && backPx <= 50; i++) {
      await pick.page.waitForTimeout(200);
      backPx = await painted(pick.page);
    }
    check('effects: the browser switch turned on makes the card play again', backPx > 50 && (await browserSwitch.isChecked()), `${backPx} px`);
    await browserSwitch.click();
    await pick.page.waitForTimeout(300);
    const stoppedPx = await painted(pick.page);
    await browserSwitch.click();
    await pick.page.waitForTimeout(300);
    check('effects: the browser switch turned off stops the card at once and saves nothing', stoppedPx === 0 && JSON.stringify(await savedEffects()) === JSON.stringify(picked), `${stoppedPx} px`);
    const slide = (name, value) => pick.page.locator(`${ed} [data-field="${name}"]`).evaluate((el, v) => { el.value = String(v); el.dispatchEvent(new Event('change')); }, value);
    check('effects: duration, time between starts and speed are sliders', (await pick.page.locator(`${ed} [data-field="effects_duration"], ${ed} [data-field="effects_every"], ${ed} [data-field="effects_speed"]`).evaluateAll((els) => els.filter((el) => el.type === 'range').length)) === 3);
    await slide('effects_duration', 7);
    await pick.page.waitForTimeout(400);
    const long = await savedEffects();
    check('effects: a duration above the time between starts raises it', long.effects_duration === 7 && long.effects_every === 7 && (await pick.page.locator(`${ed} [data-field="effects_every"]`).getAttribute('min')) === '7', JSON.stringify(long));
    await slide('effects_duration', 0.25);
    await slide('effects_speed', 150);
    await pick.page.waitForTimeout(400);
    check('effects: speed is saved', (await savedEffects()).effects_speed === 150);
    // Play now starts over: the canvas is wiped and painted again, though the time between starts has not passed.
    await pick.page.locator(card()).evaluate((el) => el._effects.stop());
    await pick.page.waitForTimeout(200);
    const beforeTest = await painted(pick.page);
    await pick.page.locator(`${ed} .effects-test`).click();
    let testPx = 0;
    for (let i = 0; i < 30 && testPx <= 50; i++) {
      await pick.page.waitForTimeout(200);
      testPx = await painted(pick.page);
    }
    check('effects: Play now plays on the preview at once', beforeTest === 0 && testPx > 50, `${beforeTest} px, then ${testPx} px`);
    // A pasted effect: refused with the field that does not fit, then added, ticked and listed by its name.
    const rain = { chart_explorer_effect: 1, id: 'gold-rain', name: 'Gold & rain', kind: 'bursts', colors: ['#fdd835', '#fff'] };
    const paste = async (text) => {
      if (!(await pick.page.locator(`${ed} #effect-pack`).count())) await pick.page.locator(`${ed} .effects-open`).click();
      await pick.page.locator(`${ed} #effect-pack`).fill(text);
      await pick.page.locator(`${ed} .effects-add`).click();
      await pick.page.waitForTimeout(200);
      // Add effect asks first; a text that does not fit never gets that far.
      if (await pick.page.locator(`${ed} .effect-confirm`).count()) await pick.page.locator(`${ed} .effect-confirm .confirm`).click();
      await pick.page.waitForTimeout(300);
      return pick.page.locator(`${ed} .effect-pack-note`).textContent();
    };
    const badNote = await paste(JSON.stringify({ ...rain, colors: ['url(https://example.com/x)'] }));
    const textNote = await paste('<script>alert(1)</script>');
    check('effects: a pasted text that breaks the format is refused and nothing is saved', /colors\[0\]/.test(badNote) && /not the text of an effect/.test(textNote) && !('effects_packs' in (await savedEffects())), `${badNote} / ${textNote}`);
    const laterNote = await paste(JSON.stringify({ chart_explorer_effect: 2, id: 'later', kind: 'swarm', swarm: {} }));
    check('effects: a pasted effect of a later format gets the sentence about a newer card, and nothing is saved', /^\s*This effect needs a newer version of the card\.\s*$/.test(laterNote) && !('effects_packs' in (await savedEffects())), laterNote);
    const addedNote = await paste(JSON.stringify({ ...rain, extra: 1 }).replace(',"extra":1', ''));
    const added = await savedEffects();
    check('effects: a pasted effect is added, ticked last and listed by its name', /Gold & rain/.test(addedNote) && JSON.stringify(added.effects) === '["santa","gold-rain"]' && added.effects_packs?.length === 1 && (await pick.page.locator(`${ed} [data-effect="pasted"] .row-name`).textContent()) === 'Gold & rain' && (await pick.page.locator(`${ed} #effect-pack`).count()) === 0 && !('effects_order' in added), `${addedNote} ${JSON.stringify(added.effects)}`);
    await pick.page.screenshot({ path: `${OUT}/editor-effects-list.png` });
    await pick.page.locator(`${ed} [data-effect="pasted"] .handle`).focus();
    await pick.page.keyboard.press('ArrowUp');
    await pick.page.waitForTimeout(400);
    check('effects: a row moved past an unticked one keeps what plays and saves where the rows are', JSON.stringify((await savedEffects()).effects) === '["santa","gold-rain"]' && JSON.stringify((await savedEffects()).effects_order) === '["santa","gold-rain","fireworks"]' && JSON.stringify(await ticks()) === '[["santa",true],["pasted",true],["fireworks",false]]', JSON.stringify(await ticks()));
    await pick.page.locator(`${ed} [data-effect="pasted"] .handle`).focus();
    await pick.page.keyboard.press('ArrowUp');
    await pick.page.waitForTimeout(400);
    check('effects: the arrow keys on a handle change the order the effects play in', JSON.stringify((await savedEffects()).effects) === '["gold-rain","santa"]', JSON.stringify((await savedEffects()).effects));
    {
      const first = pick.page.locator(`${ed} .effect-row.order-row .handle`).first();
      await first.scrollIntoViewIfNeeded();
      const hb = await first.boundingBox();
      const rowHeight = (await pick.page.locator(`${ed} .effect-row`).first().boundingBox()).height;
      await pick.page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
      await pick.page.mouse.down();
      await pick.page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2 + rowHeight * 0.6, { steps: 6 });
      await pick.page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2 + rowHeight * 1.2, { steps: 6 });
      await pick.page.mouse.up();
      await pick.page.waitForTimeout(400);
      check('effects: dragging a handle changes the order too', JSON.stringify((await savedEffects()).effects) === '["santa","gold-rain"]', JSON.stringify((await savedEffects()).effects));
      await pick.page.locator(`${ed} [data-effect="pasted"] .handle`).focus();
      await pick.page.keyboard.press('ArrowUp');
      await pick.page.waitForTimeout(400);
    }
    // Rows stay where the user put them: unticked, ticked again, and when the editor is handed the saved config as on a reopen.
    await pick.page.locator(`${ed} [data-effect="pasted"] input`).click();
    await pick.page.waitForTimeout(300);
    const unticked = await savedEffects();
    await pick.page.locator(ed).evaluate((el, config) => el.setConfig(config), unticked);
    await pick.page.waitForTimeout(300);
    check('effects: an unticked row keeps its place, also after the editor opens again', JSON.stringify(unticked.effects) === '["santa"]' && JSON.stringify(unticked.effects_order) === '["gold-rain","santa","fireworks"]' && JSON.stringify(await ticks()) === '[["pasted",false],["santa",true],["fireworks",false]]', `${JSON.stringify(unticked.effects_order)} ${JSON.stringify(await ticks())}`);
    await pick.page.locator(`${ed} [data-effect="fireworks"] .handle`).focus();
    await pick.page.keyboard.press('ArrowUp');
    await pick.page.waitForTimeout(300);
    check('effects: an unticked row moves and its place is saved', JSON.stringify((await savedEffects()).effects_order) === '["gold-rain","fireworks","santa"]' && JSON.stringify((await savedEffects()).effects) === '["santa"]', JSON.stringify((await savedEffects()).effects_order));
    await pick.page.locator(`${ed} [data-effect="fireworks"] .handle`).focus();
    await pick.page.keyboard.press('ArrowDown');
    await pick.page.locator(`${ed} [data-effect="pasted"] input`).click();
    await pick.page.waitForTimeout(300);
    check('effects: ticked again, the row plays from the place it kept', JSON.stringify((await savedEffects()).effects) === '["gold-rain","santa"]' && JSON.stringify(await ticks()) === '[["pasted",true],["santa",true],["fireworks",false]]', JSON.stringify(await ticks()));
    await pick.page.locator(`${ed} [data-field="effects_random"]`).click();
    await pick.page.waitForTimeout(300);
    check('effects: random order is saved', (await savedEffects()).effects_random === true);
    await pick.page.locator(`${ed} [data-field="effects_on"]`).click();
    await pick.page.waitForTimeout(400);
    check('effects: the switch saves off, wipes the canvas and hides the other settings', (await savedEffects()).effects === 'off' && (await painted(pick.page)) === 0 && (await pick.page.locator(`${ed} .effects-list, ${ed} .effect-paste`).count()) === 0);
    // The ticks are saved with off, so the editor opened again later still has them.
    const savedOff = await savedEffects();
    await pick.page.locator(ed).evaluate((el, config) => el.setConfig(config), savedOff);
    await pick.page.waitForTimeout(300);
    await pick.page.locator(`${ed} [data-field="effects_on"]`).click();
    await pick.page.waitForTimeout(400);
    check('effects: the switch turned on again brings the ticked list back, also after the editor opens again', JSON.stringify(savedOff.effects_ticked) === '["gold-rain","santa"]' && !('effects_ticked' in (await savedEffects())) && JSON.stringify((await savedEffects()).effects) === '["gold-rain","santa"]' && (await pick.page.locator(`${ed} .effects-list`).count()) === 1, JSON.stringify((await savedEffects()).effects));
    // The pasted effect plays: bursts go on the canvas over the chart. Santa tows words and is in front too, so the report says which one played.
    let front = false;
    for (let i = 0; i < 60 && !front; i++) {
      // The test page scrolls as a whole, and a card scrolled out of view plays nothing: stay at the top, and press without scrolling to the button.
      await pick.page.evaluate(() => scrollTo(0, 0));
      await pick.page.waitForTimeout(100);
      await pick.page.locator(`${ed} .effects-test`).dispatchEvent('click');
      await pick.page.waitForTimeout(500);
      front = await pick.page.locator(card()).evaluate((el) => el.shadowRoot.querySelector('canvas.effects').classList.contains('front') && el._effects?._frame !== undefined && globalThis[Symbol.for('chart-explorer-card.debug')]?.effects.has('playing a pasted effect'));
    }
    // A burst rises for a moment before anything of it shows.
    for (let i = 0; i < 10 && front && !(await painted(pick.page)); i++) await pick.page.waitForTimeout(200);
    check('effects: the pasted effect plays, over the chart', front && (await painted(pick.page)) > 0, `${await painted(pick.page)} px`);
    await pick.page.locator(`${ed} [data-effect="pasted"] .effect-remove`).click();
    await pick.page.waitForTimeout(300);
    const removed = await savedEffects();
    check('effects: removing a pasted effect takes it out of the list and the card', JSON.stringify(removed.effects) === '["santa"]' && !('effects_packs' in removed) && !('effects_order' in removed) && (await pick.page.locator(`${ed} .effect-row`).count()) === 2, JSON.stringify(removed.effects));
    // The built-in effects have a bin too: it takes the row off this card's list, and the list's reset brings it back.
    await pick.page.locator(`${ed} [data-effect="santa"] .effect-remove`).click();
    await pick.page.waitForTimeout(300);
    const noSanta = await savedEffects();
    check('effects: the bin on a built-in effect takes its row off the list and the effect out of play', JSON.stringify(noSanta.effects) === '[]' && JSON.stringify(noSanta.effects_removed) === '["santa"]' && JSON.stringify(await ticks()) === '[["fireworks",false]]', JSON.stringify(noSanta));
    // Off and on again takes the ticks from effects_ticked, which a card written by hand can leave at Santa and fireworks.
    await pick.page.locator(ed).evaluate((el) => el.setConfig({ ...el._config, effects: 'off', effects_ticked: undefined }));
    await pick.page.locator(`${ed} [data-field="effects_on"]`).click();
    await pick.page.waitForTimeout(300);
    const backOn = await savedEffects();
    check('effects: turning the card on again leaves a removed effect off the list', JSON.stringify(backOn.effects) === '["fireworks"]' && JSON.stringify(backOn.effects_removed) === '["santa"]' && JSON.stringify(await ticks()) === '[["fireworks",true]]', JSON.stringify(backOn));
    await pick.page.locator(`${ed} [data-effect="fireworks"] .effect-remove`).click();
    await pick.page.waitForTimeout(300);
    const noneLeft = await savedEffects();
    check('effects: with both built-in effects removed the list is empty and keeps its reset', JSON.stringify(noneLeft.effects) === '[]' && JSON.stringify(noneLeft.effects_removed) === '["santa","fireworks"]' && (await pick.page.locator(`${ed} .effect-row`).count()) === 0 && (await pick.page.locator(`${ed} .effects-list .field-reset`).count()) === 1, JSON.stringify(noneLeft));
    await pick.page.screenshot({ path: `${OUT}/editor-effects-empty.png` });
    await pick.page.locator(`${ed} .effects-list .field-reset`).click();
    await pick.page.waitForTimeout(300);
    const plainNow = await savedEffects();
    check('effects: the list reset brings Santa and fireworks back, ticked, and then goes', !['effects', 'effects_removed'].some((key) => key in plainNow) && JSON.stringify(await ticks()) === '[["santa",true],["fireworks",true]]' && (await pick.page.locator(`${ed} .effects-list .field-reset`).count()) === 0, JSON.stringify(plainNow));
    // A card written by hand can name an effect in both lists. The card plays it, so it keeps its row through off and on.
    await pick.page.locator(ed).evaluate((el) => el.setConfig({ ...el._config, effects: ['santa'], effects_removed: ['santa'] }));
    for (let i = 0; i < 2; i++) {
      await pick.page.locator(`${ed} [data-field="effects_on"]`).click();
      await pick.page.waitForTimeout(300);
    }
    const inBoth = await savedEffects();
    check('effects: an effect named as played and as removed stays in play through off and on', JSON.stringify(inBoth.effects) === '["santa"]' && !('effects_removed' in inBoth) && JSON.stringify(await ticks()) === '[["santa",true],["fireworks",false]]', JSON.stringify(inBoth));
    await pick.page.locator(`${ed} .effects-list .field-reset`).click();
    await pick.page.waitForTimeout(300);
    await pick.page.locator(`${ed} [data-field="effects_on_days"]`).click();
    await pick.page.locator(`${ed} [data-field="effects_random"]`).click();
    await pick.page.waitForTimeout(400);
    const plain = await savedEffects();
    check('effects: the default list, days and order leave nothing in the config', !['effects', 'effects_on_days', 'effects_random', 'effects_packs', 'effects_order', 'effects_ticked', 'effects_removed'].some((key) => key in plain), JSON.stringify(plain));
    await pick.page.locator(`${ed} [data-effect="santa"] input`).click();
    await pick.page.locator(`${ed} [data-effect="fireworks"] input`).click();
    await pick.page.waitForTimeout(400);
    // The sequence that went wrong in test build effects6: the second box showed the first one's tick, and its click turned the card off.
    const afterBoth = await ticks();
    check('effects: with nothing ticked the card stays on with an empty list', JSON.stringify((await savedEffects()).effects) === '[]' && JSON.stringify(afterBoth) === '[["santa",false],["fireworks",false]]' && (await pick.page.locator(`${ed} .effects-list`).count()) === 1, `${JSON.stringify((await savedEffects()).effects)} ${JSON.stringify(afterBoth)}`);
    await pick.page.locator(`${ed} [data-effect="fireworks"] input`).click();
    await pick.page.waitForTimeout(300);
    check('effects: a tick on the second row plays that effect alone', JSON.stringify((await savedEffects()).effects) === '["fireworks"]' && JSON.stringify(await ticks()) === '[["santa",false],["fireworks",true]]', JSON.stringify(await ticks()));
    await pick.page.locator(`${ed} [data-effect="fireworks"] input`).click();
    await pick.page.locator(`${ed} [data-field="effects_on"]`).click();
    await pick.page.waitForTimeout(300);
    const offNow = (await savedEffects()).effects;
    await pick.page.locator(`${ed} [data-field="effects_on"]`).click();
    await pick.page.waitForTimeout(300);
    check('effects: the switch turned off and on again leaves the list empty', offNow === 'off' && JSON.stringify((await savedEffects()).effects) === '[]' && JSON.stringify(await ticks()) === '[["santa",false],["fireworks",false]]', `${offNow} ${JSON.stringify((await savedEffects()).effects)}`);
    // The text of an effect in the box: Santa's comes with an id of its own, so Add effect takes it as a new effect.
    const box = pick.page.locator(`${ed} #effect-pack`);
    const tool = (name) => pick.page.locator(`${ed} .effect-tools .effect-${name}`);
    const press = async (name) => { await tool(name).click(); await pick.page.waitForTimeout(150); return box.inputValue(); };
    const type = (change) => box.evaluate((el, [from, to]) => { el.value = el.value.replace(from, to); el.dispatchEvent(new Event('input')); }, change);
    check('effects: the box is closed until asked for, with its hint and a button to open it', (await box.count()) === 0 && (await pick.page.locator(`${ed} .effects-open`).textContent()).trim() === 'Add an effect' && (await pick.page.locator(`${ed} .effect-paste a`).count()) === 1);
    await pick.page.locator(`${ed} [data-effect="santa"] .effect-show`).click();
    await pick.page.waitForTimeout(300);
    const shownText = await box.inputValue();
    const topOf = async (selector) => (await pick.page.locator(`${ed} ${selector}`).first().boundingBox()).y;
    check('effects: the box opens under the list, above the other settings', (await topOf('.effects-list')) < (await topOf('.effect-paste')) && (await topOf('.effect-paste')) < (await topOf('[data-field="effects_on_days"]')));
    check('effects: a text just opened has nothing to undo, redo or reset', (await Promise.all(['undo', 'redo', 'reset'].map((name) => tool(name).isDisabled()))).every(Boolean) && !(await tool('copy').isDisabled()));
    await type(['My Santa', 'Santa two']);
    await pick.page.waitForTimeout(150);
    const cleared = await press('clear');
    const undone = await press('undo');
    const undoneTwice = await press('undo');
    const redone = await press('redo');
    check('effects: Clear empties the box, and Undo and Redo walk the steps', cleared === '' && /Santa two/.test(undone) && undoneTwice === shownText && /Santa two/.test(redone), `${cleared.length} ${undone.length} ${undoneTwice.length} ${redone.length}`);
    await box.focus();
    await pick.page.keyboard.press('Control+z');
    await pick.page.waitForTimeout(150);
    const keyUndo = await box.inputValue();
    await pick.page.keyboard.press('Control+y');
    await pick.page.waitForTimeout(150);
    check('effects: Ctrl+Z and Ctrl+Y do the same from the keyboard', keyUndo === shownText && /Santa two/.test(await box.inputValue()));
    await tool('copy').click();
    await pick.page.waitForTimeout(300);
    const copyNote = await pick.page.locator(`${ed} .effect-pack-note`).textContent();
    check('effects: Copy says whether the text was copied', copyNote === 'Text copied.' || /copy/i.test(copyNote), copyNote);
    await pick.page.screenshot({ path: `${OUT}/editor-effects-box.png`, fullPage: true });
    // Closing keeps a changed text: the row's button is marked, and the text is there when it opens again.
    await tool('close').click();
    await pick.page.waitForTimeout(200);
    const marked = (await box.count()) === 0 && (await pick.page.locator(`${ed} [data-effect="santa"] .effect-show.edited`).count()) === 1;
    await pick.page.locator(`${ed} .effects-open`).click();
    await pick.page.waitForTimeout(200);
    const fresh = await box.inputValue();
    await box.fill('{"kept": 1}');
    await tool('close').click();
    await pick.page.waitForTimeout(200);
    const keptLabel = (await pick.page.locator(`${ed} .effects-open`).textContent()).trim();
    await pick.page.locator(`${ed} [data-effect="santa"] .effect-show`).click();
    await pick.page.waitForTimeout(200);
    check('effects: closing the box keeps a changed text, marked on its row, and a new text apart from it', marked && fresh === '' && keptLabel === 'Continue the new effect' && /Santa two/.test(await box.inputValue()) && !('effects_packs' in (await savedEffects())), `${marked} ${keptLabel}`);
    check('effects: Reset puts the text back as it was opened, and Undo takes the reset back', (await press('reset')) === shownText && (await pick.page.locator(`${ed} [data-effect="santa"] .effect-show.edited`).count()) === 0 && /Santa two/.test(await press('undo')) && (await press('reset')) === shownText);
    // Add effect asks first: Cancel saves nothing and keeps the box, Add effect saves and closes it.
    await pick.page.locator(`${ed} .effects-add`).click();
    await pick.page.waitForTimeout(200);
    const askText = (await pick.page.locator(`${ed} .effect-confirm p`).textContent()).trim();
    await pick.page.screenshot({ path: `${OUT}/editor-effects-ask.png`, fullPage: true });
    await pick.page.locator(`${ed} .effect-confirm .cancel`).click();
    await pick.page.waitForTimeout(200);
    check('effects: Add effect asks first, and Cancel saves nothing', askText === 'Add My Santa to this card?' && !('effects_packs' in (await savedEffects())) && (await box.inputValue()) === shownText && (await pick.page.locator(`${ed} .effect-confirm`).count()) === 0, askText);
    await pick.page.locator(`${ed} .effects-add`).click();
    await pick.page.locator(`${ed} .effect-confirm .confirm`).click();
    await pick.page.waitForTimeout(300);
    const copied = await savedEffects();
    check('effects: the text of Santa shows in the box and is added as an effect of its own, last in the list', /"id": "my-santa"/.test(shownText) && shownText.split('\n').length > 10 && JSON.stringify(copied.effects) === '["my-santa"]' && copied.effects_packs?.[0]?.name === 'My Santa' && (await box.count()) === 0 && JSON.stringify(await ticks()) === '[["santa",false],["fireworks",false],["pasted",true]]', `${shownText.length} characters, ${JSON.stringify(copied.effects)}`);
    await pick.page.locator(`${ed} [data-effect="pasted"] .effect-show`).click();
    await pick.page.waitForTimeout(300);
    await type(['My Santa', 'Santa again']);
    await pick.page.locator(`${ed} .effects-add`).click();
    await pick.page.waitForTimeout(200);
    const replaceText = (await pick.page.locator(`${ed} .effect-confirm p`).textContent()).trim();
    await pick.page.locator(`${ed} .effect-confirm .confirm`).click();
    await pick.page.waitForTimeout(300);
    const changed = await savedEffects();
    check('effects: a shown text changed and added again replaces the effect, after asking', replaceText === 'Replace Santa again on this card with this text?' && changed.effects_packs?.length === 1 && changed.effects_packs[0].name === 'Santa again' && JSON.stringify(changed.effects) === '["my-santa"]' && (await pick.page.locator(`${ed} [data-effect="pasted"] .row-name`).textContent()) === 'Santa again', replaceText);
    await pick.page.locator(`${ed} .effects-open`).click();
    await pick.page.waitForTimeout(200);
    check('effects: the kept new text is still in its box', (await box.inputValue()) === '{"kept": 1}');
    await press('clear');
    await tool('close').click();
    await pick.page.screenshot({ path: `${OUT}/editor-effects-text.png`, fullPage: true });
    await pick.page.locator(`${ed} .tabs button`, { hasText: 'Data' }).click();
    await pick.page.locator(`${ed} .debug-report`).first().click();
    await pick.page.waitForTimeout(400);
    const reportText = await pick.page.locator(`${ed} .debug-text`).inputValue();
    check('effects: the debug report says what the effects did and names no time zone', /Effects on this page: [^\n]*playing santa/.test(reportText) && /playing a pasted effect/.test(reportText) && !/gold/i.test(reportText) && /Effects: browser switch/.test(reportText) && /Device time zone: UTC/.test(reportText), reportText.match(/Effects[^\n]*/g)?.join(' / '));
    check('effects: the editor path logs no error', pick.errors.length === 0, pick.errors.join(' | '));
    await pick.context.close();

    // An item the card refuses, as YAML can hold: the editor still opens, names it and offers its bin.
    // The test page builds the card first and stops at its error, so the editor is handed the config itself, as Home Assistant does.
    const broken = await open('?editor=1&only=1&live=0', { width: 1400, height: 1000 });
    await broken.page.locator(ed).evaluate((el) => el.setConfig({ ...el._config, effects: ['half-written', 'santa', 'santa'], effects_packs: [{ chart_explorer_effect: 1, id: 'gold-rain', name: 'Gold rain', kind: 'bursts', colors: ['#fdd835'] }, { id: 'half-written' }] }));
    await broken.page.locator(`${ed} .tabs button`, { hasText: 'Effects' }).click();
    await broken.page.waitForTimeout(300);
    const badText = await broken.page.locator(`${ed} [data-effect="bad"] .effect-bad`).textContent().catch(() => '');
    await broken.page.screenshot({ path: `${OUT}/editor-effects-bad.png` });
    await broken.page.locator(`${ed} [data-effect="bad"] .effect-remove`).click();
    await broken.page.waitForTimeout(300);
    const mended = JSON.parse((await broken.page.locator('#saved-config').textContent()) || '{}');
    check('effects: an item that does not fit the format has a row naming it, and its bin removes only it', /^2\. .*chart_explorer_effect/.test(badText) && mended.effects_packs?.length === 1 && mended.effects_packs[0].id === 'gold-rain' && (await broken.page.locator(`${ed} [data-effect="bad"]`).count()) === 0, badText);
    await broken.context.close();
  }

  // ---- F15: no ResizeObserver loop error at 360 px ----
  {
    const { page, context, errors } = await open('?editor=1&only=1&live=0', { width: 360, height: 900 });
    await page.waitForTimeout(1200);
    check('opening the editor at 360 px logs no window error', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  // The ResizeObserver loop error reaches only window 'error' events, so collect those before the page loads.
  {
    const context = await browser.newContext({ viewport: { width: 360, height: 900 }, deviceScaleFactor: 1, locale: 'en-GB' });
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.__win = [];
      window.addEventListener('error', (e) => window.__win.push(String(e.message)));
    });
    await page.goto(base + '?editor=1&only=1&live=0');
    await page.waitForTimeout(1200);
    const win = await page.evaluate(() => window.__win);
    check('opening the editor at 360 px fires no window error event', win.length === 0, win.join(' | '));
    await context.close();
  }

  // ---- F17: no picture-box label is cut at 360 and 440 px ----
  for (const width of [360, 440]) {
    const { page, context } = await open('?editor=1&only=1&live=0', { width, height: 1200 });
    // The dev page gives the editor 480 px and shrinks it beside the card, so size it as Home Assistant's dialog would.
    await page.locator('chart-explorer-card-editor').evaluate((editor, w) => {
      editor.style.cssText += `;width:${w}px;min-width:${w}px;flex:none`;
    }, width);
    await page.waitForTimeout(1200);
    const ed = 'chart-explorer-card-editor';
    // One walk counts the labels and finds the cut ones.
    const labels = () => page.evaluate(() => {
      const found = { n: 0, cut: [] };
      const walk = (root) => {
        for (const el of root.querySelectorAll('*')) {
          if (el.matches('.opt .head span')) {
            found.n++;
            if (el.scrollWidth > el.clientWidth) found.cut.push(el.textContent.trim());
          }
          if (el.shadowRoot) walk(el.shadowRoot);
        }
      };
      walk(document);
      return found;
    });
    const chart = await labels();
    // F17's columns are in the Values row group on the Style tab.
    await page.locator(`${ed} .tabs button`, { hasText: 'Style' }).click();
    await page.locator(`${ed} .group[data-group="values"] .group-head`).click();
    await page.waitForTimeout(300);
    const style = await labels();
    check(`picture-box labels at ${width} px are not cut`, chart.n > 0 && style.n > chart.n && chart.cut.length + style.cut.length === 0, `Chart ${chart.n}, Style ${style.n} labels, cut: ${[...chart.cut, ...style.cut].join(', ')}`);
    await page.locator(`${ed} .tabs button`, { hasText: 'Time' }).click();
    await page.waitForTimeout(300);
    const edges = await page.locator(ed).evaluate((el) => [el.shadowRoot.querySelector('.mock-title'), el.shadowRoot.querySelector('.field ha-form')].map((x) => x && Math.round(x.getBoundingClientRect().left)));
    check(`the Toolbar parts heading at ${width} px lines up with the fields`, edges[0] !== null && edges[0] === edges[1], edges.join(' vs '));
    await context.close();
  }

  // ---- N1: reference lines in the card and in the editor ----
  {
    const lines = [{ value: 21, name: 'Target', color: '#e53935' }, { value: 3, line_style: 'solid', y_axis: 'nonexistent' }];
    const { page, context, errors } = await open(`?only=1&live=0&delay=50&set=${encodeURIComponent(JSON.stringify({ reference_lines: lines }))}`);
    await page.waitForTimeout(1500);
    const drawn = await page.evaluate((sel) => {
      const chart = document.querySelector(sel)._chart;
      const option = chart.getOption();
      const refs = option.series.filter((s) => String(s.id).startsWith('__ref'));
      // The automatic range is a function of the data, so read the scale itself.
      const max = chart.getModel().getComponent('yAxis', 0).axis.scale.getExtent()[1];
      return { ids: option.series.map((s) => s.id), refs: refs.map((s) => ({ axis: s.yAxisIndex, values: s.data.map((p) => (p.value ?? p)[1]) })), max };
    }, card());
    check('reference lines are drawn after every other series, on the first scale when the scale is unknown',
      drawn.refs.length === 2 && drawn.ids.slice(-2).every((id) => String(id).startsWith('__ref')) && drawn.refs.every((r) => r.axis === 0), JSON.stringify(drawn));
    check('each reference line is two points at its value, and the scale reaches the highest', drawn.refs[0]?.values.join() === '21,21' && drawn.refs[1]?.values.join() === '3,3' && drawn.max >= 21, JSON.stringify(drawn));
    const rows = await page.evaluate((sel) => document.querySelector(sel)._config.entities.length, card());
    // ECharts writes a line's labels on its symbols, so a name on a line without symbols is never drawn.
    const label = await page.evaluate((sel) => {
      const chart = document.querySelector(sel)._chart;
      const texts = chart.getZr().storage.getDisplayList(true).filter((el) => el.style?.text === 'Target' && !el.ignore && !el.invisible);
      const box = texts[0]?.getBoundingRect().clone();
      if (box) box.applyTransform(texts[0].getComputedTransform());
      const plot = chart.getModel().getComponent('grid', 0).coordinateSystem.getRect();
      return { n: texts.length, line: chart.convertToPixel({ yAxisIndex: 0 }, 21), plotLeft: plot.x, box: box && { x: box.x, y: box.y, w: box.width, h: box.height } };
    }, card());
    const bottom = label.box ? label.box.y + label.box.h : NaN;
    check("a reference line's name is drawn just above its left end", label.n === 1 && bottom <= label.line && label.line - bottom < 8 && Math.abs(label.box.x - label.plotLeft) < 4, JSON.stringify(label));
    check('reference lines are not in the values row', (await page.locator(`${card()} .item`).count()) === rows, String(rows));
    check('no page errors with reference lines', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- N6: show_extrema markers ----
  {
    const { page, context, errors } = await open('?only=1&live=0&delay=50');
    await page.waitForTimeout(1000);
    await page.evaluate((sel) => document.querySelector(sel).setConfig({
      type: 'custom:chart-explorer-card',
      default_range: '24h',
      entities: [{ entity: 'sensor.demo_house_power', show_extrema: true }, { entity: 'sensor.demo_solar_power' }],
    }), card());
    await page.waitForTimeout(1500);
    const drawn = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const series = el._chart.getOption().series;
      const line = series.find((s) => /^\d+:sensor\.demo_house_power$/.test(String(s.id)));
      const values = (line?.data ?? []).map((p) => p[1]).filter((v) => v !== null);
      const marks = series.filter((s) => /:(min|max)(:\d+)?$/.test(String(s.id)));
      return {
        ids: series.map((s) => String(s.id)),
        marks: marks.map((s) => ({ id: String(s.id).replace(/:\d+$/, ''), value: (s.data[0].value ?? s.data[0])[1], label: s.data[0].label?.formatter })),
        low: Math.min(...values),
        high: Math.max(...values),
        items: el.shadowRoot.querySelectorAll('.item').length,
      };
    }, card());
    check('show_extrema adds two marker series, after every other series, for the row that sets it only',
      drawn.marks.length === 2 && drawn.ids.slice(-2).every((id) => /:(min|max)(:\d+)?$/.test(id)) && drawn.marks.every((m) => m.id.includes('house_power')), JSON.stringify(drawn));
    check('the markers sit at the highest and lowest value the line draws',
      drawn.marks.find((m) => m.id.endsWith(':max'))?.value === drawn.high && drawn.marks.find((m) => m.id.endsWith(':min'))?.value === drawn.low, JSON.stringify(drawn));
    check('each label carries a value with its unit and a time', drawn.marks.length === 2 && drawn.marks.every((m) => /W\n.*\d/.test(m.label ?? '')), JSON.stringify(drawn.marks));
    check('the markers are not in the values row', drawn.items === 2, String(drawn.items));
    const turned = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const chart = el._chart;
      const max = chart.getOption().series.find((s) => /:max(:\d+)?$/.test(String(s.id)));
      const right = Number(chart.convertToPixel({ xAxisIndex: 0 }, el._drawn.axisEnd));
      const at = (x) => max.labelLayout({ rect: { x: x - 3, y: chart.getHeight() / 2, width: 6, height: 6 }, labelRect: { width: 60, height: 28 } }).align;
      return { edge: at(right - 20), middle: at(chart.getWidth() / 2), spare: chart.getWidth() - right };
    }, card());
    check('a marker label at the plot\'s right edge turns inwards, clear of the scale numbers', // spare + 20 > 30: measured against the whole chart, the old test would have centred this label.
      turned.edge === 'right' && turned.middle === 'center' && turned.spare + 20 > 30, JSON.stringify(turned));
    const placed = await page.evaluate(async (sel) => {
      const el = document.querySelector(sel);
      el.setConfig({
        type: 'custom:chart-explorer-card',
        default_range: '24h',
        entities: [{ entity: 'sensor.demo_house_power' }, { entity: 'sensor.demo_solar_power', show_extrema: true }],
      });
      await new Promise((r) => setTimeout(r, 1500));
      const chart = el._chart;
      const max = chart.getOption().series.find((s) => /solar_power:max(:\d+)?$/.test(String(s.id)));
      window.__placed = 0;
      const layout = max.labelLayout;
      chart.setOption({ series: [{ id: max.id, labelLayout: (p) => { window.__placed++; return layout(p); } }] });
      chart.resize({ width: chart.getWidth() - 2 });
      await new Promise((r) => setTimeout(r, 300));
      return { calls: window.__placed, label: max.data[0].label.formatter };
    }, card());
    check('ECharts places the marker labels (LabelLayout is registered)', placed.calls > 0, String(placed.calls));
    check('a kW line on a W scale is labelled in kW, as its tooltip', /^[\d.,]+ kW\n/.test(placed.label), JSON.stringify(placed.label));
    check('no page errors with show_extrema', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- N3: color_thresholds ----
  {
    const { page, context, errors } = await open('?only=1&live=0&delay=50');
    await page.waitForTimeout(1000);
    const house = 'sensor.demo_house_power';
    const setCard = (config) => page.evaluate((arg) => document.querySelector(arg.sel).setConfig({ type: 'custom:chart-explorer-card', default_range: '24h', ...arg.config }), { sel: card(), config });
    // Reads the canvas where the line is drawn: for points of the series clear of the threshold's
    // pixel row, does a pixel within two pixels of the point have the colour of its side?
    const probe = (keyRe, threshold, hi, lo, calm = 10) => page.evaluate((arg) => {
      const chart = document.querySelector(arg.sel)._chart;
      const series = chart.getOption().series.find((s) => new RegExp(arg.keyRe).test(String(s.id)));
      const ctx = chart.getDom().querySelector('canvas').getContext('2d');
      const axis = series.yAxisIndex ?? 0;
      const edge = chart.convertToPixel({ yAxisIndex: axis }, arg.threshold);
      const seen = { above: [], below: [] };
      const at = (point) => (point?.[1] == null ? NaN : chart.convertToPixel({ yAxisIndex: axis }, point[1]));
      // The live dot keeps the row colour, so samples it covers are skipped.
      const live = chart.getOption().series.find((s) => String(s.id).startsWith(`${series.id}:live`))?.data?.at(-1);
      const livePixel = live ? chart.convertToPixel({ xAxisIndex: 0, yAxisIndex: axis }, live.value ?? live) : null;
      series.data.forEach((point, i) => {
        if (point[1] === null) return;
        const x = Math.round(chart.convertToPixel({ xAxisIndex: 0 }, point[0]));
        const y = Math.round(at(point));
        // Thin peaks are only partly covered by the stroke, so only points on a calm stretch are read.
        if (!(Math.abs(at(series.data[i - 1]) - y) < arg.calm && Math.abs(at(series.data[i + 1]) - y) < arg.calm)) return;
        if (!chart.containPixel({ gridIndex: 0 }, [x, y]) || Math.abs(y - edge) < 6) return;
        if (livePixel && Math.hypot(x - livePixel[0], y - livePixel[1]) < 9) return;
        (y < edge ? seen.above : seen.below).push([x, y]);
      });
      const matches = (x, y, rgb) => {
        for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
          const d = ctx.getImageData(x + dx, y + dy, 1, 1).data;
          if (Math.hypot(d[0] - rgb[0], d[1] - rgb[1], d[2] - rgb[2]) < 60) return true;
        }
        return false;
      };
      const sample = (list, rgb) => {
        const picked = list.filter((_, i) => i % Math.max(1, Math.floor(list.length / 12)) === 0);
        return { n: picked.length, ok: picked.filter(([x, y]) => matches(x, y, rgb)).length };
      };
      return { edge, above: sample(seen.above, arg.hi), below: sample(seen.below, arg.lo), total: [seen.above.length, seen.below.length], live: Boolean(livePixel) };
    }, { sel: card(), keyRe, threshold, hi, lo, calm });
    const RED = [255, 0, 0];
    const BLUE = [0, 0, 255];
    const sides = (r) => r.above.n >= 3 && r.below.n >= 3 && r.above.ok === r.above.n && r.below.ok === r.below.n;

    await setCard({ entities: [{ entity: house, color: '#0000ff' }] });
    await page.waitForTimeout(1500);
    const middle = await page.evaluate((sel) => {
      const values = document.querySelector(sel)._chart.getOption().series.find((s) => s.id === '0:sensor.demo_house_power').data.map((p) => p[1]).filter((v) => v !== null).sort((a, b) => a - b);
      return Math.round(values[Math.floor(values.length / 2)]);
    }, card());
    await setCard({ entities: [{ entity: house, color: '#0000ff', color_thresholds: [{ value: middle, color: '#ff0000' }] }, { entity: 'sensor.demo_heat_pump_power', color: '#888888' }], fade_rescale: true });
    await page.waitForTimeout(1500);
    const before = await probe('^0:sensor\\.demo_house_power$', middle, RED, BLUE);
    check('color_thresholds draws the line above its value in the threshold colour and below it in the row colour', sides(before), JSON.stringify(before));

    await page.mouse.move(0, 0);
    await page.locator(`${card()} .item .name`).nth(1).click();
    await page.waitForTimeout(800);
    const faded = await probe('^0:sensor\\.demo_house_power$', middle, RED, BLUE);
    check('the colour edge follows the axis when fading the other row rescales it', Math.abs(faded.edge - before.edge) > 10 && sides(faded), JSON.stringify({ was: before.edge, now: faded.edge, faded }));

    await page.evaluate((sel) => document.querySelector(sel)._setFocus('0:sensor.demo_house_power'), card());
    await page.waitForTimeout(400);
    const focused = await page.evaluate((sel) => {
      const series = document.querySelector(sel)._chart.getOption().series.find((s) => s.id === '0:sensor.demo_house_power');
      return { type: series.lineStyle.color?.type, base: series.itemStyle.color };
    }, card());
    const focusedPixels = await probe('^0:sensor\\.demo_house_power$', middle, RED, BLUE);
    check('line focus keeps the gradient', focused.type === 'linear' && sides(focusedPixels), JSON.stringify({ focused, focusedPixels }));
    check('the series colour itself stays the row colour for the values row and tooltip', focused.base === '#0000ff', JSON.stringify(focused));

    const box = await page.locator(`${card()} .chart-wrap`).boundingBox();
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2);
    await page.mouse.down();
    for (let step = 1; step <= 12; step++) await page.mouse.move(box.x + box.width * (0.8 - step * 0.04), box.y + box.height / 2);
    await page.mouse.up();
    await page.waitForTimeout(1500);
    const dragged = await probe('^0:sensor\\.demo_house_power$', middle, RED, BLUE);
    // How many points pass the probe's calm-stretch filter depends on the fake data at that time of day, so the gradient's own edge is compared with the axis too.
    const gradientEdge = () => page.evaluate((sel) => {
      const g = document.querySelector(sel)._chart.getOption().series.find((s) => s.id === '0:sensor.demo_house_power').lineStyle.color;
      return g?.colorStops ? { y: g.y, y2: g.y2, edge: g.y + g.colorStops[1].offset * (g.y2 - g.y) } : { edge: NaN };
    }, card());
    const drawnRight = (r, g) => r.above.ok === r.above.n && r.below.ok === r.below.n && r.above.n + r.below.n >= 1 && Math.abs(g.edge - r.edge) < 1.5;
    const draggedGradient = await gradientEdge();
    check('the colour edge is right after dragging to another window', drawnRight(dragged, draggedGradient), JSON.stringify({ was: focusedPixels.edge, gradient: draggedGradient, dragged }));

    // A taller card with the same width (a sections view row change) moves the axis with no full draw.
    const setWrap = (flex) => page.evaluate((arg) => { document.querySelector(arg.sel).shadowRoot.querySelector('.chart-wrap').style.flex = arg.flex; }, { sel: card(), flex });
    await setWrap('0 0 460px');
    await page.waitForTimeout(800);
    // A taller chart spreads the same line over more pixels, so a calm stretch is allowed more of them.
    const taller = await probe('^0:sensor\\.demo_house_power$', middle, RED, BLUE, 20);
    const gradient = await gradientEdge();
    check('the colour edge follows the axis when only the chart height changes', Math.abs(taller.edge - dragged.edge) > 10 && drawnRight(taller, gradient), JSON.stringify({ was: dragged.edge, gradient, taller }));
    await setWrap('');

    // A kW row on a W scale: thresholds are in kW, the row's own unit.
    await setCard({ entities: [{ entity: house, color: '#0000ff' }, { entity: 'sensor.demo_solar_power', color: '#0000ff', color_thresholds: [{ value: 1, color: '#ff0000' }] }] });
    await page.waitForTimeout(1500);
    const solar = await probe('^1:sensor\\.demo_solar_power$', 1000, RED, BLUE);
    check('a threshold on a kW row drawn on a W scale is read in kW', sides(solar), JSON.stringify(solar));

    await setCard({ entities: [{ entity: house, color: '#0000ff', color_thresholds: [{ value: middle, color: '#ff0000' }], fill: true, show_extrema: true }], chart_type: 'line' });
    await page.waitForTimeout(1500);
    const marks = await page.evaluate((sel) => document.querySelector(sel)._chart.getOption().series.filter((s) => /:(min|max)(:\d+)?$/.test(String(s.id))).map((s) => s.itemStyle.color), card());
    check('the show_extrema dots keep the row colour', marks.length === 2 && marks.every((c) => c === '#0000ff'), JSON.stringify(marks));
    // color_thresholds_blend: with 100, the line fades from the threshold's colour at its value to the row colour at the foot of the
    // plot, so a point part way down has a mixed colour. The same points at 0 are plain row colour, which shows the probe can tell them apart.
    const mixProbe = (keyRe, threshold) => page.evaluate((arg) => {
      const chart = document.querySelector(arg.sel)._chart;
      const series = chart.getOption().series.find((s) => new RegExp(arg.keyRe).test(String(s.id)));
      const ctx = chart.getDom().querySelector('canvas').getContext('2d');
      const axis = series.yAxisIndex ?? 0;
      const edge = chart.convertToPixel({ yAxisIndex: axis }, arg.threshold);
      // The fade ends at the plot's bottom edge, found the way the card finds it.
      const bottom = (() => {
        for (let y = chart.getHeight(); y > 0; y -= 2) if (chart.containPixel({ gridIndex: 0 }, [chart.getWidth() / 2, y])) return y;
        return chart.getHeight();
      })();
      const at = (point) => (point?.[1] == null ? NaN : chart.convertToPixel({ yAxisIndex: axis }, point[1]));
      const live = chart.getOption().series.find((s) => String(s.id).startsWith(`${series.id}:live`))?.data?.at(-1);
      const livePixel = live ? chart.convertToPixel({ xAxisIndex: 0, yAxisIndex: axis }, live.value ?? live) : null;
      const picked = [];
      series.data.forEach((point, i) => {
        if (point[1] === null) return;
        const x = Math.round(chart.convertToPixel({ xAxisIndex: 0 }, point[0]));
        const y = Math.round(at(point));
        if (!(Math.abs(at(series.data[i - 1]) - y) < 10 && Math.abs(at(series.data[i + 1]) - y) < 10)) return;
        const share = (y - edge) / (bottom - edge);
        if (livePixel && Math.hypot(x - livePixel[0], y - livePixel[1]) < 9) return;
        if (chart.containPixel({ gridIndex: 0 }, [x, y]) && share >= 0.25 && share <= 0.75) picked.push([x, y, share]);
      });
      const matches = (x, y, rgb) => {
        for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
          const d = ctx.getImageData(x + dx, y + dy, 1, 1).data;
          if (Math.hypot(d[0] - rgb[0], d[1] - rgb[1], d[2] - rgb[2]) < 60) return true;
        }
        return false;
      };
      const list = picked.filter((_, i) => i % Math.max(1, Math.floor(picked.length / 12)) === 0);
      // Red at the threshold's pixel, blue at the bottom; the share is how far down the point sits.
      const mixed = list.filter(([x, y, share]) => matches(x, y, [255 * (1 - share), 0, 255 * share]));
      return { n: list.length, mixed: mixed.length, total: picked.length, bottom };
    }, { sel: card(), keyRe, threshold });
    const upper = await page.evaluate((sel) => {
      const values = document.querySelector(sel)._chart.getOption().series.find((s) => s.id === '0:sensor.demo_house_power').data.map((p) => p[1]).filter((v) => v !== null).sort((a, b) => a - b);
      return Math.round(values[Math.floor(values.length * 0.8)]);
    }, card());
    const blendCard = (color_thresholds_blend) => setCard({ entities: [{ entity: house, color: '#0000ff', color_thresholds: [{ value: upper, color: '#ff0000' }], color_thresholds_blend }] });
    await blendCard(100);
    await page.waitForTimeout(1500);
    const faded100 = await mixProbe('^0:sensor\\.demo_house_power$', upper);
    check('color_thresholds_blend 100 draws a mixed colour part way down the band', faded100.n >= 2 && faded100.mixed === faded100.n, JSON.stringify(faded100));
    await blendCard(0);
    await page.waitForTimeout(1500);
    const faded0 = await mixProbe('^0:sensor\\.demo_house_power$', upper);
    check('color_thresholds_blend 0 keeps the hard edge, with no mixed colour at the same places', faded0.n >= 2 && faded0.mixed === 0, JSON.stringify(faded0));
    check('no page errors with color_thresholds', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    const ed = 'chart-explorer-card-editor';
    const { page, context, errors } = await open('?editor=1&only=1&live=0&delay=50', { width: 1400, height: 1400 });
    await page.waitForTimeout(1200);
    const saved = async () => JSON.parse((await page.locator('#saved-config').textContent()) || '{}');
    const group = `${ed} .group[data-group="reference-lines"]`;
    const line = (n) => `${group} .ref-line[data-line="${n}"]`;
    const typed = async (n, field, text) => {
      await page.locator(`${line(n)} [data-field="${field}"]`).fill(text);
      await page.locator(`${line(n)} [data-field="${field}"]`).dispatchEvent('change');
      await page.waitForTimeout(250);
    };
    await page.locator(`${ed} .tabs button`, { hasText: 'Style' }).click();
    check('Reference lines is a group on the Style tab, right after Scales', await page.locator(`${ed} .group[data-group="scales"] + .group[data-group="reference-lines"]`).count() === 1);
    await page.locator(`${group} .group-head`).click();
    check('a card without reference lines saves none', !('reference_lines' in (await saved())));
    await page.locator(`${group} .add-reference`).click();
    await page.waitForTimeout(300);
    check('Add a line saves a line at 0', isDeepStrictEqual((await saved()).reference_lines, [{ value: 0 }]), JSON.stringify((await saved()).reference_lines));
    await typed(0, 'value', '21');
    await typed(0, 'name', 'Target');
    await page.locator(`${line(0)} [data-field="line_style"]`).selectOption('solid');
    await page.waitForTimeout(250);
    check('value, name and line type are saved', isDeepStrictEqual((await saved()).reference_lines, [{ value: 21, name: 'Target', line_style: 'solid' }]), JSON.stringify((await saved()).reference_lines));
    check('the scale choice lists automatic and the chart scales', (await page.locator(`${line(0)} [data-field="y_axis"] option`).count()) >= 2);
    await page.locator(`${group} .add-reference`).click();
    await page.waitForTimeout(300);
    check('a second line is added', (await saved()).reference_lines?.length === 2);
    await page.locator(`${line(0)} .remove-reference`).click();
    await page.waitForTimeout(300);
    check('Remove takes that line out and keeps the other', isDeepStrictEqual((await saved()).reference_lines, [{ value: 0 }]), JSON.stringify((await saved()).reference_lines));
    await typed(0, 'value', '21');
    await page.locator(`${group} .group-reset`).click();
    await page.waitForTimeout(300);
    check('the group reset removes every line', !('reference_lines' in (await saved())));
    await page.locator(`${group} .add-reference`).click();
    await page.waitForTimeout(300);
    const before = await saved();
    await page.locator(`${ed} .tabs button`, { hasText: 'Data' }).click();
    await page.locator(`${ed} .reset-all`).click();
    await page.locator(`${ed} .reset-confirm button:not(.cancel)`).click();
    await page.waitForTimeout(300);
    check('Reset all removes the reference lines', before.reference_lines?.length === 1 && !('reference_lines' in (await saved())), JSON.stringify(await saved()));
    await page.locator(`${ed} .reset-all`).click();
    await page.waitForTimeout(300);
    check('Undo brings them back', isDeepStrictEqual((await saved()).reference_lines, before.reference_lines));
    check('no page errors in the reference line editor', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- E3: colour thresholds in the entity page ----
  {
    const ed = 'chart-explorer-card-editor';
    const { page, context, errors } = await open('?editor=1&only=1&live=0&delay=50', { width: 1400, height: 1400 });
    await page.waitForTimeout(1200);
    const saved = async () => JSON.parse((await page.locator('#saved-config').textContent()) || '{}');
    const steps = async () => {
      const e = (await saved()).entities[0];
      return typeof e === 'string' ? undefined : e.color_thresholds;
    };
    const step = (n, field) => `${ed} .ref-line[data-threshold="${n}"] [data-field="${field}"]`;
    const typed = async (selector, text) => {
      await page.locator(selector).fill(text);
      await page.locator(selector).dispatchEvent('change');
      await page.waitForTimeout(250);
    };
    await page.locator(`${ed} .row .row-text`).first().click();
    await page.locator(`${ed} .group[data-group="e-line"] .group-head`).click();
    await page.waitForTimeout(200);
    check('an entity without thresholds saves none', (await steps()) === undefined);
    check('the Line section has a button to add a colour threshold', (await page.locator(`${ed} .group[data-group="e-line"] .add-threshold`).count()) === 1);
    await page.locator(`${ed} .add-threshold`).click();
    await page.waitForTimeout(300);
    check('Add a colour threshold saves one at 0', isDeepStrictEqual(await steps(), [{ value: 0, color: '#e53935' }]), JSON.stringify(await steps()));
    await typed(step(0, 'value'), '20');
    await typed(step(0, 'color'), '#ff9800');
    check('value and colour are saved', isDeepStrictEqual(await steps(), [{ value: 20, color: '#ff9800' }]), JSON.stringify(await steps()));
    await page.locator(`${ed} .add-threshold`).click();
    await page.waitForTimeout(300);
    await typed(step(1, 'value'), '25');
    check('a second threshold is added', (await steps())?.length === 2 && (await steps())[1].value === 25, JSON.stringify(await steps()));
    await page.locator(`${ed} .ref-line[data-threshold="0"] .remove-threshold`).click();
    await page.waitForTimeout(300);
    check('Remove takes that threshold out and keeps the other', isDeepStrictEqual(await steps(), [{ value: 25, color: '#e53935' }]), JSON.stringify(await steps()));
    await page.locator(`${ed} .field:has(.add-threshold) > .gutter .field-reset`).click();
    await page.waitForTimeout(300);
    check('the reset beside the list removes every threshold', (await steps()) === undefined, JSON.stringify((await saved()).entities[0]));
    await page.locator(`${ed} .add-threshold`).click();
    await page.waitForTimeout(300);
    await page.locator(`${ed} .ref-line[data-threshold="0"] .remove-threshold`).click();
    await page.waitForTimeout(300);
    check('removing the last threshold removes the key', (await steps()) === undefined);
    await page.locator(`${ed} .add-threshold`).click();
    await page.waitForTimeout(300);
    check('the card draws without errors with a threshold', errors.length === 0, errors.join(' | '));
    await page.locator(`${ed} button[aria-label="All entities"]`).click();
    await page.locator(`${ed} .tabs button`, { hasText: 'Data' }).click();
    await page.locator(`${ed} .reset-all`).click();
    await page.locator(`${ed} .reset-confirm button:not(.cancel)`).click();
    await page.waitForTimeout(300);
    check('Reset all removes the thresholds', (await steps()) === undefined, JSON.stringify((await saved()).entities[0]));
    check('no page errors in the threshold editor', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- E4: Linear or Log for each side of Style, Scales ----
  {
    const ed = 'chart-explorer-card-editor';
    const group = `${ed} .group[data-group="scales"]`;
    const { page, context, errors } = await open('?editor=1&only=1&live=0&delay=50', { width: 1400, height: 1400 });
    await page.waitForTimeout(1200);
    const saved = async () => JSON.parse((await page.locator('#saved-config').textContent()) || '{}');
    await page.locator(`${ed} .tabs button`, { hasText: 'Style' }).click();
    await page.locator(`${group} .group-head`).click();
    const types = page.locator(`${group} [data-field="scale_type"]`);
    check('each side with a scale has a Linear or Log choice', (await types.count()) >= 1, String(await types.count()));
    check('a card without a log scale saves no y_axes', !('y_axes' in (await saved())));
    await types.first().selectOption('log');
    await page.waitForTimeout(300);
    const logged = (await saved()).y_axes;
    check('Log writes scale: log to that scale', logged?.length === 1 && logged[0].scale === 'log', JSON.stringify(logged));
    check('the card draws without errors on a log scale', errors.length === 0, errors.join(' | '));
    await page.locator(`${group} .field:has([data-field="scale_type"]) > .gutter .field-reset`).first().click();
    await page.waitForTimeout(300);
    check('the field reset goes back to Linear and drops the key', !('y_axes' in (await saved())), JSON.stringify((await saved()).y_axes));
    await types.first().selectOption('log');
    await page.waitForTimeout(300);
    await types.first().selectOption('linear');
    await page.waitForTimeout(300);
    check('picking Linear drops the key', !('y_axes' in (await saved())), JSON.stringify((await saved()).y_axes));
    await context.close();
  }
  {
    const ed = 'chart-explorer-card-editor';
    const { page, context } = await open(`?editor=1&only=1&live=0&delay=50&set=${encodeURIComponent(JSON.stringify({ stacked: true }))}`, { width: 1400, height: 1400 });
    await page.waitForTimeout(1200);
    await page.locator(`${ed} .tabs button`, { hasText: 'Style' }).click();
    await page.locator(`${ed} .group[data-group="scales"] .group-head`).click();
    check('a stacked card has no scale type choice', (await page.locator(`${ed} [data-field="scale_type"]`).count()) === 0);
    await context.close();
  }

  // ---- Editor Reset all, and Undo ----
  {
    const ed = 'chart-explorer-card-editor';
    const { page, context, errors } = await open(`?editor=1&only=1&live=0&delay=50&set=${encodeURIComponent(JSON.stringify({ height: 320, grid_options: { rows: 4 } }))}`, { width: 1400, height: 1400 });
    await page.waitForTimeout(1200);
    const saved = async () => JSON.parse((await page.locator('#saved-config').textContent()) || '{}');
    const button = page.locator(`${ed} .reset-all`);
    const pick = (from, keys) => Object.fromEntries(Object.entries(from).filter(([key]) => keys.includes(key)));
    const keptOnly = (c) => ({
      ...pick(c, ['type', 'title', 'entities', 'grid_options', 'view_layout', 'layout_options', 'visibility']),
      entities: c.entities.map((e) => {
        if (typeof e === 'string') return e;
        const kept = pick(e, ['entity', 'name', 'attribute', 'statistic', 'unit', 'multiply', 'divide_by', 'add', 'min_divisor', 'time_shift']);
        return Object.keys(kept).length === 1 ? kept.entity : kept;
      }),
    });
    const before = await saved();
    const tabs = page.locator(`${ed} .tabs button`);
    const active = () => page.evaluate((sel) => document.querySelector(sel).shadowRoot.activeElement?.className, ed);
    const counts = [];
    for (const name of ['Chart', 'Time', 'Style', 'Effects']) {
      await tabs.filter({ hasText: name }).click();
      counts.push(await page.locator(`${ed} .reset-all`).count());
    }
    await tabs.filter({ hasText: 'Data' }).click();
    check('Reset all settings is the last element on the Data tab and absent on the others, not in the search row',
      counts.every((n) => n === 0) && (await page.locator(`${ed} .panel + .reset-all`).count()) === 1 && (await page.locator(`${ed} .search-row .reset-all`).count()) === 0, counts.join());
    // F32: the first press asks; Cancel and Escape change nothing and give focus back.
    await button.click();
    check('a first press shows the confirmation, with focus in it', (await page.locator(`${ed} .reset-confirm[role="alertdialog"]`).count()) === 1 && (await active()) === 'cancel' && (await page.locator(`${ed} .reset-confirm button:not(.cancel)`).textContent()).trim() === 'Reset all settings');
    await page.locator(`${ed} .reset-confirm .cancel`).click();
    check('Cancel changes nothing and returns focus to the button', isDeepStrictEqual(await saved(), before) && (await active()) === 'reset-all');
    await button.click();
    await page.keyboard.press('Escape');
    // F36: Home Assistant's dialog must not see these Escapes as its own.
    const escapePrevented = (selector) => page.locator(selector).evaluate((el) => {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true });
      el.dispatchEvent(event);
      return event.defaultPrevented;
    });
    const search = page.locator(`${ed} .search input`);
    await button.click();
    const boxPrevented = await escapePrevented(`${ed} .reset-confirm .cancel`);
    await search.fill('colour');
    const searchPrevented = await escapePrevented(`${ed} .search input`);
    check('Escape in the confirmation and in the search box is cancelled, so no dialog around the editor closes', boxPrevented && searchPrevented, `${boxPrevented} ${searchPrevented}`);
    await search.fill('');
    await button.click();
    await page.keyboard.press('Escape');
    check('Escape cancels the same way', (await page.locator(`${ed} .reset-confirm`).count()) === 0 && isDeepStrictEqual(await saved(), before) && (await active()) === 'reset-all');
    await button.click();
    await page.locator(`${ed} .reset-confirm button:not(.cancel)`).click();
    await page.waitForTimeout(300);
    const after = await saved();
    check('Reset all leaves only the kept keys', before.height === 320 && isDeepStrictEqual(after, keptOnly(before)) && after.grid_options?.rows === 4, JSON.stringify(after));
    check('and turns into Undo, with focus on it', (await button.textContent()).trim() === 'Undo' && (await active()) === 'reset-all');
    await button.click();
    await page.waitForTimeout(300);
    check('Undo gives back the config read just before Reset all', isDeepStrictEqual(await saved(), before), JSON.stringify(await saved()));
    await button.click();
    await page.locator(`${ed} .reset-confirm button:not(.cancel)`).click();
    await page.waitForTimeout(300);
    await tabs.filter({ hasText: 'Style' }).click();
    await page.locator(`${ed} .group[data-group="values"] .group-head`).click();
    await page.waitForTimeout(200);
    await page.locator(`${ed} [data-field="value_position"] label.opt`, { hasText: 'Below' }).click();
    await page.waitForTimeout(300);
    await tabs.filter({ hasText: 'Data' }).click();
    check('a change after Reset all keeps Undo, which gives back the config from before Reset all', (await saved()).value_position === 'below' && (await button.textContent()).trim() === 'Undo');
    await button.click();
    await page.waitForTimeout(300);
    check('Undo after a later change drops that change', isDeepStrictEqual(await saved(), before), JSON.stringify(await saved()));
    // F12: a config from outside ends Undo; the echo of the saved config keeps it.
    await button.click();
    await page.locator(`${ed} .reset-confirm button:not(.cancel)`).click();
    await page.waitForTimeout(300);
    const setIt = (c) => page.evaluate(([sel, cfg]) => document.querySelector(sel).setConfig(cfg), [ed, c]);
    const echo = await saved();
    await setIt(echo);
    await page.waitForTimeout(200);
    const keepsUndo = (await button.textContent()).trim() === 'Undo';
    await setIt({ ...echo, height: 200 });
    await page.waitForTimeout(200);
    check('Undo survives the echo of the saved config and ends on a config from outside', keepsUndo && (await button.textContent()).trim() === 'Reset all settings');
    check('no page errors in Reset all', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- Sticky group headings, the Log note's indent and the debug report ----
  {
    const ed = 'chart-explorer-card-editor';
    // Every group on the Style tab open; the window is short, so the page scrolls as Home Assistant's dialog does.
    const openStyle = async (page) => {
      await page.locator(`${ed} .tabs button`, { hasText: 'Style' }).click();
      await page.waitForTimeout(200);
      // Clicked in the page, not by pointer, so no stuck heading lies over the next one.
      await page.evaluate((sel) => {
        for (const head of document.querySelector(sel).shadowRoot.querySelectorAll('.group-head[aria-expanded="false"]')) head.click();
      }, ed);
      await page.waitForTimeout(400);
    };
    const geo = (page, id) =>
      page.evaluate(([sel, gid]) => {
        const g = document.querySelector(sel).shadowRoot.querySelector(`.group[data-group="${gid}"]`);
        const top = g.querySelector('.group-top');
        const head = g.querySelector('.group-head').getBoundingClientRect();
        const box = top.getBoundingClientRect();
        return {
          group: g.getBoundingClientRect().top,
          bottom: g.getBoundingClientRect().bottom,
          head: box.top,
          headBottom: box.bottom,
          x: head.left + head.width / 2,
          y: head.top + head.height / 2,
          open: g.querySelector('.group-head').getAttribute('aria-expanded') === 'true',
          background: getComputedStyle(top).backgroundColor,
        };
      }, [ed, id]);
    // The tallest open group, so it can scroll well past the top of the window.
    const tallest = (page) =>
      page.evaluate((sel) => {
        const groups = [...document.querySelector(sel).shadowRoot.querySelectorAll('.group.open')];
        groups.sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height);
        return { id: groups[0]?.dataset.group, height: groups[0]?.getBoundingClientRect().height ?? 0 };
      }, ed);
    const scrollBy = async (page, dy) => {
      await page.evaluate((d) => window.scrollTo(0, window.scrollY + d), dy);
      await page.waitForTimeout(250);
    };
    const opaque = (colour) => /^rgb\(/.test(colour) || /^rgba\(.*,\s*1\)$/.test(colour);

    const backgrounds = {};
    for (const theme of ['light', 'dark']) {
      const { page, context, errors } = await open(`?editor=1&only=1&live=0&delay=50${theme === 'dark' ? '&theme=dark' : ''}`, { width: 1400, height: 700 });
      await page.waitForTimeout(1200);
      await openStyle(page);
      const { id, height } = await tallest(page);
      const start = await geo(page, id);
      await scrollBy(page, start.group + 250);
      const stuck = await geo(page, id);
      backgrounds[theme] = stuck.background;
      await page.screenshot({ path: `${OUT}/editor-sticky-${theme}.png` });
      if (theme === 'dark') {
        check('in the dark theme the stuck heading is opaque, in the editor\'s background', opaque(stuck.background) && stuck.background === 'rgb(28, 28, 28)', stuck.background);
        await context.close();
        continue;
      }
      check('a group heading stays at the top of the window while its group scrolls under it',
        height > 500 && stuck.group < -200 && Math.abs(stuck.head) <= 1, `${id} ${Math.round(height)} group ${Math.round(stuck.group)} head ${stuck.head}`);
      check('in the light theme the stuck heading is opaque, in the editor\'s background', opaque(stuck.background) && stuck.background === 'rgb(255, 255, 255)', stuck.background);
      await page.mouse.click(stuck.x, stuck.y);
      await page.waitForTimeout(300);
      const back = await geo(page, id);
      check('clicking a stuck heading brings back the start of its group and leaves it open',
        back.open && back.group >= -1 && back.group < 700 && Math.abs(back.head - back.group) <= 2, `group ${back.group} head ${back.head} open ${back.open}`);
      await page.mouse.click(back.x, back.y);
      await page.waitForTimeout(300);
      check('a second click folds the group', !(await geo(page, id)).open);

      // Tab into a field that sits under the stuck heading: the field ends up below the heading.
      await page.evaluate(([sel, gid]) => document.querySelector(sel).shadowRoot.querySelector(`.group[data-group="${gid}"] .group-head`).click(), [ed, id]);
      await page.waitForTimeout(300);
      const focusables = (form) => [...(form.shadowRoot ?? form).querySelectorAll('input, select, textarea, button')].filter((el) => !el.disabled && el.offsetParent !== null);
      const pick = await page.evaluate(([sel, gid, find]) => {
        const focusable = new Function(`return ${find}`)();
        const fields = [...document.querySelector(sel).shadowRoot.querySelectorAll(`.group[data-group="${gid}"] .group-body .field`)];
        for (let k = 2; k < fields.length; k++) {
          const before = fields[k - 1].querySelector('ha-form');
          const target = fields[k].querySelector('ha-form');
          if (!before || !target || fields[k].querySelector('.field-reset')) continue;
          if (focusable(before).length && focusable(target).length) {
            focusable(before).at(-1).focus({ preventScroll: true });
            return { k, top: target.getBoundingClientRect().top };
          }
        }
        return undefined;
      }, [ed, id, focusables.toString()]);
      if (pick) await scrollBy(page, pick.top - 10);
      const deep = () =>
        page.evaluate(([sel, gid]) => {
          const root = document.querySelector(sel).shadowRoot;
          let el = root.activeElement;
          while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
          const box = el?.getBoundingClientRect();
          const head = root.querySelector(`.group[data-group="${gid}"] .group-top`).getBoundingClientRect();
          return { top: box?.top ?? NaN, bottom: box?.bottom ?? NaN, headBottom: head.bottom, height: innerHeight };
        }, [ed, id]);
      const hidden = pick ? (await geo(page, id)).headBottom > 10 : false;
      await page.keyboard.press('Tab');
      await page.waitForTimeout(400);
      const seen = await deep();
      check('Tab into a field under the stuck heading leaves the field in view below the heading',
        Boolean(pick) && hidden && seen.top >= seen.headBottom - 1 && seen.bottom <= seen.height, JSON.stringify({ pick, hidden, seen }));
      check('no page errors with sticky headings', errors.length === 0, errors.join(' | '));
      await context.close();
    }
    check('the stuck heading changes background with the theme', Boolean(backgrounds.light) && backgrounds.light !== backgrounds.dark, JSON.stringify(backgrounds));
  }
  {
    // The note under Log sits at the fields' indent, after the reset gutter, not at the side heading's.
    const ed = 'chart-explorer-card-editor';
    const { page, context } = await open(`?editor=1&only=1&live=0&delay=50&set=${encodeURIComponent(JSON.stringify({ stacked: true }))}`, { width: 1400, height: 1400 });
    await page.waitForTimeout(1200);
    await page.locator(`${ed} .tabs button`, { hasText: 'Style' }).click();
    await page.locator(`${ed} .group[data-group="scales"] .group-head`).click();
    await page.waitForTimeout(300);
    const edges = await page.evaluate((sel) => {
      const g = document.querySelector(sel).shadowRoot.querySelector('.group[data-group="scales"]');
      const note = g.querySelector('p.note');
      return { note: note?.getBoundingClientRect().left, field: g.querySelector('.field-body')?.getBoundingClientRect().left, heading: g.querySelector('h4')?.getBoundingClientRect().left };
    }, ed);
    check('the Log note lines up with the fields, not with the side heading',
      edges.note !== undefined && Math.abs(edges.note - edges.field) <= 1 && edges.note > edges.heading + 10, JSON.stringify(edges));
    await context.close();
  }
  {
    // Made-up names, a state name and an attribute on the dev page's demo entities; none may reach the report.
    const ed = 'chart-explorer-card-editor';
    const settings = {
      title: 'Narwhal card',
      entities: [
        { entity: 'sensor.demo_flow_temperature', name: 'Zebra flow' },
        { entity: 'sensor.demo_pv_forecast', name: 'Okapi forecast', attribute: { name: 'detailedForecast', values: [{ key: 'pv_estimate', name: 'Quagga estimate' }] } },
        { entity: 'sensor.demo_heat_pump_status', name: 'Tapir status', state_colors: { quokka_mode: '#ff0000' } },
      ],
    };
    const { page, context, errors } = await open(`?editor=1&only=1&live=0&delay=50&set=${encodeURIComponent(JSON.stringify(settings))}`, { width: 1400, height: 1400 });
    await page.waitForFunction((sel) => document.querySelector(sel)?._data && !document.querySelector(sel)._loading, card());
    await page.waitForTimeout(500);
    const config = JSON.parse((await page.locator('#saved-config').textContent()) || '{}');
    const secret = [config.title];
    for (const e of config.entities) {
      if (typeof e === 'string') secret.push(e);
      else {
        secret.push(e.entity, e.name, ...Object.keys(e.state_colors ?? {}));
        if (e.attribute) secret.push(e.attribute.name, ...(e.attribute.values ?? []).flatMap((v) => [v.key, v.name]));
      }
    }
    const words = [...new Set([...secret.filter(Boolean), 'demo_'])];
    await page.locator(`${ed} .tabs button`, { hasText: 'Data' }).click();
    await page.waitForTimeout(200);
    check('the Data tab has a Copy debug report button beside the version line',
      (await page.locator(`${ed} .version-row .version`).count()) === 1 && (await page.locator(`${ed} .version-row .debug-report`).count()) === 1);
    await page.locator(`${ed} .debug-report`).click();
    await page.waitForTimeout(300);
    const report = await page.locator(`${ed} .debug-text`).inputValue();
    check('the debug report is shown first, with the versions, time zones and the loads',
      /Card version: \d/.test(report) && /Device time zone: /.test(report) && /load: data_source/.test(report) && /sensor\.e\d+/.test(report), report.slice(0, 200));
    const leaked = words.filter((w) => report.includes(w));
    check('the debug report holds none of the entity IDs, names, attribute names or state names in the config', leaked.length === 0, `${leaked.length} of ${words.length} found`);
    await page.evaluate(() => {
      window.__copied = null;
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { window.__copied = text; } } });
    });
    await page.locator(`${ed} .debug-copy`).click();
    await page.waitForTimeout(300);
    const copied = await page.evaluate(() => window.__copied);
    const status = (await page.locator(`${ed} .debug-status`).textContent()).trim();
    check('Copy puts exactly the shown report on the clipboard and says so', copied === report && status === 'Debug report copied.', status);
    check('no page errors with the debug report', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- F33: Always include zero turns off the axis rescale ----
  {
    const ed = 'chart-explorer-card-editor';
    const { page, context } = await open('?editor=1&only=1&live=0&delay=50', { width: 1400, height: 1400 });
    await page.waitForTimeout(1200);
    const state = async () => page.locator(`${ed} [data-key="fade_rescale"]`).evaluate((el) => ({ off: !!el.disabled, help: el.shadowRoot?.textContent ?? '' }));
    await page.locator(`${ed} .tabs button`, { hasText: 'Style' }).click();
    for (const id of ['chart', 'axes']) await page.locator(`${ed} .group[data-group="${id}"] .group-head`).click();
    await page.waitForTimeout(200);
    const free = await page.locator(`${ed} [data-key="fade_rescale"]`).first().evaluate((el) => el.disabled);
    await page.locator(`${ed} [data-key="y_axis_zero"]`).first().evaluate((el) => el.dispatchEvent(new CustomEvent('value-changed', { detail: { value: { y_axis_zero: true } }, bubbles: true, composed: true })));
    await page.waitForTimeout(300);
    const on = await state();
    check('Always include zero disables Rescale the axis and says why', !free && on.off && on.help.includes('Off while Always include zero is on'), `${free} ${on.off}`);
    await context.close();
  }

  // ---- F20: the Help text button ----
  {
    const ed = 'chart-explorer-card-editor';
    const q = '?editor=1&only=1&live=0&delay=50&help=default';
    const { page, context, errors } = await open(q, { width: 360, height: 1200 });
    await page.waitForTimeout(1200);
    let fired = 0;
    await page.exposeFunction('__cfg', () => fired++);
    await page.evaluate((sel) => document.querySelector(sel).addEventListener('config-changed', () => window.__cfg()), ed);
    const btn = page.locator(`${ed} .help-toggle:not(.pick)`);
    const helpers = () => page.locator(`${ed} [data-helper]`).evaluateAll((els) => els.map((e) => e.textContent.trim()));
    const helpOf = async (field) => (await page.locator(`${ed} [data-helper="${field}"]`).allInnerTexts()).join(' ');
    check('Help text starts with no helper under the settings',
      (await btn.getAttribute('aria-pressed')) === 'mixed' && (await helpers()).every((h) => h.startsWith('Default:')));
    await page.locator(`${ed} [data-field="chart_type"]`).first().hover();
    await page.waitForTimeout(600);
    check('pointing at a setting shows its help under it, and no other', /each entity can be drawn its own way/.test(await helpOf('chart_type')) && (await helpers()).filter((h) => !h.startsWith('Default:')).length === 1, (await helpOf('chart_type')).slice(0, 80));
    await page.locator(`${ed} [data-field="title"]`).first().focus();
    await page.keyboard.press('Shift');
    await page.waitForTimeout(300);
    check('the help follows the keyboard focus', (await helpers()).every((h) => h.startsWith('Default:')), (await helpers()).join(' | ').slice(0, 80));
    await btn.click();
    await page.waitForTimeout(300);
    check('a press puts the help under every setting',
      (await btn.getAttribute('aria-pressed')) === 'true' && (await helpers()).some((h) => /each entity can be drawn its own way/.test(h)));
    await btn.click();
    await page.waitForTimeout(300);
    check('a second press hides every helper but the Default: leads', (await btn.getAttribute('aria-pressed')) === 'false' && (await helpers()).every((h) => h.startsWith('Default:')));
    await page.locator(`${ed} .tabs button`, { hasText: 'Data' }).click();
    await page.waitForTimeout(200);
    check('and the Data note', (await page.locator(`${ed} .panel .note`).count()) === 0);
    check('the search row does not overflow at 360 px', await page.locator(`${ed} .search-row`).evaluate((el) => el.scrollWidth <= el.clientWidth));
    await page.reload();
    await page.waitForTimeout(1200);
    check('after a reload the text stays hidden', (await btn.getAttribute('aria-pressed')) === 'false');
    await btn.click();
    await page.waitForTimeout(300);
    check('a third press brings back the help for the setting in use', (await btn.getAttribute('aria-pressed')) === 'mixed');
    await page.locator(`${ed} .tabs button`, { hasText: 'Style' }).click();
    await page.locator(`${ed} .group[data-group="space"] .group-head`).click();
    await page.waitForTimeout(200);
    // From one setting to the next inside one form: the browser reports no pointerover or focusin outside the form for these.
    const inputs = page.locator(`${ed} input[data-field]:visible`);
    const plain = async () => (await helpers()).map((h) => h.replace(/^Default: [^.]*\. ?/, '')).filter(Boolean);
    await inputs.nth(0).hover();
    await page.waitForTimeout(600);
    const first = await plain();
    await inputs.nth(2).hover();
    await page.waitForTimeout(600);
    const second = await plain();
    check('the help moves with the pointer from one setting to the next', first.length === 1 && second.length === 1 && first[0] !== second[0], `${first.join(' | ').slice(0, 50)} -> ${second.join(' | ').slice(0, 50)}`);
    await inputs.nth(0).focus();
    await page.keyboard.press('Tab');
    await page.waitForTimeout(300);
    const tabbed = await plain();
    check('and with the Tab key', tabbed.length === 1 && tabbed[0] !== second[0] && tabbed[0] !== first[0], tabbed.join(' | ').slice(0, 60));
    await page.screenshot({ path: `${OUT}/editor-help-strip.png` });
    check('Help text fires no config-changed', fired === 0, String(fired));
    check('no page errors with Help text', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- Ready-made looks: offered while the card is at its defaults ----
  {
    const ed = 'chart-explorer-card-editor';
    const { page, context, errors } = await open('?editor=1&only=1&live=0&delay=50');
    await page.waitForTimeout(1200);
    const saved = () => page.evaluate(() => JSON.parse(document.querySelector('#saved-config').textContent));
    const bare = { type: 'custom:chart-explorer-card', entities: ['sensor.demo_flow_temperature', 'sensor.demo_return_temperature'] };
    const start = await page.locator(`${ed} .looks`).count();
    await page.evaluate(([sel, config]) => document.querySelector(sel).setConfig(config), [ed, bare]);
    await page.waitForTimeout(400);
    const looks = page.locator(`${ed} .looks`);
    const list = looks.locator('select');
    const choose = async (label) => {
      await list.selectOption({ label });
      await page.waitForTimeout(500);
    };
    check('looks: offered for a card with nothing set, not for one with settings', (await looks.count()) === 1 && (await list.inputValue()) === 'none', `${start} before`);
    await choose('Energy per day');
    const after = await saved();
    check('looks: Energy per day writes bars for this week and keeps the entities', after.chart_type === 'bar' && after.default_range === 'this_week' && isDeepStrictEqual(after.entities, bare.entities), JSON.stringify(after));
    const note = (await looks.locator('[data-helper="look"]').textContent().catch(() => '')) ?? '';
    check('looks: the list stays on the chosen chart and explains it', (await list.inputValue()) === 'bars' && note.startsWith('One bar per day'), note);
    await page.screenshot({ path: `${OUT}/editor-looks.png` });
    await choose('Ratio per day (COP)');
    const ratio = await saved();
    check('looks: the ratio divides the first entity by the second', ratio.period === 'day' && isDeepStrictEqual(ratio.entities, [{ entity: bare.entities[0], divide_by: bare.entities[1] }]), JSON.stringify(ratio));
    await choose('Today against yesterday');
    const compared = await saved();
    check('looks: another chart leaves nothing of the one before', isDeepStrictEqual(compared, { ...bare, default_range: 'today', compare: true }), JSON.stringify(compared));
    await choose('Plain chart');
    check('looks: Plain chart puts the bare card back', isDeepStrictEqual(await saved(), bare) && (await list.inputValue()) === 'none', JSON.stringify(await saved()));
    // A dialog opened again on a card that holds a ready-made chart shows which one.
    await page.evaluate(([sel, config]) => document.querySelector(sel).setConfig(config), [ed, { ...bare, default_range: 'today', compare: true }]);
    await page.waitForTimeout(400);
    check('looks: a card that holds a ready-made chart shows it in the list', (await list.inputValue()) === 'compare');
    await page.evaluate(([sel, config]) => document.querySelector(sel).setConfig(config), [ed, { ...bare, default_range: 'today', compare: true, tooltip: true }]);
    await page.waitForTimeout(400);
    check('looks: the list gives way once another setting is changed', (await looks.count()) === 0);
    await page.evaluate(([sel, config]) => document.querySelector(sel).setConfig(config), [ed, bare]);
    await page.waitForTimeout(400);
    await choose('Energy per day');
    await page.locator(`${ed} .tabs button`, { hasText: 'Data' }).click();
    await page.waitForTimeout(200);
    await page.locator(`${ed} .reset-all`, { hasText: 'Undo' }).click();
    await page.waitForTimeout(500);
    check('looks: Undo puts the bare card back, with the list', isDeepStrictEqual(await saved(), bare) && (await list.inputValue()) === 'none', JSON.stringify(await saved()));

    // Chosen before its sensor is in the list: the forecast still reaches the sensor added afterwards.
    const setCard = async (config) => {
      await page.evaluate(([sel, c]) => document.querySelector(sel).setConfig(c), [ed, config]);
      await page.waitForTimeout(400);
    };
    await setCard({ type: 'custom:chart-explorer-card', entities: ['sensor.demo_solar_power'] });
    await list.selectOption('forecast');
    await page.waitForTimeout(400);
    // Home Assistant's dialog hands each saved config back to the editor; the dev page does not, so do it here.
    await setCard(JSON.parse(JSON.stringify(await saved())));
    await page.evaluate((sel) => document.querySelector(sel)._onAdd(new CustomEvent('value-changed', { detail: { value: { entity: 'sensor.demo_pv_forecast' } } })), ed);
    await page.waitForTimeout(1500);
    const forecast = await saved();
    check('looks: the forecast draws a sensor added afterwards from its list', forecast.default_range === 'today+72h' && (await list.inputValue()) === 'forecast'
      && isDeepStrictEqual(forecast.entities, ['sensor.demo_solar_power', { entity: 'sensor.demo_pv_forecast', attribute: { name: 'results', values: [{ key: 'value', line_style: 'dashed' }] } }])
      && (await page.locator(`${ed} .reset-all`, { hasText: 'Undo' }).count()) === 1, JSON.stringify(forecast));
    const drawn = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const ahead = el._chart.getOption().series.filter((s) => Array.isArray(s.data) && s.data.some((p) => Array.isArray(p) && p[0] > Date.now() && Number.isFinite(p[1]))).length;
      return { ahead, message: el.shadowRoot.querySelector('.message')?.textContent ?? '' };
    }, card());
    check('looks: the forecast chart has points after now and no error', drawn.ahead >= 1 && drawn.message === '', JSON.stringify(drawn));
    await page.screenshot({ path: `${OUT}/editor-looks-forecast.png` });
    await setCard({ type: 'custom:chart-explorer-card', entities: ['sensor.demo_flow_temperature', 'binary_sensor.demo_heating'] });
    const offered = await list.locator('option[value="status"]').textContent();
    await list.selectOption('status');
    await page.waitForTimeout(1200);
    const shaded = await saved();
    const shadeMessage = await page.evaluate((sel) => document.querySelector(sel).shadowRoot.querySelector('.message')?.textContent ?? '', card());
    check('looks: on/off beside numbers is suggested and drawn as a band', offered.includes('suggested') && isDeepStrictEqual(shaded.entities, ['sensor.demo_flow_temperature', { entity: 'binary_sensor.demo_heating', type: 'band' }]) && shadeMessage === '', JSON.stringify({ offered, shaded, shadeMessage }));
    await setCard(bare);
    await list.selectOption('compare');
    await page.waitForTimeout(1200);

    // ---- The pick button: a click in the preview opens the group that styles that part ----
    const pick = page.locator(`${ed} .pick`);
    const heads = () => page.evaluate((sel) => document.querySelector(sel).shadowRoot.activeElement?.id ?? '', ed);
    await pick.click();
    check('pick: the preview card is marked', (await page.locator(`${card()}[picking]`).count()) === 1 && (await pick.getAttribute('aria-pressed')) === 'true');
    await page.locator(`${card()} .toolbar-wrap`).click();
    await page.waitForTimeout(400);
    const tab = await page.locator(`${ed} .tabs [aria-selected="true"]`).textContent();
    check('pick: a click on the toolbar opens the Time tab and ends the pick', tab.includes('Time') && (await page.locator(`${card()}[picking]`).count()) === 0 && (await pick.getAttribute('aria-pressed')) === 'false', tab.trim());
    await pick.click();
    const box = await page.locator(`${card()} .chart`).boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 3);
    await page.waitForTimeout(400);
    check('pick: a click in the plot opens Style, Chart', (await heads()) === 'head-chart', await heads());
    await pick.click();
    // Focus on the group's title scrolled the page: bring the card back and measure again.
    await page.locator(`${card()} .chart`).scrollIntoViewIfNeeded();
    const moved = await page.locator(`${card()} .chart`).boundingBox();
    // Just inside the canvas, on the side that holds the scale's labels.
    const side = await page.evaluate((sel) => {
      const chart = document.querySelector(sel)._chart;
      return [3, chart.getWidth() - 3].find((x) => !chart.containPixel({ gridIndex: 0 }, [x, chart.getHeight() / 3])) ?? 1;
    }, card());
    await page.mouse.click(moved.x + side, moved.y + moved.height / 3);
    await page.waitForTimeout(400);
    check('pick: a click on a scale opens Style, Scales', (await heads()) === 'head-scales', await heads());
    await pick.click();
    await page.keyboard.press('Escape');
    check('pick: Escape cancels', (await page.locator(`${card()}[picking]`).count()) === 0);
    const before = JSON.stringify(await saved());
    await page.mouse.click(moved.x + moved.width / 2, moved.y + moved.height / 3);
    check('pick: picking saved nothing', JSON.stringify(await saved()) === before);
    // A button or a value with settings of its own opens those.
    const picked = async (sel) => {
      await page.locator(`${ed} .pick`).scrollIntoViewIfNeeded();
      await pick.click();
      await page.locator(`${card()} ${sel}`).first().click();
      await page.waitForTimeout(400);
      return page.evaluate((s) => {
        const el = document.querySelector(s);
        return { tab: el._tab, editing: el._editing, open: [...el._open], focus: el.shadowRoot.activeElement?.id ?? '' };
      }, ed);
    };
    const onValue = await picked('.values .item:nth-child(2)');
    check('pick: a value opens its own entity', onValue.tab === 'chart' && onValue.editing === 1, JSON.stringify(onValue));
    const onDate = await picked('.toolbar .label');
    check('pick: the dates open the Time tab, where the starting window is', onDate.tab === 'time' && onDate.editing === undefined, JSON.stringify(onDate));
    const onPresets = await picked('.toolbar .with-icon');
    check('pick: the Presets button opens Quick ranges and Menu entries, not its menu',
      onPresets.focus === 'head-toolbar-buttons' && onPresets.open.includes('menu-entries') && (await page.locator(`${card()} .menu`).count()) === 0, JSON.stringify(onPresets));
    const onDownload = await picked('.toolbar [data-pick="csv"]');
    check('pick: the download button opens CSV export', onDownload.focus === 'head-csv', JSON.stringify(onDownload));
    // The copies compare draws do not shift which entity a value belongs to.
    const withCopies = await picked('.values .item:nth-child(2)');
    check('pick: with compare on, the second value still opens the second entity', (await saved()).compare === true && withCopies.editing === 1, JSON.stringify(withCopies));
    check('no page errors with looks and pick', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // The list of ready-made charts at phone width in two long-worded languages, for the eye.
  for (const lang of ['de', 'pl']) {
    const ed = 'chart-explorer-card-editor';
    const { page, context } = await open(`?editor=1&only=1&live=0&delay=50&width=390&lang=${lang}`);
    await page.waitForTimeout(1200);
    await page.evaluate((sel) => document.querySelector(sel).setConfig({ type: 'custom:chart-explorer-card', entities: ['sensor.demo_flow_temperature', 'sensor.demo_return_temperature'] }), ed);
    await page.waitForTimeout(400);
    await page.locator(`${ed} .looks select`).selectOption('ratio');
    await page.waitForTimeout(600);
    const wide = await page.evaluate((sel) => { const el = document.querySelector(sel).shadowRoot.querySelector('.looks'); return el.scrollWidth > el.clientWidth + 1; }, ed);
    check(`looks: the list fits a phone in ${lang}`, !wide);
    await page.screenshot({ path: `${OUT}/editor-looks-${lang}.png` });
    await context.close();
  }

  // ---- Editor range order: Change order rows, by mouse, keyboard and touch ----
  for (const phone of [false, true]) {
    const ed = 'chart-explorer-card-editor';
    const { page, context, errors } = await open('?editor=1&only=1&live=0&delay=50', phone ? { width: 390, height: 900 } : { width: 1400, height: 1400 }, phone ? { hasTouch: true, isMobile: true } : {});
    await page.waitForTimeout(1200);
    const saved = async () => JSON.parse((await page.locator('#saved-config').textContent()) || '{}');
    const list = `${ed} .range-list[data-list="quick_ranges"]`;
    const handle = (i) => page.locator(`${list} .order-row .handle`).nth(i);
    await page.locator(`${ed} .tabs button`, { hasText: 'Time' }).click();
    await page.locator(`${ed} .group[data-group="toolbar-buttons"] .group-head`).click();
    await page.waitForTimeout(200);
    await page.locator(`${list} .order-toggle`).click();
    await page.waitForTimeout(200);
    check(`Change order opens the quick ranges as rows${phone ? ' on a phone' : ''}`, (await page.locator(`${list} .order-row`).count()) === 7);
    const nameFits = await page.locator(`${list} .order-row .row-name`).first().evaluate((el) => el.scrollWidth <= el.clientWidth && el.clientWidth > 60);
    check(`an order row shows its whole label${phone ? ' on a phone' : ''}`, nameFits);
    await handle(0).scrollIntoViewIfNeeded();
    const hb = await handle(0).boundingBox();
    const rowHeight = (await page.locator(`${list} .order-row`).first().boundingBox()).height;
    const x = hb.x + hb.width / 2;
    const y = hb.y + hb.height / 2;
    if (phone) {
      const cdp = await context.newCDPSession(page);
      const touch = (type, dy) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: y + dy, id: 1 }] });
      await touch('touchStart', 0);
      for (const step of [0.4, 0.8, 1.2, 1.6, 2.0, 2.2]) await touch('touchMove', rowHeight * step);
      await touch('touchEnd', 0);
    } else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + rowHeight * 1.2, { steps: 6 });
      await page.mouse.move(x, y + rowHeight * 2.2, { steps: 6 });
      await page.mouse.up();
    }
    await page.waitForTimeout(300);
    const dragged = (await saved()).quick_ranges;
    check(`dragging a quick range by ${phone ? 'touch' : 'mouse'} changes the order in the YAML`, isDeepStrictEqual(dragged, ['6h', '12h', '1h', '24h', '7d', '30d', '1y']), JSON.stringify(dragged));
    if (!phone) {
      await handle(2).focus();
      await page.keyboard.press('ArrowUp');
      await page.waitForTimeout(300);
      const keyed = (await saved()).quick_ranges;
      const focused = await page.evaluate((sel) => {
        const root = document.querySelector(sel).shadowRoot;
        return [...root.querySelectorAll('.range-list[data-list="quick_ranges"] .order-row .handle')].indexOf(root.activeElement);
      }, ed);
      check('arrow keys on a quick range handle move it, and focus follows', isDeepStrictEqual(keyed, ['6h', '1h', '12h', '24h', '7d', '30d', '1y']) && focused === 1, `${JSON.stringify(keyed)} ${focused}`);
      const live = (await page.locator(`${list} .live`).textContent()).trim();
      check('each move is read out', live === 'Past hour, 2 of 7', live);
    }
    await page.locator(`${list} .order-toggle`).click();
    await page.waitForTimeout(200);
    check(`Done closes the rows${phone ? ' on a phone' : ''}`, (await page.locator(`${list} .order-row`).count()) === 0);
    check(`no page errors in the range order${phone ? ' on a phone' : ''}`, errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- Pinch to zoom (touch) ----
  {
    const { page, context } = await open('?only=1&live=0&delay=50', { width: 820, height: 700 }, { hasTouch: true });
    await page.waitForTimeout(1200);
    const box = await page.locator(`${card()} .chart-wrap`).boundingBox();
    const length = () => page.evaluate((sel) => {
      const el = document.querySelector(sel);
      return el._window.end - el._window.start;
    }, card());
    const before = await length();
    const cdp = await context.newCDPSession(page);
    const y = box.y + box.height * 0.5;
    const cx = box.x + box.width * 0.5;
    const touch = (type, d) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [
          { x: cx - d, y, id: 1 },
          { x: cx + d, y, id: 2 },
        ],
      });
    await touch('touchStart', 40);
    for (const d of [60, 90, 120, 160]) await touch('touchMove', d);
    await touch('touchEnd', 0);
    await page.waitForTimeout(900);
    const after = await length();
    check('pinching apart zooms in', after < before * 0.5, `${Math.round(before / 60000)} to ${Math.round(after / 60000)} min`);
    await context.close();
  }

  // ---- Values without names ----
  {
    const { page, context, errors } = await open('?editor=1&only=5&live=0&delay=50', { width: 1400, height: 1000 });
    await page.waitForTimeout(1200);
    const ed = 'chart-explorer-card-editor';
    await page.locator(`${ed} .tabs button`, { hasText: 'Style' }).click();
    await page.locator(`${ed} .group[data-group="values"] .group-head`).click();
    await page.waitForTimeout(200);
    await page.locator(`${ed} [data-field="show_names"]`).first().click();
    await page.waitForTimeout(400);
    const names = await page.locator(`${card()} .item .name`).count();
    const values = await page.locator(`${card()} .item .value`).count();
    check('names can be hidden, keeping the values', names === 0 && values === 2, `${names} names, ${values} values`);
    const title = await page.locator(`${card()} .item .value`).first().getAttribute('title');
    check('a value without its name says whose it is on hover', /^Status: /.test(title ?? ''), title ?? '');
    check('hidden names page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- Chart types and entities with states ----
  const download = async (page, n, kind) => {
    await page.locator(`${card(n)} .icon-button[aria-label="Download"]`).click();
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.locator(`${card(n)} .menu button`, { hasText: kind }).click(),
    ]);
    return kind === 'CSV' ? readFileSync(await file.path(), 'utf8').split('\r\n').filter(Boolean) : file;
  };
  const seriesTypes = (page, n = 1) =>
    page.evaluate((sel) => document.querySelector(sel)._chart.getOption().series.map((s) => `${s.type}:${s.id}`), card(n));
  {
    const { page, context, errors } = await open('?only=4&live=0&delay=50');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/states-with-lines.png` });
    const types = await seriesTypes(page);
    check('a status sensor draws as a timeline strip under the lines', types.includes('custom:2:sensor.demo_heat_pump_status'), types.join(' '));
    check('an entity set to band shades behind the lines', types.includes('custom:1:binary_sensor.demo_heating'));
    const grids = await page.evaluate((sel) => document.querySelector(sel)._chart.getOption().grid.length, card());
    check('the strips get their own area under the plot', grids === 2, String(grids));
    const aligned = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const option = el._chart.getOption();
      const x0 = el._chart.convertToPixel({ xAxisIndex: 0 }, option.xAxis[0].min);
      const x1 = el._chart.convertToPixel({ xAxisIndex: 1 }, option.xAxis[1].min);
      return Math.abs(x0 - x1) < 1;
    }, card());
    check('the strips line up with the plot above', aligned);
    const status = await page.locator(`${card()} .item .value`).nth(2).innerText();
    check('the values row shows the state as text', /^[A-Z][a-z]/.test(status), status);
    const box = await page.locator(`${card()} .chart`).boundingBox();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.84);
    await page.waitForTimeout(300);
    const cursor = await page.evaluate((sel) => document.querySelector(sel)._cursor, card());
    check('hovering a strip moves the cursor', typeof cursor === 'number');
    await page.mouse.move(box.x + box.width * 0.5, box.y - 80);
    const lines = await download(page, 1, 'CSV');
    check('CSV writes the states as text', lines[0].endsWith(',Heating,Status,time_utc') && lines.slice(1).some((line) => /,[a-z_]+,[^,]+Z$/.test(line)), `${lines[0]} | ${lines[2]}`);
    // A status with no unit that is unknown right now: its history decides that it is a strip.
    await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const id = 'sensor.demo_heat_pump_status';
      const hass = el._hass;
      el.hass = { ...hass, states: { ...hass.states, [id]: { ...hass.states[id], state: 'unknown' } } };
      el.setConfig({ type: 'custom:chart-explorer-card', entities: ['sensor.demo_flow_temperature', id] });
    }, card());
    await page.waitForTimeout(1500);
    const unknownTypes = await seriesTypes(page);
    check('a status that is unknown right now still draws as a strip', unknownTypes.includes('custom:1:sensor.demo_heat_pump_status'), unknownTypes.join(' '));
    check('timeline page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    const { page, context, errors } = await open('?only=5&live=0&delay=50');
    await page.waitForTimeout(1500);
    const height = (await page.locator(`${card()} .chart`).boundingBox()).height;
    check('a card of states only is as tall as its strips', height < 130, `${Math.round(height)} px`);
    check('states-only page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    const { page, context, errors } = await open('?only=6&live=0&delay=50');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/bars.png` });
    const types = await seriesTypes(page);
    check('a bar chart draws a bar series per entity', types.filter((t) => t.startsWith('custom:')).length === 2, types.join(' '));
    const ws = await page.evaluate(() => window.__wsLog.filter((m) => m.type === 'recorder/statistics_during_period').map((m) => `${m.period}:${m.types}`));
    check('bars ask for daily changes', ws.some((m) => m.startsWith('day:') && m.includes('change')), ws.join(' | '));
    const value = await page.locator(`${card()} .item .value`).first().innerText();
    check('a meter in a bar chart shows the total of its bars', /kWh/.test(value), value);
    const lines = await download(page, 1, 'CSV');
    // One row for each day of this week so far, up to and including today.
    const days = await page.evaluate((sel) => {
      const start = new Date(document.querySelector(sel)._window.start);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return Math.round((today.getTime() - start.getTime()) / 86_400_000) + 1;
    }, card());
    check('bar CSV has one row per day so far this week', lines.length - 1 === days && lines[1].includes(' 00:00:00'), `${lines.length - 1} rows for ${days} days, ${lines[1]}`);
    check('bar page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    // A US English profile: 12-hour times without a leading zero, weekday before the day on the axis.
    const { page, context, errors } = await open('?only=1&live=0&delay=50&lang=en-US&width=900');
    await page.waitForTimeout(1500);
    const text = await label(page);
    check('US English: the toolbar writes 12-hour times without a leading zero', /\b([1-9]|1[0-2]):[0-5]\d\s(AM|PM)\b/.test(text) && !/\b0\d:\d\d\s(AM|PM)/.test(text), text);
    const ticks = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const option = el._chart.getOption();
      const formatter = option.xAxis[0].axisLabel.formatter;
      const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
      return formatter(midnight.getTime());
    }, card());
    check('US English: day labels on the axis put the weekday first', /^[A-Z][a-z]{2} \d{1,2}$/.test(ticks), ticks);
    check('US English page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    // A forecast read from an attribute: values drawn into the future, a shaded range, no history request.
    const { page, context, errors } = await open('?only=11&live=0&delay=50');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/solar-forecast.png` });
    const info = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const series = el._chart.getOption().series;
      const forecast = series.find((s) => s.name === 'Forecast');
      const last = forecast.data[forecast.data.length - 1];
      return {
        range: series.some((s) => s.type === 'custom' && String(s.id).endsWith(':range')),
        points: forecast.data.length,
        future: last[0] > Date.now(),
        historyFor: window.__wsLog
          .filter((m) => m.type === 'history/history_during_period' || m.type === 'recorder/statistics_during_period')
          .flatMap((m) => m.entity_ids ?? m.statistic_ids ?? []),
      };
    }, card());
    check('a value from an attribute list draws as a line', info.points >= 40, String(info.points));
    check('the list runs past the present', info.future);
    check('a value filled up to another draws a shaded range', info.range);
    check('the forecast needs no history request', !info.historyFor.includes('sensor.demo_pv_forecast'), info.historyFor.join(' '));
    const items = (await page.locator(`${card()} .item .value`).allInnerTexts()).map((v) => v.trim());
    check('a value hidden from the values row stays off it', items.length === 2, items.join(' | '));
    check('the list suggests kW from the sensor\'s kWh', /kW$/.test(items[1]) && !/kWh/.test(items[1]), items[1]);
    await page.locator(`${card()} .with-icon`).click();
    await page.locator(`${card()} .menu .menu-list button`, { hasText: 'Tomorrow' }).click();
    await page.waitForTimeout(800);
    const box = await page.locator(`${card()} .chart`).boundingBox();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6);
    await page.waitForTimeout(300);
    const values = (await page.locator(`${card()} .item .value`).allInnerTexts()).map((v) => v.trim());
    check('hovering tomorrow shows the forecast, and no measurement', values[0].startsWith('-') && Number.parseFloat(values[1]) > 0, values.join(' | '));
    await page.mouse.move(box.x + box.width * 0.5, box.y - 120);
    const lines = await download(page, 1, 'CSV');
    check('CSV has a column for each value drawn', /Forecast \(kW\),Forecast 90% \(kW\)/.test(lines[0]), lines[0]);
    // The older form from 0.8.0 still draws its value and range.
    await page.evaluate((sel) => {
      document.querySelector(sel).setConfig({
        type: 'custom:chart-explorer-card',
        default_range: 'today',
        entities: [{ entity: 'sensor.demo_pv_forecast', name: 'Forecast', unit: 'kW', attribute: { name: 'detailedForecast', value: 'pv_estimate', low: 'pv_estimate10', high: 'pv_estimate90' } }],
      });
    }, card());
    await page.waitForTimeout(800);
    const legacy = await page.evaluate((sel) => {
      const series = document.querySelector(sel)._chart.getOption().series;
      return { lines: series.filter((s) => s.type === 'line' && String(s.id).includes('pv_forecast')).length, range: series.some((s) => String(s.id).endsWith(':range')) };
    }, card());
    check('the older value, low and high form still draws its value and range', legacy.lines >= 1 && legacy.range, JSON.stringify(legacy));
    // W and kW on one scale: the W sensor is drawn in kW, and its value keeps W.
    await page.evaluate((sel) => {
      document.querySelector(sel).setConfig({
        type: 'custom:chart-explorer-card',
        default_range: '24h',
        entities: [{ entity: 'sensor.demo_solar_power', name: 'Solar' }, { entity: 'sensor.demo_house_power', name: 'House' }],
      });
    }, card());
    await page.waitForTimeout(1500);
    const scale = await page.evaluate((sel) => {
      const option = document.querySelector(sel)._chart.getOption();
      const house = option.series.find((s) => s.name === 'House');
      const max = Math.max(...house.data.map((p) => p[1] ?? 0));
      return { scales: option.yAxis.filter((a) => a.show !== false).length, houseAxis: house.yAxisIndex, max };
    }, card());
    const houseValue = (await page.locator(`${card()} .item .value`).nth(1).innerText()).trim();
    check('W and kW share one scale', scale.scales === 1 && scale.houseAxis === 0, JSON.stringify(scale));
    check('the W sensor is drawn in kW', scale.max > 0 && scale.max < 5, String(scale.max));
    check('the W sensor\'s value keeps its own unit', /W$/.test(houseValue) && !/kW$/.test(houseValue), houseValue);
    // The tooltip lists only the lines drawn at the cursor; a list has no value after its last period.
    const forecastConfig = (tooltip) => ({
      type: 'custom:chart-explorer-card',
      default_range: 'today+72h',
      tooltip,
      entities: [
        { entity: 'sensor.demo_solar_power', name: 'Solar power', color: '#f5a623' },
        {
          entity: 'sensor.demo_pv_forecast',
          color: '#9e9e9e',
          attribute: {
            name: 'detailedForecast',
            values: [
              { key: 'pv_estimate', name: 'Forecast', line_style: 'dashed' },
              { key: 'pv_estimate90', name: 'Forecast 90%', line_style: 'none', fill: 'pv_estimate10', show_in_header: false },
            ],
          },
        },
        // A list has a value at the cursor even when it is not drawn, so only show_in_chart keeps this row out of the tooltip.
        { entity: 'sensor.demo_pv_forecast', name: 'Forecast in the values row', show_in_chart: false, attribute: { name: 'detailedForecast', values: [{ key: 'pv_estimate' }] } },
      ],
    });
    const day0 = new Date();
    day0.setHours(0, 0, 0, 0);
    const tomorrowNoon = day0.getTime() + 36 * 3600000;
    const dayAfterNoon = day0.getTime() + 60 * 3600000;
    const hoverAt = async (time) => {
      const at = await page.evaluate(([sel, time]) => {
        const el = document.querySelector(sel);
        const box = el.shadowRoot.querySelector('.chart').getBoundingClientRect();
        return { x: box.left + Number(el._chart.convertToPixel({ xAxisIndex: 0 }, time)), y: box.top + box.height / 2 };
      }, [card(), time]);
      await page.mouse.move(at.x, at.y);
      await page.waitForTimeout(200);
    };
    const tooltipRows = () => page.locator(`${card()} .tooltip .tooltip-name`).allInnerTexts();
    await page.evaluate(([sel, config]) => document.querySelector(sel).setConfig(config), [card(), forecastConfig(true)]);
    await page.waitForTimeout(1500);
    await hoverAt(tomorrowNoon);
    const tomorrowRows = await tooltipRows();
    check('the tooltip tomorrow lists the forecast, without the measurement or the list shown only in the values row', tomorrowRows.join('|') === 'Forecast|Forecast 90%', tomorrowRows.join(' | '));
    await hoverAt(dayAfterNoon);
    const laterRows = await tooltipRows();
    check('the tooltip after the list ends has no rows', laterRows.length === 0, laterRows.join(' | '));
    await page.evaluate(([sel, config]) => document.querySelector(sel).setConfig(config), [card(), forecastConfig(false)]);
    await page.waitForTimeout(1500);
    await hoverAt(dayAfterNoon);
    const laterValues = (await page.locator(`${card()} .item .value`).allInnerTexts()).map((v) => v.trim());
    check('the values row shows no forecast after the list ends', laterValues[1]?.startsWith('-'), laterValues.join(' | '));
    await page.mouse.move(0, 0);
    check('forecast page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    // The forecast as see-through areas, without lines.
    const { page, context, errors } = await open('?only=12&live=0&delay=50');
    await page.waitForTimeout(1500);
    const looks = await page.evaluate((sel) => {
      const series = document.querySelector(sel)._chart.getOption().series.filter((s) => String(s.name).startsWith('Forecast'));
      return series.map((s) => ({ width: s.lineStyle.width, fill: typeof s.areaStyle?.color === 'string' ? s.areaStyle.color : 'gradient' }));
    }, card());
    check('line type none hides the line and keeps the fill', looks.length === 2 && looks.every((l) => l.width === 0), JSON.stringify(looks));
    check('a fill opacity gives an even fill', looks.every((l) => /rgba\(.*0\.35\)/.test(l.fill)), JSON.stringify(looks));
    check('forecast areas page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    // The editor: the list's numbers, each switched on with its own colour, line type and fill.
    const { page, context, errors } = await open('?editor=1&only=11&live=0&delay=50', { width: 1400, height: 1600 });
    await page.waitForTimeout(1200);
    const ed = 'chart-explorer-card-editor';
    await page.locator(`${ed} .row .row-text`).nth(1).click();
    await page.waitForTimeout(400);
    // Locators reach into the form's shadow root, as Home Assistant's ha-form has one.
    const has = async (name) => (await page.locator(`${ed} [data-field="${name}"]`).count()) > 0;
    const fields = {
      section: (await page.locator(`${ed} .group[data-group="attribute-values"] .group-body`).count()) > 0,
      switches: [await has('on:pv_estimate'), await has('on:pv_estimate10'), await has('on:pv_estimate90')],
      colour: await has('color:pv_estimate'),
      offColour: await has('color:pv_estimate10'),
      lineOnMain: await has('line_style'),
      type: await has('type'),
    };
    check('the Values to draw section lists the numbers in the items', fields.section && fields.switches.every(Boolean), JSON.stringify(fields));
    check('a switched-on value has its own colour; a switched-off one shows none', fields.colour && !fields.offColour, JSON.stringify(fields));
    check('line type and fill move from the main form to each value', !fields.lineOnMain && !fields.type, JSON.stringify(fields));
    await page.locator(`${ed} [data-field="on:pv_estimate10"]`).click();
    await page.waitForTimeout(400);
    const savedValues = JSON.parse((await page.locator('#saved-config').textContent()) || '{}').entities?.[1]?.attribute?.values ?? [];
    check('switching a value on adds it to the saved values', savedValues.map((v) => v.key).join(',') === 'pv_estimate,pv_estimate10,pv_estimate90', JSON.stringify(savedValues));
    const added = await has('color:pv_estimate10');
    check('the switched-on value shows its colour, line type and fill', added);
    check('editor forecast page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    // A ratio such as a heat pump's COP: bars per day, the window as a ratio of sums, hover, CSV.
    const { page, context, errors } = await open('?only=13&live=0&delay=50');
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `${OUT}/cop-bars.png` });
    const info = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const option = el._chart.getOption();
      const bars = option.series.filter((s) => s.type === 'custom' && !String(s.id).startsWith('__'));
      const requested = window.__wsLog.filter((m) => m.type === 'recorder/statistics_during_period').flatMap((m) => m.statistic_ids);
      return { bars: bars.length, filled: bars.every((s) => s.data.length > 0), requested: [...new Set(requested)] };
    }, card());
    check('each ratio draws its bars', info.bars === 3 && info.filled, JSON.stringify(info));
    check('the divisors and added meters are loaded too', ['sensor.demo_heat_pump_electricity_space_heating', 'sensor.demo_heat_pump_heat_hot_water'].every((id) => info.requested.includes(id)), info.requested.join(' '));
    const shown = (await page.locator(`${card()} .item .value`).allInnerTexts()).map((v) => v.trim());
    check('the values row shows each window ratio with two decimals and no unit', shown.every((v) => /^\d+\.\d\d$/.test(v)), shown.join(' | '));
    const window = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const row = el._config.entities[2];
      const ratio = el._ratio(row);
      const w = el._window;
      let num = 0;
      let den = 0;
      ratio.t.forEach((t, i) => {
        if (ratio.end[i] > w.start && t < Math.min(w.end, Date.now()) && Number.isFinite(ratio.num[i]) && Number.isFinite(ratio.den[i])) {
          num += ratio.num[i];
          den += ratio.den[i];
        }
      });
      const bars = ratio.v.filter(Number.isFinite);
      return { sums: num / (den * ratio.denFactor), mean: bars.reduce((a, b) => a + b, 0) / bars.length };
    }, card());
    check('the window value is the ratio of the sums', Math.abs(Number.parseFloat(shown[2]) - window.sums) < 0.006, `${shown[2]} vs ${window.sums.toFixed(3)} (mean of bars ${window.mean.toFixed(3)})`);
    const box = await page.locator(`${card()} .chart`).boundingBox();
    await page.mouse.move(box.x + box.width * 0.06, box.y + box.height * 0.6);
    await page.waitForTimeout(300);
    const hovered = (await page.locator(`${card()} .item .value`).first().innerText()).trim();
    const monday = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      return el._ratio(el._config.entities[0]).v[0];
    }, card());
    check('hovering a bar shows that day\'s ratio', Math.abs(Number.parseFloat(hovered) - monday) < 0.006, `${hovered} vs ${monday.toFixed(3)}`);
    await page.mouse.move(box.x + box.width * 0.5, box.y - 120);
    const lines = await download(page, 1, 'CSV');
    check('CSV has the ratio per day', lines[0].endsWith(',Heating,Hot water,Both,time_utc') && /^[^,]+,\d+(\.\d+)?,\d+(\.\d+)?,\d+(\.\d+)?,[^,]+Z$/.test(lines[1]), `${lines[0]} | ${lines[1]}`);
    // A measurement as divisor: no bars, and a message that names it.
    await page.evaluate((sel) => {
      document.querySelector(sel).setConfig({
        type: 'custom:chart-explorer-card',
        chart_type: 'bar',
        entities: [{ entity: 'sensor.demo_heat_pump_heat_space_heating', divide_by: 'sensor.demo_house_power', name: 'Wrong' }],
      });
    }, card());
    await page.waitForTimeout(1500);
    const message = await page.locator(`${card()} .message`).innerText().catch(() => '');
    const value = (await page.locator(`${card()} .item .value`).first().innerText()).trim();
    const title = await page.locator(`${card()} .item .value`).first().getAttribute('title');
    check('a measurement as divisor is named in the message', /sensor\.demo_house_power is a measurement, not a meter/.test(message), message);
    check('its value shows n/a and explains why on hover', value === 'n/a' && /is a measurement/.test(title ?? ''), `${value} | ${title}`);
    check('ratio page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    // A line chart shows the ratio so far, ending at the window value.
    const { page, context, errors } = await open('?only=14&live=0&delay=50');
    await page.waitForTimeout(1800);
    const line = await page.evaluate((sel) => {
      const option = document.querySelector(sel)._chart.getOption();
      const cop = option.series.find((s) => s.name === 'COP');
      const points = cop.data.filter((p) => p[1] !== null);
      return { points: points.length, last: points.length ? points[points.length - 1][1] : NaN, stacked: Boolean(cop.stack) };
    }, card());
    const shown = Number.parseFloat((await page.locator(`${card()} .item .value`).first().innerText()).trim());
    check('a ratio in a line chart is the ratio so far', line.points >= 1 && !line.stacked, JSON.stringify(line));
    check('the line ends at the window value', Math.abs(line.last - shown) < 0.006, `${line.last} vs ${shown}`);
    check('running ratio page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    // The editor: Divide by, the meters to add and the minimum; and a map of times as a list.
    const { page, context, errors } = await open('?editor=1&only=13&live=0&delay=50', { width: 1400, height: 1600 });
    await page.waitForTimeout(1200);
    const ed = 'chart-explorer-card-editor';
    await page.locator(`${ed} .row .row-text`).nth(2).click();
    await page.locator(`${ed} .group[data-group="e-data"] .group-head`).click();
    await page.waitForTimeout(400);
    const field = (name) => page.locator(`${ed} [data-field="${name}"]`).first();
    const value = async (name) => ((await field(name).count()) ? field(name).evaluate((el) => el.value ?? null) : null);
    const fields = {
      divideBy: await value('divide_by'),
      add: await value('add'),
      min: (await field('min_divisor').count()) > 0,
      statistic: (await field('statistic').count()) > 0,
    };
    check('the editor shows the divisors and the meters added', /electricity_space_heating, .*electricity_hot_water/.test(fields.divideBy ?? '') && /heat_hot_water/.test(fields.add ?? ''), JSON.stringify(fields));
    check('a ratio shows the smallest divisor and no long-window statistic', fields.min && !fields.statistic, JSON.stringify(fields));
    await page.locator(`${ed} [data-field="min_divisor"]`).fill('0.3');
    await page.locator(`${ed} [data-field="min_divisor"]`).dispatchEvent('change');
    await page.waitForTimeout(300);
    const saved = JSON.parse((await page.locator('#saved-config').textContent()) || '{}').entities?.[2];
    check('the smallest divisor is saved', saved?.min_divisor === 0.3 && Array.isArray(saved?.divide_by), JSON.stringify(saved));
    check('editor ratio page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    // A map of times to numbers (the shape of Predbat's results) is offered and drawn.
    const { page, context, errors } = await open('?editor=1&only=11&live=0&delay=50', { width: 1400, height: 1600 });
    await page.waitForTimeout(1200);
    const ed = 'chart-explorer-card-editor';
    await page.locator(`${ed} .row .row-text`).nth(1).click();
    await page.waitForTimeout(400);
    const offered = await page.locator(`${ed} [data-field="attribute_name"] option`).evaluateAll((options) => options.map((o) => o.value));
    check('the editor offers a map of times as a list', offered.includes('results'), offered.join(' '));
    await page.evaluate((sel) => {
      document.querySelector(sel).setConfig({
        type: 'custom:chart-explorer-card',
        default_range: 'today',
        entities: [{ entity: 'sensor.demo_pv_forecast', unit: 'kW', attribute: { name: 'results', values: [{ key: 'value', name: 'Plan' }] } }],
      });
    }, card());
    await page.waitForTimeout(800);
    const points = await page.evaluate((sel) => document.querySelector(sel)._chart.getOption().series.find((s) => s.name === 'Plan')?.data.length ?? 0, card());
    check('a map of times draws as a line', points >= 40, String(points));
    check('map page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    // A donut of power sensors in W and kW compares them in one unit; multiply converts what the card cannot.
    const { page, context, errors } = await open('?only=8&live=0&delay=50');
    await page.waitForTimeout(1200);
    await page.evaluate((sel) => {
      document.querySelector(sel).setConfig({
        type: 'custom:chart-explorer-card',
        chart_type: 'donut',
        default_range: '24h',
        entities: [{ entity: 'sensor.demo_house_power', name: 'House' }, { entity: 'sensor.demo_solar_power', name: 'Solar' }],
      });
    }, card());
    await page.waitForTimeout(1500);
    const shares = (await page.locator(`${card()} .item .value`).allInnerTexts()).map((v) => v.trim());
    const solarShare = Number.parseFloat((shares[1].split('·')[1] ?? '0').replace('%', ''));
    check('a donut compares W and kW in one unit', solarShare > 10 && /kW/.test(shares[1]) && /W/.test(shares[0]) && !/kW/.test(shares[0]), shares.join(' | '));
    await page.evaluate((sel) => {
      document.querySelector(sel).setConfig({
        type: 'custom:chart-explorer-card',
        default_range: '24h',
        entities: [{ entity: 'sensor.demo_solar_power', name: 'Solar', multiply: 1000, unit: 'W' }],
      });
    }, card());
    await page.waitForTimeout(1500);
    const multiplied = await page.evaluate((sel) => {
      const series = document.querySelector(sel)._chart.getOption().series.find((s) => s.name === 'Solar');
      return Math.max(...series.data.map((p) => p[1] ?? 0));
    }, card());
    const solarValue = (await page.locator(`${card()} .item .value`).first().innerText()).trim();
    check('multiply scales the line', multiplied > 100, String(multiplied));
    check('multiply scales the value, shown in the unit set', /W$/.test(solarValue) && !/kW/.test(solarValue), solarValue);
    check('unit fixes page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    // A window from 12 hours ago to 48 hours ahead: history up to now, the forecast after it, a shifted forecast.
    const { page, context, errors } = await open('?only=15&live=0&delay=50');
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `${OUT}/battery-forecast.png` });
    const info = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const series = el._chart.getOption().series;
      const last = (name) => {
        const points = series.find((s) => s.name === name).data.filter((p) => p[1] !== null);
        return points[points.length - 1][0];
      };
      const w = el._window;
      return { start: w.start, end: w.end, now: Date.now(), actual: last('Actual'), forecast: last('Forecast'), shifted: last('8 hours ago') };
    }, card());
    const HOUR = 3_600_000;
    check('the window runs from 12 hours ago to 48 hours ahead', Math.abs(info.now - 12 * HOUR - info.start) < 5 * 60_000 && Math.abs(info.now + 48 * HOUR - info.end) < 5 * 60_000, JSON.stringify(info));
    check('history stops at the present', info.actual <= info.now + 60_000 && info.actual >= info.now - 15 * 60_000, `${(info.actual - info.now) / 60_000} min`);
    check('the forecast list runs past the present', info.forecast > info.now + 40 * HOUR, `${(info.forecast - info.now) / HOUR} h`);
    check('a -8h shift draws a forecast 8 hours on', Math.abs(info.shifted - (info.now + 8 * HOUR)) < 15 * 60_000, `${(info.shifted - info.now) / HOUR} h`);
    const values = (await page.locator(`${card()} .item .value`).allInnerTexts()).map((v) => v.trim());
    check('the values row shows kWh for history, the map and the shifted row', values.every((v) => /kWh$/.test(v)), values.join(' | '));
    const button = (await page.locator(`${card()} .with-icon`).innerText()).trim();
    check('the menu button names the span', button === '12 hours ago to 2 days ahead', button);
    const before = await label(page);
    await page.locator(`${card()} .toolbar [aria-label="Previous period"]`).click();
    await page.waitForTimeout(600);
    const stepped = await page.evaluate((sel) => document.querySelector(sel)._window, card());
    check('the arrow steps back by the window length', Math.abs(stepped.end - (info.start)) < 5 * 60_000, `${(info.start - stepped.end) / 60_000} min apart`);
    await page.locator(`${card()} .toolbar button`, { hasText: 'Now' }).click();
    await page.waitForTimeout(600);
    check('Now returns to the span', (await label(page)) === before, await label(page));
    check('battery forecast page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    // Today for 3 days: a single-number attribute from its history, and an entity in the values row only.
    const { page, context, errors } = await open('?only=16&live=0&delay=50');
    await page.waitForTimeout(1800);
    const info = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const option = el._chart.getOption();
      const w = el._window;
      const threshold = option.series.find((s) => s.name === 'Low threshold');
      const asked = window.__wsLog.filter((m) => m.type === 'history/history_during_period' && m.no_attributes === false).flatMap((m) => m.entity_ids);
      return {
        start: w.start,
        end: w.end,
        threshold: threshold ? threshold.data.filter((p) => p[1] !== null).length : 0,
        thresholdAxis: threshold?.yAxisIndex,
        scales: option.yAxis.filter((a) => a.show !== false).length,
        hidden: option.series.some((s) => s.name === 'Energy so far'),
        asked,
      };
    }, card());
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    const third = new Date(midnight);
    third.setDate(third.getDate() + 3);
    check('today+72h runs from midnight to midnight three days on', info.start === midnight.getTime() && info.end === third.getTime(), JSON.stringify(info));
    check('a single-number attribute draws its history', info.threshold >= 1 && info.asked.includes('planner.demo_import_rate'), JSON.stringify(info));
    check('the attribute shares the scale of its entity\'s unit', info.scales === 1 && info.thresholdAxis === 0, JSON.stringify(info));
    check('an entity shown only in the values row draws nothing', !info.hidden, JSON.stringify(info));
    const values = (await page.locator(`${card()} .item .value`).allInnerTexts()).map((v) => v.trim());
    check('the values row shows the attribute now and the values-only entity', /p\/kWh$/.test(values[1]) && /kWh$/.test(values[2]), values.join(' | '));
    check('energy rates page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    // The editor: a span typed into a list, and single-number attributes under Draw from.
    const { page, context, errors } = await open('?editor=1&only=16&live=0&delay=50', { width: 1400, height: 1600 });
    await page.waitForTimeout(1200);
    const ed = 'chart-explorer-card-editor';
    await page.locator(`${ed} .row .row-text`).nth(1).click();
    await page.waitForTimeout(400);
    const offered = await page.locator(`${ed} [data-field="attribute_name"] option`).evaluateAll((options) => options.map((o) => o.textContent.trim()));
    for (const id of ['e-line', 'e-show', 'e-data']) await page.locator(`${ed} .group[data-group="${id}"] .group-head`).click();
    await page.waitForTimeout(300);
    const count = async (selector) => (await page.locator(`${ed} ${selector}`).count()) > 0;
    const fields = {
      lineStyle: await count('[data-field="line_style"]'),
      values: await count('.group[data-group="attribute-values"]'),
      shift: await count('[data-field="time_shift"]'),
      chart: await count('[data-field="show_in_chart"]'),
    };
    check('Draw from offers single-number attributes', offered.includes('Attribute: threshold (its history)'), offered.join(' | '));
    check('a single-number attribute keeps the line settings, without a value list', fields.lineStyle && !fields.values && fields.shift && fields.chart, JSON.stringify(fields));
    await page.locator(`${ed} button[aria-label="All entities"]`).click();
    await page.waitForTimeout(300);
    await page.locator(`${ed} [role="tab"]`, { hasText: 'Time' }).click();
    await page.waitForTimeout(300);
    await page.locator(`${ed} .group[data-group="menu-entries"] .group-head`).click();
    await page.waitForTimeout(300);
    const box = page.locator(`${ed} .range-list[data-list="presets"] .span-text`);
    await box.fill('soon');
    await page.locator(`${ed} .range-list[data-list="presets"] .add-span-button`).click();
    const refused = await box.evaluate((el) => el.classList.contains('invalid'));
    await box.fill('-6h+30h');
    await page.locator(`${ed} .range-list[data-list="presets"] .add-span-button`).click();
    await page.waitForTimeout(300);
    const presets = JSON.parse((await page.locator('#saved-config').textContent()) || '{}').presets ?? [];
    check('a wrong span is refused', refused);
    check('a span typed into the menu entries is saved', presets.includes('-6h+30h'), JSON.stringify(presets));
    check('editor span page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  for (const width of [470, 900]) {
    // The quick ranges live in the Presets menu at any width, with the dates on or off.
    const { page, context, errors } = await open(`?only=1&live=0&delay=50&width=${width}`);
    await page.waitForTimeout(1000);
    const toolbarAt = async (extra) => {
      await page.evaluate(([sel, more]) => {
        document.querySelector(sel).setConfig({
          type: 'custom:chart-explorer-card',
          entities: ['sensor.demo_outdoor_temperature'],
          show_arrows: false,
          ...more,
        });
      }, [card(), extra]);
      await page.waitForTimeout(800);
      const inToolbar = await page.locator(`${card()} .toolbar .quick`).count();
      await page.locator(`${card()} .with-icon`).click();
      await page.waitForTimeout(200);
      const menu = await page.locator(`${card()} .menu .chips button`).count();
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      return { inToolbar, menu };
    };
    const shown = await toolbarAt({ show_range_label: true });
    const hidden = await toolbarAt({ show_range_label: false });
    const off = await toolbarAt({ show_quick_ranges: false });
    check(`at ${width} px with the dates on, the quick ranges are in the menu only`, shown.inToolbar === 0 && shown.menu === 7, JSON.stringify(shown));
    check(`at ${width} px with the dates off, the quick ranges are in the menu only`, hidden.inToolbar === 0 && hidden.menu === 7, JSON.stringify(hidden));
    check(`at ${width} px quick ranges switched off leave the menu too`, off.menu === 0, JSON.stringify(off));
    await toolbarAt({});
    await quick(page, '24h');
    await page.waitForTimeout(300);
    const named = (await page.locator(`${card()} .with-icon`).innerText()).trim();
    check(`at ${width} px the menu button names the quick range picked`, /Past 24 hours/.test(named), named);
    check(`toolbar at ${width} px loads without errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    const { page, context, errors } = await open('?only=7&live=0&delay=50');
    await page.waitForTimeout(1500);
    const stacks = await page.evaluate((sel) => document.querySelector(sel)._chart.getOption().series.filter((s) => s.stack).length, card());
    check('stacked areas stack each line', stacks === 2, String(stacks));
    check('stacked area page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    // average_over: a time-weighted moving average, drawn for lines only.
    const { page, context, errors } = await open('?only=1&live=0&delay=50');
    await page.waitForTimeout(1000);
    const entity = 'sensor.demo_outdoor_temperature';
    const configure = async (extra) => {
      await page.evaluate(([sel, more, id]) => {
        document.querySelector(sel).setConfig({ type: 'custom:chart-explorer-card', entities: [{ entity: id, ...more }], default_range: '24h' });
      }, [card(), extra, entity]);
      await page.waitForTimeout(1500);
    };
    const drawn = () => page.evaluate((sel) => document.querySelector(sel)._chart.getOption().series.reduce((best, s) => (s.data.length > best.length ? s.data : best), []).map((p) => p[1] ?? p.value?.[1]).filter(Number.isFinite), card());
    const swing = (values) => values.slice(1).reduce((sum, value, i) => sum + Math.abs(value - values[i]), 0);
    await configure({});
    const raw = await drawn();
    const rawOption = await page.evaluate((sel) => JSON.stringify(document.querySelector(sel)._chart.getOption().series), card());
    const sameObject = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const row = el._config.entities[0];
      return typeof el._lineSeries === 'function' && el._lineSeries(row) === el._series(row);
    }, card());
    check('a row without average_over draws the series it always did', sameObject);
    const rawCsv = await download(page, 1, 'CSV');
    await configure({ average_over: '2h' });
    const smooth = await drawn();
    check('average_over smooths the line', raw.length > 20 && smooth.length > 20 && swing(smooth) < swing(raw) * 0.9, `${swing(raw).toFixed(1)} -> ${swing(smooth).toFixed(1)}`);
    const averagedOption = await page.evaluate((sel) => JSON.stringify(document.querySelector(sel)._chart.getOption().series), card());
    check('average_over changes only the drawn values', averagedOption !== rawOption);
    const avgCsv = await download(page, 1, 'CSV');
    // A minute boundary between the two downloads moves the window by a row at either end, so rows are matched by their time_utc,
    // the last column, which unlike local time does not repeat when the clocks go back.
    const utc = (line) => line.split(',').at(-1);
    const byTime = new Map(avgCsv.slice(1, -1).map((line) => [utc(line), line]));
    const shared = rawCsv.slice(1, -1).filter((line) => byTime.has(utc(line)));
    check('CSV keeps the raw values with average_over', rawCsv[0] === avgCsv[0] && shared.length >= rawCsv.length - 4 && shared.every((line) => byTime.get(utc(line)) === line), `${rawCsv.length} / ${avgCsv.length}, ${shared.length} shared`);
    const hover = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const row = el._config.entities[0];
      const w = el._window;
      const s = el._series(row);
      const view = el._view(row);
      // The 2-hour time-weighted mean of the raw readings before the cursor, worked out here.
      const mean = (cursor) => {
        let area = 0;
        let weight = 0;
        for (let i = 0; i < s.t.length; i++) {
          const from = Math.max(s.t[i], cursor - 2 * 3600e3);
          const to = Math.min(s.t[i + 1] ?? cursor, cursor);
          if (to > from && Number.isFinite(s.v[i])) {
            area += s.v[i] * (to - from);
            weight += to - from;
          }
        }
        return area / weight;
      };
      const rawAt = (cursor) => s.v[s.t.findLastIndex((t) => t <= cursor)];
      // From the middle of the window back an hour at a time, to a moment where the average and the reading differ:
      // the demo sensor has a gap at 03:00 and is flat near its daily turning points.
      const middle = Math.round((w.start + Math.min(w.end, Date.now())) / 2);
      el._cursor = [0, 1, 2, 3, 4, 5].map((hours) => middle - hours * 3600e3).find((cursor) => Math.abs(mean(cursor) - rawAt(cursor)) > 0.1) ?? middle;
      const text = el._reading(view).text;
      const expected = mean(el._cursor);
      const rawValue = rawAt(el._cursor);
      const tip = el._textAt(view, el._cursor);
      el._cursor = undefined;
      const now = el._reading(view).text;
      return { text, tip, expected, rawValue, now, state: el._hass.states[row.entity].state };
    }, card());
    check('the values row and tooltip show the averaged value on hover', Math.abs(parseFloat(hover.text) - hover.expected) < 0.06 && parseFloat(hover.tip) === parseFloat(hover.text) && Math.abs(hover.expected - hover.rawValue) > 0.05, JSON.stringify(hover));
    check('with no hover the values row shows the current state', Math.abs(parseFloat(hover.now) - parseFloat(hover.state)) < 0.06, hover.now + ' / ' + hover.state);
    const parity = await page.evaluate(async ([sel, dir]) => {
      const el = document.querySelector(sel);
      const { extendAverage } = await import(`/@fs${dir}/src/data/series.ts`);
      const row = el._config.entities[0];
      const id = row.entity;
      const hass = el._hass;
      const before = el._lineSeries(row).t.length;
      for (const [i, value] of ['30.5', '12.25', 'unavailable', '7'].entries()) {
        const states = { ...hass.states, [id]: { ...hass.states[id], state: value, last_changed: new Date(Date.now() + i).toISOString() } };
        el._appendLive({ ...hass, states }, [id]);
        await new Promise((r) => setTimeout(r, 5));
      }
      const live = el._lineSeries(row);
      const whole = extendAverage(el._series(row), row.averageOver);
      const same = live.v.length === whole.v.length && whole.v.every((value, i) => (Number.isNaN(value) ? Number.isNaN(live.v[i]) : Math.abs(value - live.v[i]) < 1e-9));
      return { same, added: live.t.length - before };
    }, [card(), process.cwd()]);
    check('live points extend the average the same as computing it again', parity.same && parity.added > 0, JSON.stringify(parity));
    check('average_over page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    const { page, context, errors } = await open('?only=8&live=0&delay=50');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/donut.png` });
    const pies = await page.evaluate((sel) => document.querySelector(sel)._chart.getOption().series.filter((s) => s.type === 'pie').length, card());
    check('a donut card draws the totals and one donut per entity with states', pies === 2, String(pies));
    const value = await page.locator(`${card()} .item .value`).first().innerText();
    check('pie values show their share', /%/.test(value), value);
    await page.locator(`${card()} .item .name`).first().click();
    await page.waitForTimeout(300);
    const slices = await page.evaluate((sel) => document.querySelector(sel)._chart.getOption().series[0].data.length, card());
    check('fading an entity takes its slice out of the pie', slices === 1, String(slices));
    const lines = await download(page, 1, 'CSV');
    check('pie CSV lists slices with their share', lines[0] === '\uFEFFname,value,unit,percent' && lines.some((l) => l.startsWith('Status: ')), lines.slice(0, 3).join(' | '));
    check('donut page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    const { page, context, errors } = await open('?only=9&live=0&delay=50');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/heatmap.png` });
    const cells = await page.evaluate((sel) => document.querySelector(sel)._chart.getOption().series[0].data.length, card());
    check('a 30-day heatmap has a cell for every hour', cells >= 29 * 24 && cells <= 31 * 24, String(cells));
    check('the heatmap shows its colour key', (await page.locator(`${card()} .heat-scale`).count()) === 1);
    const box = await page.locator(`${card()} .chart`).boundingBox();
    const readAt = async (x, y) => {
      await page.mouse.move(box.x + box.width * x, box.y + box.height * y);
      await page.waitForTimeout(250);
      return page.locator(`${card()} .item .value`).first().innerText();
    };
    const night = await readAt(0.3, 0.12);
    const afternoon = await readAt(0.3, 0.6);
    check('hovering a cell shows its value', night !== afternoon, `${night} / ${afternoon}`);
    check('heatmap page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    const { page, context, errors } = await open('?only=10&live=0&delay=50');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/heatmap-states.png` });
    const info = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const cells = el._heatCells();
      return { count: cells.length, states: new Set(cells.map((c) => c.state)).size, striped: cells.filter((c) => !c.color).length };
    }, card());
    check('a 7-day heatmap of states has a cell for every hour', info.count >= 6 * 24 && info.count <= 8 * 24, String(info.count));
    check('each hour takes the colour of its main state', info.states >= 3, `${info.states} states`);
    const keys = await page.locator(`${card()} .heat-scale .state-key`).allInnerTexts();
    check('the key lists the states', keys.includes('Standby') && keys.includes('Heating'), keys.join(', '));
    const box = await page.locator(`${card()} .chart`).boundingBox();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.waitForTimeout(250);
    const hover = await page.locator(`${card()} .item .value`).first().innerText();
    check('hovering an hour shows its main state and the minutes', /\d+ min/.test(hover) && /^[A-Z]/.test(hover), hover);
    const lines = await download(page, 1, 'CSV');
    check(
      'state heatmap CSV has one row per hour with minutes per state',
      lines[0].startsWith('\uFEFFtime,Status,Status: ') && lines[0].includes('(min)') && lines.length >= 6 * 24,
      `${lines[0]} (${lines.length} lines)`,
    );
    check('state heatmap page loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    const { page, context, errors } = await open('?editor=1&only=4&live=0&delay=50', { width: 1400, height: 1400 });
    await page.waitForTimeout(1200);
    const ed = 'chart-explorer-card-editor';
    await page.locator(`${ed} .row .row-text`).nth(2).click();
    await page.waitForTimeout(400);
    const drawAs = await page.locator(`${ed} [data-field="type"]`).count();
    check('the entity page offers how to draw it', drawAs === 1);
    const lineFields = await page.locator(`${ed} [data-field="curve"]`).count();
    check('a timeline entity has no line settings', lineFields === 0);
    await page.locator(`${ed} .group[data-group="state-colors"] .group-head`).click();
    await page.waitForTimeout(300);
    const pickers = await page.locator(`${ed} [data-field^="state:"]`).count();
    check('the entity page lists its states with colours', pickers >= 3, String(pickers));
    await page.screenshot({ path: `${OUT}/editor-state-colours.png` });
    const field = page.locator(`${ed} [data-field^="state:"]`).first();
    await field.fill('#ff0000');
    await field.dispatchEvent('change');
    await page.waitForTimeout(300);
    const saved = JSON.parse((await page.locator('#saved-config').textContent()) || '{}');
    const colours = saved.entities?.[2]?.state_colors ?? {};
    check('a colour picked for a state is saved, and only that one', Object.values(colours).join() === '#ff0000', JSON.stringify(colours));
    const missing = await page.locator(`${ed} [data-field="state:unavailable"]`).count();
    check('Unavailable and Unknown can get a colour too', missing === 1 && (await page.locator(`${ed} [data-field="state:unknown"]`).count()) === 1);
    await page.locator(`${ed} .add-state input`).fill('frost_protection');
    await page.locator(`${ed} .add-state button`).click();
    await page.waitForTimeout(300);
    check('a state can be added by hand', (await page.locator(`${ed} [data-field="state:frost_protection"]`).count()) === 1);
    // A key with * colours the states that fit it, and the editor writes no entry for each of them.
    await page.locator(`${ed} .add-state input`).fill('h*');
    await page.locator(`${ed} .add-state button`).click();
    await page.waitForTimeout(300);
    check('a key with * has a colour picker and no name box', (await page.locator(`${ed} [data-field="state:h*"]`).count()) === 1 && (await page.locator(`${ed} [data-field="name:h*"]`).count()) === 0);
    const setColour = async (state, colour) => {
      const picker = page.locator(`${ed} [data-field="state:${state}"]`);
      await picker.fill(colour);
      await picker.dispatchEvent('change');
      await page.waitForTimeout(300);
    };
    await setColour('h*', '#00ff00');
    await setColour('unknown', '#0000ff');
    const after = JSON.parse((await page.locator('#saved-config').textContent()) || '{}').entities?.[2]?.state_colors ?? {};
    const expected = { ...colours, 'h*': '#00ff00', unknown: '#0000ff' };
    check('a key with * is saved once, with no entry for the states it colours', isDeepStrictEqual(after, expected), JSON.stringify(after));
    const fitted = Object.keys(colours).includes('heating') ? 'hot_water' : 'heating';
    check('a state the key fits shows the key\'s colour', (await page.locator(`${ed} [data-field="state:${fitted}"]`).inputValue()) === '#00ff00');
    await page.screenshot({ path: `${OUT}/editor-state-colours-pattern.png` });
    check('editor for states loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    // A sensor that reports numbers, drawn as a strip: its readings share one row, and one colour covers them all.
    const entities = [{ entity: 'sensor.demo_flow_temperature', type: 'timeline' }];
    const { page, context, errors } = await open(`?editor=1&only=1&live=0&delay=50&set=${encodeURIComponent(JSON.stringify({ entities }))}`, { width: 1400, height: 1400 });
    await page.waitForTimeout(1200);
    const ed = 'chart-explorer-card-editor';
    await page.locator(`${ed} .row .row-text`).first().click();
    await page.waitForTimeout(400);
    await page.locator(`${ed} .group[data-group="state-colors"] .group-head`).click();
    await page.waitForTimeout(1500);
    const rows = await page.locator(`${ed} [data-field^="state:"]`).evaluateAll((fields) => fields.map((field) => field.getAttribute('data-field')));
    check('number readings share one row for their colour', isDeepStrictEqual(rows, ['state:*', 'state:unavailable', 'state:unknown']), rows.join(', '));
    const any = page.locator(`${ed} [data-field="state:*"]`);
    await any.fill('#ff0000');
    await any.dispatchEvent('change');
    await page.waitForTimeout(300);
    const saved = JSON.parse((await page.locator('#saved-config').textContent()) || '{}');
    check('the colour picked for the readings is saved under one key', isDeepStrictEqual(saved.entities?.[0]?.state_colors, { '*': '#ff0000' }), JSON.stringify(saved.entities?.[0]?.state_colors));
    await page.screenshot({ path: `${OUT}/editor-state-colours-numbers.png` });
    check('editor for number states loads without errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  {
    // C8: taking `values` off a single-number attribute row turns it into a history row, which needs a load.
    const { page, context } = await open('?only=1&live=0&delay=50');
    await instrument(page);
    const config = (attribute) => ({ type: 'custom:chart-explorer-card', default_range: '24h', entities: [{ entity: 'sensor.demo_flow_temperature', attribute }] });
    await page.evaluate(([sel, c]) => document.querySelector(sel).setConfig(c), [card(), config({ name: 'demo_threshold', values: [{ key: 'demo_key' }] })]);
    await page.waitForTimeout(800);
    const history = () => page.evaluate(() => window.__wsLog.filter((m) => m.type === 'history/history_during_period').length);
    const before = await history();
    await page.evaluate(([sel, c]) => document.querySelector(sel).setConfig(c), [card(), config({ name: 'demo_threshold' })]);
    await page.waitForTimeout(800);
    check('removing values from a single-number attribute row loads its history', (await history()) > before, `${before} to ${await history()}`);
    await context.close();
  }

  {
    // The minute tick on a rolling window: the window moves with the clock, points before its start go
    // (but not the span an average_over row needs before it), points inside stay. Time moves by wrapping Date.now.
    const slide = async (averageOver) => {
      const { page, context, errors } = await open('?only=1&live=0&delay=50');
      await page.evaluate(([sel, c]) => document.querySelector(sel).setConfig(c), [card(), {
        type: 'custom:chart-explorer-card',
        default_range: '24h',
        entities: [{ entity: 'sensor.demo_flow_temperature', ...(averageOver ? { average_over: averageOver } : {}) }],
      }]);
      await page.waitForFunction((sel) => {
        const el = document.querySelector(sel);
        return el._data?.entities.get('sensor.demo_flow_temperature') && !el._loading;
      }, card(), { timeout: 10000 });
      const result = await page.evaluate(([sel, span]) => {
        const el = document.querySelector(sel);
        const hour = 3600e3;
        const raw = () => el._data.entities.get('sensor.demo_flow_temperature').raw.t;
        const w0 = { ...el._window };
        const t0 = raw().slice();
        el._tick();
        const idle = t0.length - raw().length;
        const t1 = raw().slice();
        const realNow = Date.now;
        Date.now = () => realNow() + 3 * hour;
        try {
          el._tick();
        } finally {
          Date.now = realNow;
        }
        const w1 = { ...el._window };
        const t2 = raw().slice();
        const keep = w1.start - span;
        const count = (ts, from, to) => ts.filter((t) => t >= from && t < to).length;
        return {
          startMoved: w1.start - w0.start,
          endMoved: w1.end - w0.end,
          lengthKept: w1.end - w1.start === w0.end - w0.start,
          idle,
          droppable: count(t1, -Infinity, keep) - 1,
          before: count(t1, -Infinity, keep),
          after: count(t2, -Infinity, keep),
          insideBefore: count(t1, keep, Infinity),
          insideAfter: count(t2, keep, Infinity),
          spanBefore: count(t1, keep, w1.start),
          spanAfter: count(t2, keep, w1.start),
          anchored: t2[0] <= keep,
        };
      }, [card(), averageOver ? 2 * 3600e3 : 0]);
      check(`minute tick ${averageOver ? 'with average_over ' : ''}loads without errors`, errors.length === 0, errors.join(' | '));
      await context.close();
      return result;
    };
    const plain = await slide(undefined);
    const moved = (r) => r.startMoved >= 3 * 3600e3 - 1000 && r.startMoved <= 3 * 3600e3 + 20000 && Math.abs(r.endMoved - r.startMoved) < 1000 && r.lengthKept;
    check('minute tick: a rolling window moves with the clock and keeps its length', moved(plain), `start ${plain.startMoved} ms, end ${plain.endMoved} ms`);
    check('minute tick: a tick with no time passing drops nothing', plain.idle === 0, `${plain.idle} dropped`);
    check(
      'minute tick: points before the window start go, the one holding the line stays, points inside stay',
      plain.droppable >= 5 && plain.after === 1 && plain.anchored && plain.insideAfter === plain.insideBefore,
      `before the start ${plain.before} then ${plain.after}, inside ${plain.insideBefore} then ${plain.insideAfter}`,
    );
    const lead = await slide('2h');
    check('minute tick with average_over: the window moves with the clock', moved(lead), `start ${lead.startMoved} ms`);
    check(
      'minute tick with average_over: the 2 hours before the window start stay, older points go',
      lead.droppable >= 5 && lead.spanBefore >= 5 && lead.spanAfter === lead.spanBefore && lead.after === 1 && lead.anchored && lead.insideAfter === lead.insideBefore,
      `span ${lead.spanBefore} then ${lead.spanAfter}, older ${lead.before} then ${lead.after}`,
    );
  }

  {
    // State times and totals (issue #8): the values row with and without hover, the placement, the per-entity
    // switch, and lengths inside the strips: none on a part cut off by the window, one on the part running at now.
    const entities = [
      { entity: 'binary_sensor.demo_heating', name: 'Heating', type: 'band' },
      { entity: 'sensor.demo_heat_pump_status', name: 'Status', type: 'timeline' },
      { entity: 'switch.demo_dc_load_enabled', name: 'DC load', type: 'timeline', show_state_times: false },
    ];
    const times = async (set, hover) => {
      const config = { default_range: '24h', entities, state_times: 'both', state_totals: 'time_count', ...set };
      const { page, context, errors } = await open('?only=1&live=0&set=' + encodeURIComponent(JSON.stringify(config)));
      await page.waitForFunction((sel) => document.querySelector(sel)?._data && !document.querySelector(sel)._loading, card(), { timeout: 10000 });
      await page.waitForTimeout(300);
      if (hover) {
        const box = await page.locator(`${card()} .chart-wrap`).boundingBox();
        await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.4);
        await page.waitForTimeout(300);
      }
      const items = await page.locator(`${card()} .item`).evaluateAll((els) => els.map((el) => [...el.querySelectorAll('.stretch')].map((s) => s.textContent.trim())));
      const strip = await page.evaluate((sel) => {
        const segments = document.querySelector(sel)._drawn?.timeline?.rows.find((row) => row.name === 'Status')?.segments ?? [];
        const dc = document.querySelector(sel)._drawn?.timeline?.rows.find((row) => row.name === 'DC load')?.segments ?? [];
        return { first: segments[0]?.duration, last: segments.at(-1)?.duration, any: segments.some((s) => s.duration), dcLabels: [...new Set(dc.map((s) => s.label))] };
      }, card());
      const texts = await page.locator(`${card()} .item`).evaluateAll((els) => els.map((el) => el.textContent.replace(/\s+/g, ' ').trim()));
      const align = await page.locator(`${card()} .item .times`).evaluateAll((els) => els.map((el) => getComputedStyle(el).textAlign));
      const layout = await page.locator(`${card()} .item`).evaluateAll((els) =>
        els
          .filter((el) => el.querySelector('.times'))
          .map((el) => {
            const [value, name, lines] = ['.value', '.name', '.times'].map((s) => el.querySelector(s).getBoundingClientRect());
            return { value: value.top, name: name.top, under: Math.max(value.bottom, name.bottom), times: lines.top, indent: lines.left - el.getBoundingClientRect().left };
          }),
      );
      await context.close();
      return { items, strip, texts, align, layout, errors };
    };
    const hovered = await times({}, true);
    const status = hovered.items[1] ?? [];
    check('state times load without errors', hovered.errors.length === 0, hovered.errors.join(' | '));
    // A start or end on another day than the hovered moment carries its date ("21:40 – Sat 19 Dec 00:20"), as when this runs around midday.
    const moment = '(?:\\w{3} \\d{1,2} \\w{3} )?\\d\\d:\\d\\d';
    check('state times: on hover a strip shows start, end and length, then its total', new RegExp(`^${moment} – ${moment} · `).test(status[0] ?? '') && / in view · /.test(status[1] ?? ''), status.join(' / '));
    check('state times: an entity with show_state_times off shows none', (hovered.items[2] ?? ['x']).length === 0, (hovered.items[2] ?? []).join(' / '));
    const idle = await times({}, false);
    check('state times: without hover the current state reads since', /^since /.test(idle.items[1]?.[0] ?? ''), (idle.items[1] ?? []).join(' / '));
    const centred = await times({ name_align: 'center' }, false);
    check('state times: the time lines follow name_align', idle.align[1] === 'left' && centred.align[1] === 'center', `${idle.align[1]} / ${centred.align[1]}`);
    const below = await times({ value_position: 'below' }, false);
    const beside = await times({ value_position: 'left' }, false);
    const under = (r) => r.layout.length === 2 && r.layout.every((l) => l.times >= l.under - 1);
    check(
      'state times: the time lines sit under the value and the name, whichever way round they are',
      under(idle) && idle.layout.every((l) => l.value < l.name) && under(below) && below.layout.every((l) => l.name < l.value) && under(beside) && beside.layout.every((l) => Math.abs(l.indent) < 3),
      JSON.stringify([idle.layout[0], below.layout[0], beside.layout[0]]),
    );
    {
      // A narrow card wraps the values row, and the time lines change length as the pointer sweeps the chart
      // (without the hold the row jumps between one and three lines); it only grows until the pointer leaves.
      const config = { default_range: '24h', entities, state_times: 'both', state_totals: 'off' };
      const { page, context, errors } = await open('?only=1&live=0&set=' + encodeURIComponent(JSON.stringify(config)));
      await page.evaluate(() => document.documentElement.style.setProperty('--slot-width', '360px'));
      await page.waitForFunction((sel) => document.querySelector(sel)?._data && !document.querySelector(sel)._loading, card(), { timeout: 10000 });
      await page.waitForTimeout(300);
      const measure = () =>
        page.locator(`${card()} .values`).evaluate((values) => ({
          height: values.getBoundingClientRect().height,
          widths: [...values.querySelectorAll(':scope > .item')].map((item) => item.getBoundingClientRect().width),
          texts: [...values.querySelectorAll(':scope > .item .value')].map((value) => value.getBoundingClientRect().width),
          text: values.textContent.replace(/\s+/g, ' '),
          held: values.style.minHeight !== '' || [...values.querySelectorAll(':scope > .item')].some((item) => item.style.minWidth !== ''),
        }));
      const box = await page.locator(`${card()} .chart-wrap`).boundingBox();
      const seen = [await measure()];
      for (let step = 0; step <= 12; step++) {
        await page.mouse.move(box.x + box.width * (0.05 + step * 0.075), box.y + box.height * 0.4);
        await page.waitForTimeout(80);
        seen.push(await measure());
      }
      await page.mouse.move(0, 0);
      await page.waitForTimeout(200);
      const after = await measure();
      await context.close();
      const grows = seen.every((s, i) => i === 0 || (s.height >= seen[i - 1].height - 0.5 && s.widths.every((w, j) => w >= seen[i - 1].widths[j] - 0.5)));
      const shrank = seen.some((s, i) => i > 0 && s.texts.some((w, j) => w < seen[i - 1].texts[j] - 0.5));
      check('values row: while hovering it keeps its largest height and item widths', errors.length === 0 && shrank && grows, `text shrank: ${shrank}, heights ${seen.map((s) => Math.round(s.height)).join(' ')}`);
      check('values row: the hold is let go when the pointer leaves the chart', !after.held && seen.at(-1).held, `held after leaving: ${after.held}`);
    }
    const tooltipOnly = await times({ state_times_placement: 'tooltip', tooltip: true }, true);
    check('state times: Tooltip only leaves the values row without them', tooltipOnly.items.every((texts) => texts.length === 0), tooltipOnly.items.flat().join(' / '));
    const strips = await times({ default_range: '6h', timeline_durations: true, state_times: 'off', state_totals: 'off' }, false);
    check('strip lengths: the part cut off by the window start has none, the part running at now has one', strips.strip.first === undefined && typeof strips.strip.last === 'string', `first ${strips.strip.first}, last ${strips.strip.last}`);
    const shifted = await times({ default_range: '6h', timeline_durations: true, entities: entities.map((e) => (e.name === 'Status' ? { ...e, time_shift: '-1d' } : e)) }, false);
    check('strip lengths: a shifted strip cut off at now has no length on its last part', shifted.strip.any && shifted.strip.last === undefined, `last ${shifted.strip.last}`);
    const renamed = await times({ state_times: 'off', state_totals: 'off', entities: entities.map((e) => (e.name === 'DC load' ? { ...e, state_names: { on: 'Drawing', off: 'Resting' } } : e)) }, false);
    check(
      'state_names renames the states in the strip and the values row',
      renamed.strip.dcLabels.length > 0 && renamed.strip.dcLabels.every((label) => label === 'Drawing' || label === 'Resting') && /Drawing|Resting/.test(renamed.texts[2] ?? ''),
      `${renamed.strip.dcLabels.join(', ')} / ${renamed.texts[2]}`,
    );
  }

  // ---- Load check (npm run check -- --perf) ----
  // Reports only: no limits, because timings on this machine move by tens of milliseconds between runs.
  if (process.argv.includes('--perf')) {
    const cases = [
      { key: 'raw-on', perf: '1', lightweight: '1', label: 'raw, 8 sensors, 7 d, lightweight on' },
      { key: 'raw-off', perf: '1', lightweight: '0', label: 'raw, 8 sensors, 7 d, lightweight off' },
      { key: 'average', perf: 'average', label: 'average_over 1h, 8 sensors, 7 d' },
      { key: 'range', perf: 'range', label: 'show_range, 8 sensors, 30 d statistics' },
      { key: 'thresholds', perf: 'thresholds', label: 'color_thresholds, 8 sensors, 7 d' },
      { key: 'heatmap', perf: 'heatmap', label: 'heatmap, 1 sensor, 30 d' },
      { key: 'statistics', perf: 'statistics', label: 'statistics, 8 sensors, 30 d' },
      { key: 'timeline', perf: 'timeline', label: 'timeline, 3 strips of 12 states, 7 d' },
      { key: 'entities20', perf: 'entities20', label: 'raw, 20 sensors, 7 d' },
      { key: 'attributes', perf: 'attributes', label: 'attribute list, 3 values, 2592 items' },
    ];
    const rows = [];
    for (const one of cases) {
      const { page, context } = await open(`?perf=${one.perf}&live=0&delay=0&lightweight=${one.lightweight ?? '1'}`, { width: 820, height: 600 });
      const started = Date.now();
      let readyMs;
      let stats;
      try {
        await page.waitForFunction(() => {
          const el = document.querySelector('chart-explorer-card');
          return el && el._data && !el._loading;
        }, null, { timeout: 60000 });
        readyMs = Date.now() - started;
        stats = await page.evaluate(async () => {
          const el = document.querySelector('chart-explorer-card');
          const runs = 10;
          const t0 = performance.now();
          for (let i = 0; i < runs; i++) el._draw();
          const drawMs = (performance.now() - t0) / runs;
          // Points held: raw history, statistics, periods, recorded attributes and lists read from attributes.
          let points = 0;
          for (const entity of el._data.entities.values()) points += entity.raw.t.length + (entity.stats?.t.length ?? 0);
          for (const entity of el._data.buckets?.entities.values() ?? []) points += entity.buckets.t.length;
          for (const series of el._data.attributes?.values() ?? []) points += series.t.length;
          for (const memo of el._attributeMemo?.values() ?? []) points += memo.series.t.length;
          const drawn = el._chart.getOption().series.reduce((sum, s) => sum + (s.data?.length ?? 0), 0);
          await new Promise((r) => setTimeout(r, 1000));
          const heap = async () => {
            window.gc();
            await new Promise((r) => setTimeout(r, 300));
            window.gc();
            return performance.memory.usedJSHeapSize / 1048576;
          };
          const withData = await heap();
          // What the card holds: drop its data and the drawn chart, then measure again.
          el._data = undefined;
          el._seriesMemo.clear();
          el._attributeMemo?.clear();
          el._zoomLevels = [];
          el._chart.clear();
          const without = await heap();
          return { points, drawn, drawMs, cardMB: withData - without };
        });
      } catch (err) {
        console.log(`LOAD  ${one.label}: failed (${String(err.message).split('\n')[0]})`);
      }
      rows.push({ key: one.key, label: one.label, points: stats?.points, drawn: stats?.drawn, readyMs, redrawMs: stats?.drawMs, memoryMB: stats?.cardMB });
      await context.close();
    }

    // Compare with the last saved run, then save this one.
    const { existsSync, writeFileSync } = await import('node:fs');
    const lastPath = 'dev-output/perf-last.json';
    let previous = new Map();
    let previousAt = '';
    if (existsSync(lastPath)) {
      try {
        const last = JSON.parse(readFileSync(lastPath, 'utf8'));
        previous = new Map(last.rows.map((row) => [row.key, row]));
        previousAt = last.savedAt;
      } catch {
        previous = new Map();
      }
    }
    const measures = [
      ['points', 'points loaded', 0],
      ['drawn', 'points drawn', 0],
      ['readyMs', 'page ready ms', 0],
      ['redrawMs', 'redraw ms', 1],
      ['memoryMB', 'memory MB', 1],
    ];
    const cell = (row, [field, , digits]) => {
      const now = row[field];
      if (!Number.isFinite(now)) return '-';
      const before = previous.get(row.key)?.[field];
      if (!Number.isFinite(before)) return now.toFixed(digits);
      const diff = now - before;
      const percent = before ? ` ${diff >= 0 ? '+' : '-'}${Math.abs((diff / before) * 100).toFixed(0)}%` : '';
      return `${now.toFixed(digits)} (${diff >= 0 ? '+' : '-'}${Math.abs(diff).toFixed(digits)}${percent})`;
    };
    const table = [['case', ...measures.map((m) => m[1])], ...rows.map((row) => [row.label, ...measures.map((m) => cell(row, m))])];
    const widths = table[0].map((_, i) => Math.max(...table.map((line) => line[i].length)));
    const line = (cells) => cells.map((text, i) => (i === 0 ? text.padEnd(widths[i]) : text.padStart(widths[i]))).join('  ');
    console.log(`\nLOAD  ${previousAt ? `change against the run saved ${previousAt}` : 'no earlier run saved'}`);
    console.log(line(table[0]));
    console.log(widths.map((w) => '-'.repeat(w)).join('  '));
    for (const cells of table.slice(1)) console.log(line(cells));
    writeFileSync(lastPath, JSON.stringify({ savedAt: new Date().toISOString(), rows }, null, 2));
  }
} finally {
  await browser.close();
  await server.close();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed. Screenshots in ${OUT}/`);
process.exit(failed ? 1 : 0);
