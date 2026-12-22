// Finds text that misses the translations: the dev page with lang=xx puts every
// translated string in ⟦brackets⟧, and anything readable outside them is reported.
// Run with: node scripts/lang-check.mjs
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ configFile: 'vite.config.ts', logLevel: 'error', server: { port: 5174, strictPort: true } });
await server.listen();
const base = 'http://127.0.0.1:5174/';
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });

// Text that is data, not the card's own: the dev page's made-up names and states, units, ids of lengths, dates.
const DATA = [
  /\b(AM|PM)\b/g,
  /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b/g,
  /\b\d+(m|h|d|w|mo|y|min|px|ms|s)\b/g,
  /\b(kWh|Wh|kW|ppm|hPa|lx|km|GB|CSV|PNG|YAML|COP|px|sensor\.[a-z0-9_]+|binary_sensor\.[a-z0-9_]+|climate\.[a-z0-9_]+)\b/g,
];
const found = new Map();

/** Reads every text and label under the selector and records what is left outside the brackets. */
async function scan(page, where, selector = 'body', allow = []) {
  const texts = await page.evaluate((sel) => {
    const out = [];
    const walk = (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.textContent.trim()) out.push(node.textContent.trim());
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
      if (node.nodeType === Node.ELEMENT_NODE) {
        // CODE holds YAML keys, which stay as they are in every language.
        if (['STYLE', 'SCRIPT', 'TEMPLATE', 'CODE'].includes(node.tagName)) return;
        for (const name of ['aria-label', 'title', 'placeholder', 'alt', 'label', 'helper', 'aria-description']) {
          const value = node.getAttribute(name);
          if (value && value.trim()) out.push(value.trim());
        }
        if (node.shadowRoot) walk(node.shadowRoot);
      }
      for (const child of node.childNodes) walk(child);
    };
    for (const root of document.querySelectorAll(sel)) walk(root);
    return out;
  }, selector);
  // The made-up data's own words: titles, entity names, and the states with their names.
  const data = await page.evaluate(() => {
    const words = new Set();
    for (const el of document.querySelectorAll('chart-explorer-card')) {
      if (el._config?.title) words.add(el._config.title);
      for (const row of el._config?.entities ?? []) {
        if (row.name) words.add(row.name);
        for (const value of row.attributeValues?.values ?? []) if (value.name) words.add(value.name);
        for (const name of Object.values(row.stateNames ?? {})) words.add(name);
      }
      for (const state of Object.values(el._hass?.states ?? {})) {
        if (state.attributes.friendly_name) words.add(String(state.attributes.friendly_name));
        if (!/^-?[\d.]+$/.test(state.state)) words.add(state.state[0].toUpperCase() + state.state.slice(1)).add(state.state);
      }
    }
    return [...words].sort((a, b) => b.length - a.length);
  });
  for (const text of new Set(texts)) {
    // The made-up ids go first: a state such as hot_water is also part of an id, and taking it out would leave the id's ends as stray words.
    let rest = text.replace(/\b[a-z_]+\.demo_[a-z0-9_]+\b/g, ' ');
    for (const word of data) rest = rest.split(word).join(' ');
    // Brackets nest where one translated string is placed inside another.
    for (let before = ''; before !== rest; ) {
      before = rest;
      rest = rest.replace(/⟦[^⟦⟧]*⟧/g, ' ');
    }
    for (const pattern of [...DATA, ...allow]) rest = rest.replace(pattern, ' ');
    if (/\p{L}{2,}/u.test(rest)) found.set(text, [...(found.get(text) ?? []), where]);
  }
}

async function open(query) {
  const context = await browser.newContext({ viewport: { width: 1100, height: 1000 }, locale: 'en-GB' });
  const page = await context.newPage();
  await page.goto(base + query);
  await page.waitForTimeout(1500);
  return { page, context };
}

