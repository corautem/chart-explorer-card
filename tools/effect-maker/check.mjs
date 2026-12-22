// Opens the built page from disk, as a reader would, and makes an effect from fixture.svg: node tools/effect-maker/check.mjs
// Run npm run build:maker first. Pictures go to dev-output/effect-maker-shots/.
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const shots = here('../../dev-output/effect-maker-shots/');
mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 1200, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] });
const page = await context.newPage();
const problems = [];
const check = (ok, what) => (ok ? console.log('ok   ' + what) : (problems.push(what), console.log('FAIL ' + what)));
const errors = [];
const requests = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
page.on('request', (request) => request.url().startsWith('file:') || request.url().startsWith('data:') || request.url().startsWith('blob:') || requests.push(request.url()));

const text = () => page.locator('#text').inputValue();
// What the effects canvas holds, as a count of painted pixels.
const painted = () =>
  page.evaluate(() => {
    const canvas = document.querySelector('#stage .effects');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]) count++;
    return count;
  });

await page.goto('file://' + here('../../dev-output/effect-maker/effect-maker.html'));
check((await text()) === '', 'no text before a rider has a drawing');
check((await page.locator('#problem').textContent()).includes('has no drawing yet'), 'the page says what is missing');

await page.locator('#sprite-file').focus();
check(await page.evaluate(() => document.activeElement?.id === 'sprite-file'), 'the file button is reached with the keyboard');
await page.locator('#sprite-file').setInputFiles(here('./fixture.svg'));
await page.waitForFunction(() => document.querySelector('#text').value !== '');
const boat = JSON.parse(await text());
check(boat.kind === 'rider' && boat.sprite.height === 32 && boat.sprite.shapes.length === 6, 'the drawing became a sprite 32 high with its 6 shapes');
check(boat.sprite.shapes[1].fill === '#8b4513' && boat.sprite.shapes[4].fill === '#ffd700', 'colour names became hex colours');
check((await page.locator('.note').allTextContents()).some((note) => note.includes('1 text')), 'the text element is named as left out');
await page.waitForTimeout(3500);
check((await painted()) > 200, 'the rider is drawn over the chart');
await page.screenshot({ path: shots + 'rider.png', fullPage: true });

const beforeLarge = await text();
await page.locator('#sprite-file').setInputFiles({ name: 'large.svg', mimeType: 'image/svg+xml', buffer: Buffer.alloc(5_000_001, ' ') });
await page.waitForFunction(() => [...document.querySelectorAll('.note')].some((note) => note.textContent.includes('larger than 5 MB')));
check((await text()) === beforeLarge, 'a file over 5 MB is refused in words, and the drawing stays');

await page.getByRole('button', { name: 'Remove' }).first().click();
check((await text()) === '', 'Remove takes the drawing away');
await page.evaluate(async (svg) => {
  const data = new DataTransfer();
  data.items.add(new File([svg], 'boat.svg', { type: 'image/svg+xml' }));
  document.querySelector('h1').dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
}, (await import('node:fs')).readFileSync(here('./fixture.svg'), 'utf8'));
await page.waitForFunction(() => document.querySelector('#text').value !== '');
check(JSON.parse(await text()).sprite.shapes.length === 6, 'a file dropped on the page becomes the drawing');


// Picking in the picture, deleting, joining, undo and the detail slider.
const whole = await text();
await page.locator('.drawing svg path.shape').nth(1).click();
check((await page.locator('.chosen strong').textContent()) === '1 picked' && (await page.locator('.shapes li.on').count()) === 1, 'a click on a shape in the picture picks it');
await page.locator('#sprite-cut').click();
check(JSON.parse(await text()).sprite.shapes.length === 5, 'Delete takes the picked shape out');
await page.locator('.undo').first().click();
check((await text()) === whole, 'Undo brings it back');
await page.locator('.redo').first().click();
check(JSON.parse(await text()).sprite.shapes.length === 5, 'Redo takes it out again');
await page.keyboard.press('Control+z');
check((await text()) === whole, 'Ctrl+Z undoes as well');
await page.locator('.shapes input[type=checkbox]').nth(0).check();
await page.locator('.shapes input[type=checkbox]').nth(1).check();
await page.locator('#sprite-join').click();
const joinedUp = JSON.parse(await text()).sprite.shapes;
check(joinedUp.length === 5 && joinedUp[0].d === boat.sprite.shapes[0].d + boat.sprite.shapes[1].d, 'two picked shapes are joined into one');
await page.keyboard.press('Control+z');
await page.locator('.chip').first().click();
check((await page.locator('.shapes li.on').count()) >= 1, 'a colour picks the shapes that have it');
await page.keyboard.press('Escape');
check((await page.locator('.shapes li.on').count()) === 0, 'Escape picks none');

