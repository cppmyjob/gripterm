import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

/** Every size Windows shows on the desktop, in the taskbar and in its lists, at the usual scales of a screen. */
const SIZES = [16, 20, 24, 32, 40, 48, 64, 256];
/** The head of the file, of each entry in it, and of a picture. */
const [HEAD, ENTRY, DIB] = [6, 16, 40];

/** In the page: the drawing in one size, as bare pixels and as a small file. */
async function draw([source, side]) {
  const image = new Image(side, side);
  image.src = source;
  await image.decode();
  const canvas = new OffscreenCanvas(side, side);
  const paper = canvas.getContext('2d');
  paper.drawImage(image, 0, 0, side, side);
  const file = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer());
  return { pixels: [...paper.getImageData(0, 0, side, side).data], file: [...file] };
}

/** The oldest and best understood form of a picture in such a file: rows from the bottom, blue first, and an empty mask behind them. */
function plain(size, pixels) {
  const head = Buffer.alloc(DIB);
  head.writeUInt32LE(DIB, 0);
  head.writeInt32LE(size, 4);
  // The height counts the mask too.
  head.writeInt32LE(size * 2, 8);
  head.writeUInt16LE(1, 12);
  head.writeUInt16LE(32, 14);
  const body = Buffer.alloc(size * size * 4);
  for (let at = 0; at < pixels.length; at += 4) {
    const [red, green, blue, seen] = pixels.slice(at, at + 4);
    const row = Math.floor(at / 4 / size);
    body.set([blue, green, red, seen], ((size - 1 - row) * size * 4) + (at % (size * 4)));
  }
  return Buffer.concat([head, body, Buffer.alloc(Math.ceil(size / 32) * 4 * size)]);
}

/** The drawing the window has, as the file a shortcut needs. Run by hand in this folder when the drawing has changed. */
const [, drawing] = /<link rel="icon" href="([^"]+)">/u.exec(readFileSync('../panel/src/index.html', 'utf8'));
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage();
const pictures = [];
for (const size of SIZES) {
  const { pixels, file } = await page.evaluate(draw, [drawing, size]);
  // The largest one would take most of the package as it is. Windows reads it as a small file too.
  pictures.push(size === 256 ? Buffer.from(file) : plain(size, pixels));
}
await browser.close();

const head = Buffer.alloc(HEAD + ENTRY * SIZES.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(SIZES.length, 4);
let at = head.length;
for (const [index, size] of SIZES.entries()) {
  const entry = HEAD + ENTRY * index;
  // 256 does not fit into its place and is written as nothing.
  head.set([size % 256, size % 256], entry);
  head.writeUInt16LE(1, entry + 4);
  head.writeUInt16LE(32, entry + 6);
  head.writeUInt32LE(pictures[index].length, entry + 8);
  head.writeUInt32LE(at, entry + 12);
  at += pictures[index].length;
}
writeFileSync('gripterm.ico', Buffer.concat([head, ...pictures]));