try {
  // The dev page's entity names, titles and states.
  // State names and the error come from the dev page's stand-in for Home Assistant.
  // The heat pump stand-in's states show only at the hours they happen in the made-up history.
  const names = [/\b(Defrost|Unknown|Simulated failure|Standby|Heating|Hot water)\b/g];
  // The fake pickers' own text (the made-up entity ids, the language names, and xx, the dev page's own table, shown by its code) is data.
  // The state colour list names every state, current or not, through the stand-in's formatEntityState.
  const editorData = [...names, /\b(On|Off|Unavailable)\b/g, /\b[a-z_]+\.demo_[a-z0-9_]+\b/g, /(?<!\p{L})(English|Deutsch|Nederlands|Français|Română|Italiano|Español|Polski|xx)(?!\p{L})/gu];
  {
    const { page, context } = await open('?lang=xx&live=0');
    await page.waitForTimeout(2500);
    await scan(page, 'cards', 'chart-explorer-card', names);
    const first = '.slot:nth-of-type(1) chart-explorer-card';
    await page.locator(first + ' .with-icon').click();
    await scan(page, 'presets menu', first, names);
    await page.keyboard.press('Escape');
    for (const menu of ['custom', 'export']) {
      await page.evaluate(([sel, name]) => document.querySelector(sel)._toggleMenu(name), [first, menu]);
      await page.waitForTimeout(200);
      await scan(page, menu + ' menu', first, names);
      await page.evaluate((sel) => document.querySelector(sel)._closeMenu(), first);
    }
    await context.close();
  }
  {
    const { page, context } = await open('?lang=xx&live=0&fail=1&only=1');
    await scan(page, 'load error', 'chart-explorer-card', names);
    await context.close();
  }
  // The visual editor: every tab with its groups open, a search, the entity pages with their sections,
  // the range lists' reorder mode, the Reset all confirmation, the looks row, the pick and help buttons.
  {
    const ed = 'chart-explorer-card-editor';
    const openAll = (page) => page.evaluate(async (sel) => {
      const root = document.querySelector(sel).shadowRoot;
      for (let round = 0; round < 5; round++) {
        const closed = [...root.querySelectorAll('.group-head[aria-expanded="false"]')];
        if (!closed.length) break;
        for (const head of closed) head.click();
        await new Promise((done) => setTimeout(done, 150));
      }
    }, ed);
    const click = async (page, selector) => {
      await page.locator(`${ed} ${selector}`).first().click();
      await page.waitForTimeout(250);
    };
    const entities = [
      { entity: 'sensor.demo_flow_temperature', type: 'line' },
      { entity: 'sensor.demo_energy', type: 'bar' },
      { entity: 'sensor.demo_heat_pump_status', type: 'timeline' },
      { entity: 'binary_sensor.demo_heating', type: 'band' },
    ];
    const { page, context } = await open(`?editor=1&lang=xx&live=0&delay=50&set=${encodeURIComponent(JSON.stringify({ entities }))}`);
    for (let tab = 0; tab < 4; tab++) {
      await page.locator(`${ed} .tabs button`).nth(tab).click();
      await page.waitForTimeout(250);
      await openAll(page);
      await scan(page, `editor tab ${tab + 1}`, ed, editorData);
      // Reorder mode of the range lists, then back.
      const toggles = page.locator(`${ed} .order-toggle`);
      for (let i = 0; i < (await toggles.count()); i++) await toggles.nth(i).click();
      if (await toggles.count()) {
        await page.waitForTimeout(250);
        await scan(page, `editor tab ${tab + 1}, reorder`, ed, editorData);
        for (let i = 0; i < (await toggles.count()); i++) await toggles.nth(i).click();
      }
    }
    // The Data tab's version line, debug report and Reset all confirmation.
    await click(page, '.debug-report');
    await scan(page, 'editor debug report', ed, editorData);
    await click(page, '.debug-close');
    await click(page, '.reset-all');
    await scan(page, 'editor reset all', ed, editorData);
    await click(page, '.reset-confirm .cancel');
    for (const query of ['colour', 'stack', 'zzzz']) {
      await page.locator(`${ed} .search input`).fill(query);
      await page.waitForTimeout(300);
      await scan(page, `editor search ${query}`, ed, editorData);
    }
    await page.locator(`${ed} .search input`).fill('');
    await page.waitForTimeout(250);
    await page.locator(`${ed} .tabs button`).first().click();
    for (let row = 0; row < entities.length; row++) {
      await page.locator(`${ed} .entities .row .row-text`).nth(row).evaluate((button) => button.click());
      await page.waitForTimeout(250);
      await openAll(page);
      await scan(page, `editor entity ${entities[row].type}`, ed, editorData);
      await click(page, '.back');
    }
    await click(page, '.help-toggle:not(.pick)');
    await scan(page, 'editor help', ed, editorData);
    await click(page, '.pick');
    await scan(page, 'editor pick', ed, editorData);
    await page.keyboard.press('Escape');
    // The looks row shows for a card with only its entities.
    await page.evaluate((sel) => document.querySelector(sel).setConfig({ type: 'custom:chart-explorer-card', entities: ['sensor.demo_flow_temperature'] }), ed);
    await page.waitForTimeout(400);
    await scan(page, 'editor looks', ed, editorData);
    await context.close();
  }
  // Changed settings: the summaries, the default leads, the reset buttons' names, the reference and threshold rows.
  {
    const ed = 'chart-explorer-card-editor';
    const config = {
      entities: [
        { entity: 'sensor.demo_flow_temperature', color_thresholds: [{ value: 30, color: '#e53935' }, { value: 40, color: '#1e88e5' }], color_thresholds_blend: 20 },
        { entity: 'sensor.demo_energy', type: 'bar' },
      ],
      stacked: true,
      compare: true,
      default_range: '7d',
      show_now_button: false,
      show_download: false,
      height: 300,
      line_width: 3,
      tooltip: true,
      x_axis_grid: 'dashed',
      y_axis_grid: 'solid',
      y_axis_zero: true,
      raw_max_hours: 48,
      csv_separator: ';',
      reference_lines: [{ value: 35 }],
      y_axes: [{ id: '°C', min: 0, max: 60 }],
    };
    const { page, context } = await open(`?editor=1&lang=xx&live=0&delay=50&set=${encodeURIComponent(JSON.stringify(config))}`);
    const openAll = (sel) => page.evaluate(async (sel) => {
      const root = document.querySelector(sel).shadowRoot;
      for (let round = 0; round < 5; round++) {
        const closed = [...root.querySelectorAll('.group-head[aria-expanded="false"]')];
        if (!closed.length) break;
        for (const head of closed) head.click();
        await new Promise((done) => setTimeout(done, 150));
      }
    }, sel);
    for (let tab = 0; tab < 4; tab++) {
      await page.locator(`${ed} .tabs button`).nth(tab).click();
      await page.waitForTimeout(250);
      await openAll(ed);
      await scan(page, `editor changed, tab ${tab + 1}`, ed, editorData);
    }
    await page.locator(`${ed} .tabs button`).first().click();
    await page.locator(`${ed} .entities .row .row-text`).first().evaluate((button) => button.click());
    await page.waitForTimeout(250);
    await openAll(ed);
    await scan(page, 'editor changed, entity', ed, editorData);
    await context.close();
  }
  // A list from an attribute.
  {
    const ed = 'chart-explorer-card-editor';
    const { page, context } = await open(`?editor=1&lang=xx&live=0&delay=50&only=11`);
    const rows = page.locator(`${ed} .entities .row .row-text`);
    for (let row = 0; row < (await rows.count()); row++) {
      await rows.nth(row).evaluate((button) => button.click());
      await page.waitForTimeout(250);
      await page.evaluate(async (sel) => {
        const root = document.querySelector(sel).shadowRoot;
        for (const head of root.querySelectorAll('.group-head[aria-expanded="false"]')) head.click();
        await new Promise((done) => setTimeout(done, 250));
      }, ed);
      // The list's item keys, which the values section lists by name.
      await scan(page, `editor list entity ${row + 1}`, ed, [...editorData, /\bpv_estimate\d*\b/g]);
      await page.locator(`${ed} .back`).click();
      await page.waitForTimeout(250);
    }
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}

for (const [text, where] of found) console.log(`MISSING  ${JSON.stringify(text.slice(0, 160))}  (${[...new Set(where)].join(', ')})`);
console.log(`\n${found.size} texts outside the translations.`);
process.exit(found.size ? 1 : 0);