const high = () => page.locator('.drawing svg').first().evaluate((picture) => picture.getBoundingClientRect().height);
await page.locator('#sprite-in').click();
await page.locator('#sprite-in').click();
check((await high()) === 880 && (await page.locator('.view').first().evaluate((view) => view.scrollHeight > view.clientHeight && view.clientWidth <= view.parentElement.clientWidth)), 'Larger shows the picture four times the size, inside a box that scrolls');
await page.locator('.drawing svg path.shape').nth(0).scrollIntoViewIfNeeded();
await page.locator('.drawing svg path.shape').nth(0).click();
check((await page.locator('.shapes li.on').count()) === 1, 'a shape is picked in the larger picture');
await page.screenshot({ path: shots + 'zoom.png', fullPage: true });
await page.keyboard.press('Escape');
await page.getByRole('button', { name: 'Normal size' }).first().click();
check((await high()) === 220, 'Normal size brings it back');

// A drawing with far more corners than the card takes.
const wobbly = '<svg xmlns="http://www.w3.org/2000/svg"><path fill="#cc3333" d="M' + Array.from({ length: 700 }, (_, i) => (50 + (40 + (i % 2)) * Math.cos(i / 111.4)).toFixed(2) + ' ' + (50 + (40 + (i % 2)) * Math.sin(i / 111.4)).toFixed(2)).join('L') + 'Z"/></svg>';
const drop = (selector, svg) =>
  page.evaluate(
    async ([selector, svg]) => {
      const data = new DataTransfer();
      data.items.add(new File([svg], 'drawing.svg', { type: 'image/svg+xml' }));
      document.querySelector(selector).dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
    },
    [selector, svg],
  );
await drop('h1', wobbly);
await page.waitForSelector('#sprite-fit');
check((await page.locator('#sprite-detail').inputValue()) === '0' && (await page.locator('.drawing svg path.shape').first().getAttribute('d')).includes('.'), 'a drawing over the limit is opened whole, with nothing taken out or rounded');
check((await text()) === '' && (await page.locator('#problem').textContent()).includes('slider') && (await page.locator('.over').count()) === 1, 'the page says it is too much for the card and names the slider');
await page.locator('#sprite-fit').click();
const fitted = JSON.parse(await text());
check(fitted.sprite.shapes[0].d.length <= 2000 && fitted.sprite.shapes[0].d.endsWith('Z') && (await page.locator('.over').count()) === 0 && (await page.locator('.fits').count()) === 1, 'the fit button takes out enough detail for the card');
await page.locator('#sprite-detail').fill('100');
const least = JSON.parse(await text()).sprite.shapes[0].d.length;
check(least < fitted.sprite.shapes[0].d.length && (await page.locator('path.before').count()) === 1, 'the slider takes out more, and the picture shows the drawing as it was');
await page.screenshot({ path: shots + 'detail.png', fullPage: true });
await drop('h1', '<svg xmlns="http://www.w3.org/2000/svg"><defs><style>.a{fill:#00aa00}.b{fill:none;stroke:rgb(0,0,255)}</style></defs><rect class="a" width="10" height="10"/><path class="b" fill="red" d="M0 0L10 10"/></svg>');
await page.waitForFunction(() => document.querySelector('#text').value.includes('#00aa00'));
const classed = JSON.parse(await text()).sprite.shapes;
check(classed[0].fill === '#00aa00' && classed[1].stroke === '#0000ff' && !classed[1].fill && !(await page.locator('.note').allTextContents()).some((note) => note.includes('style sheet')), "colours from the file's style sheet are read");
// A selector with a namespace prefix cannot be run on the file; the rule is passed over and the file still opens.
await drop('h1', '<svg xmlns="http://www.w3.org/2000/svg"><style>@namespace s url(http://www.w3.org/2000/svg); s|rect{fill:#aa0000}.a{fill:#00aa00}</style><rect class="a" width="10" height="10"/><circle cx="4" cy="4" r="3" fill="#123456"/></svg>');
await page.waitForFunction(() => document.querySelector('#text').value.includes('#123456'));
check(JSON.parse(await text()).sprite.shapes[0].fill === '#00aa00' && (await page.locator('.note').allTextContents()).some((note) => note.startsWith('One rule')), 'a style rule that cannot be read is named, and the rest of the file opens');
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z');
// Back to the boat: the wobbly drawing, the fit and the slider move.
for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z');
check((await text()) === whole, 'three steps back the boat is as it was');

