import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

const PAGE = path.resolve(import.meta.dirname, '../apps/panel/src');
/** All colours stand in one file. The icons of files have those of their makers, and the picture of the window is the same however that looks. */
const ALLOWED: ReadonlySet<string> = new Set(['app/files/seti-table.ts', 'index.html', 'styles.css']);
/** What draws for a terminal: that knows no names. */
const LOOK = 'app/look/';
/** Also in a picture that stands in a line of text. */
const COLOUR = /(?:(?<=[\s:,('"`=])#|%23)(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})(?![\w-])/giu;

const files = readdirSync(PAGE, { recursive: true, encoding: 'utf8' }).map((file) => file.replaceAll('\\', '/')).filter((file) => /\.(?:css|html|ts)$/u.test(file) && !/\.test\.ts$|\/testing\//u.test(file));
const textOf = (file: string): string => readFileSync(path.join(PAGE, file), 'utf8');

it('no part of the page writes a colour down: it calls it by its name', () => {
  expect(files.length).toBeGreaterThan(100);
  expect(files.filter((file) => !ALLOWED.has(file) && !file.startsWith(LOOK)).flatMap((file) => [...textOf(file).matchAll(COLOUR)].map(([colour]) => `${file}: ${colour}`))).toStrictEqual([]);
});

it('and every name that is called is there', () => {
  const all = files.map(textOf).join('\n');
  const there = new Set([...all.matchAll(/--([\w-]+)(?=\s*:|[\]'.])/gu)].map(([, name]) => name));
  expect([...new Set([...all.matchAll(/var\(--([\w-]+)/gu)].map(([, name]) => name))].filter((name) => !there.has(name))).toStrictEqual([]);
});
