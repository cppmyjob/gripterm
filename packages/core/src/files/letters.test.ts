import { expect, it } from 'vitest';
import { LETTERS, likelyLetters } from './letters';

it.each([
  ['ru-RU', 'windows-1251'], ['uk', 'windows-1251'], ['pl-PL', 'windows-1250'], ['ja-JP', 'shift_jis'], ['zh-CN', 'gbk'], ['zh-TW', 'big5'], ['zh-Hant-HK', 'big5'],
  ['de-DE', 'windows-1252'], ['en-US', 'windows-1252'],
  // Its short word begins like that of another language.
  ['bem', 'windows-1252'],
])('an old file of somebody who speaks %s is likely to be written in %s', (locale, letters) => {
  expect(likelyLetters(locale)).toBe(letters);
});

it('whatever is likely can be chosen too', () => {
  expect(['ru', 'pl', 'el', 'tr', 'he', 'ar', 'lt', 'vi', 'th', 'ja', 'ko', 'zh-TW', 'zh', 'fr'].filter((language) => !LETTERS.includes(likelyLetters(language)))).toStrictEqual([]);
});