await page.locator('#words').fill('Ahoy');
await page.locator('#id').fill('paper boat');
check((await text()) === '' && (await page.locator('#problem').textContent()).startsWith('Id:'), 'a wrong id empties the text and is explained');
await page.locator('#id').fill('paper-boat');
await page.locator('#add-days').click();
const worded = JSON.parse(await text());
check(worded.words === 'Ahoy' && worded.id === 'paper-boat' && worded.dates[0] === '12-24', 'words, id and days reach the text');
await page.waitForTimeout(500);
check(await page.locator('#stage .effects').evaluate((canvas) => canvas.classList.contains('front')), 'with words the effect plays in front, as in the card');
check((await page.locator('#layer option').first().textContent()).endsWith('in front'), 'the list says what the card would decide');
await page.locator('#layer').selectOption('behind');
check(JSON.parse(await text()).layer === 'behind', 'the place chosen reaches the text');
await page.waitForTimeout(500);
check(await page.locator('#stage .effects').evaluate((canvas) => !canvas.classList.contains('front')), 'set to play behind, the effect does, words or not');
await page.locator('#layer').selectOption('');
check(!('layer' in JSON.parse(await text())), 'left to the card, the text names no place');

await page.locator('#copy').click();
await page.waitForFunction(() => document.querySelector('#done').textContent !== '');
check((await page.locator('#done').textContent()) === 'Copied.' && (await page.evaluate(() => navigator.clipboard.readText())) === (await text()), 'Copy puts the text on the clipboard');

await page.getByRole('tab', { name: /leaves behind/ }).click();
await page.locator('#drop-file').setInputFiles({ name: 'left.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10" fill="#ff0000"/></svg>') });
await page.waitForFunction(() => document.querySelector('#text').value.includes('"drop"'));
check((await page.getByRole('tab', { name: /leaves behind/ }).textContent()).includes('✓'), 'the second tab takes a drawing and shows a tick');
await page.locator('.drawing svg path.shape').first().click();
await page.getByRole('tab', { name: /The rider/ }).click();
await page.keyboard.press('Delete');
check(JSON.parse(await text()).drop !== undefined, 'the Delete key leaves the drawing that is out of sight alone');
await page.keyboard.press('Control+z');
check((await page.getByRole('tab', { name: /leaves behind/ }).getAttribute('aria-selected')) === 'true' && !(await text()).includes('"drop"'), 'a step back shows the drawing it changed');
await page.keyboard.press('Control+y');

const built = readFileSync(here('../../dev-output/effect-maker/effect-maker.html'), 'utf8').split('-->')[0];
check(built.includes('GNU General Public License') && built.includes('Google LLC') && built.includes('Redistribution'), 'the file carries its licence notice and Lit\'s');

await page.locator('#bursts').check();
await page.locator('#dark').check();
const bursts = JSON.parse(await text());
check(bursts.kind === 'bursts' && bursts.colors.length === 3 && bursts.sprite === undefined, 'bursts carry colours and no drawing');
await page.waitForTimeout(5000);
check((await painted()) > 200, 'the bursts are drawn');
await page.waitForTimeout(30000);
check((await painted()) > 200, 'the effect is still playing 35 seconds on');
await page.screenshot({ path: shots + 'bursts-dark.png', fullPage: true });

await page.locator('summary').click();
await page.getByRole('button', { name: 'Santa' }).click();
const santa = JSON.parse(await text());
check(santa.id === 'my-santa' && santa.words === 'Merry Christmas' && santa.drop, "the card's own Santa opens under an id of its own");

check(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
check(requests.length === 0, 'no request left the page' + (requests.length ? ': ' + requests.length : ''));
await browser.close();
console.log(problems.length ? problems.length + ' failed' : 'all passed');
process.exit(problems.length ? 1 : 0);
