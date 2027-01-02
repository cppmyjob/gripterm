import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { WINDOW_NAMES } from '../packages/core/src/look/names.ts';

const PAGE = path.resolve(import.meta.dirname, '../apps/panel/src');
/** A theme says them, and the program puts them into the page. The icons of files have those of their makers, and the picture of the window is the same however that looks. */
const ALLOWED: ReadonlySet<string> = new Set(['app/files/seti-table.ts', 'index.html']);
/** Also in a picture that stands in a line of text. */
const COLOUR = /(?:(?<=[\s:,('"`=])#|%23)(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})(?![\w-])/giu;

const files = readdirSync(PAGE, { recursive: true, encoding: 'utf8' }).map((file) => file.replaceAll('\\', '/')).filter((file) => /\.(?:css|html|ts)$/u.test(file) && !/\.test\.ts$|\/testing\//u.test(file));
const textOf = (file: string): string => readFileSync(path.join(PAGE, file), 'utf8');

it('no part of the page writes a colour down: it calls it by its name', () => {
  expect(files.length).toBeGreaterThan(100);
  expect(files.filter((file) => !ALLOWED.has(file)).flatMap((file) => [...textOf(file).matchAll(COLOUR)].map(([colour]) => `${file}: ${colour}`))).toStrictEqual([]);
});

it('and every name that is called is there', () => {
  const all = files.map(textOf).join('\n');
  const there = new Set(['base', ...WINDOW_NAMES, ...[...all.matchAll(/--([\w-]+)(?=\s*:|[\]'.])/gu)].map(([, name]) => name)]);
  expect([...new Set([...all.matchAll(/var\(--([\w-]+)/gu)].map(([, name]) => name))].filter((name) => !there.has(name))).toStrictEqual([]);
});
