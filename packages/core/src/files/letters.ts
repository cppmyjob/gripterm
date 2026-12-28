/**
 * The ways to write letters that can be read here and written back: those of today
 * first, then the ones of older programs, from the west to the east.
 */
export const LETTERS = [
  'utf-8', 'utf-16le', 'utf-16be',
  'windows-1252', 'windows-1250', 'windows-1251', 'windows-1253', 'windows-1254', 'windows-1255', 'windows-1256', 'windows-1257', 'windows-1258', 'windows-874',
  'ibm866', 'koi8-r', 'koi8-u', 'iso-8859-2', 'iso-8859-5',
  'gbk', 'big5', 'shift_jis', 'euc-jp', 'euc-kr',
] as const;
export type LettersName = (typeof LETTERS)[number];

/** How the letters of a file are written on the disk. */
export interface Letters {
  readonly name: LettersName;
  /** The file begins with a mark that says so. */
  readonly marked: boolean;
  /** How most of its lines end, when it is not the plain way: for whoever has to make the file anew. */
  readonly ends?: '\r' | '\r\n';
}

/** What an old program on Windows writes in, by the language of the person. Everybody else gets the letters of Western Europe. */
const OF_A_LANGUAGE: readonly (readonly [RegExp, LettersName])[] = [
  [/^(?:be|bg|kk|ky|mk|mn|ru|sr|tt|uk)\b/iu, 'windows-1251'],
  [/^(?:bs|cs|hr|hu|pl|ro|sk|sl|sq)\b/iu, 'windows-1250'],
  [/^el\b/iu, 'windows-1253'],
  [/^(?:az|tr|uz)\b/iu, 'windows-1254'],
  [/^he\b/iu, 'windows-1255'],
  [/^(?:ar|fa|ur)\b/iu, 'windows-1256'],
  [/^(?:et|lt|lv)\b/iu, 'windows-1257'],
  [/^vi\b/iu, 'windows-1258'],
  [/^th\b/iu, 'windows-874'],
  [/^ja\b/iu, 'shift_jis'],
  [/^ko\b/iu, 'euc-kr'],
  [/^zh-(?:Hant|HK|MO|TW)\b/iu, 'big5'],
  [/^zh\b/iu, 'gbk'],
];

/** The likely letters of a file that is not written in those of today and does not say in which. */
export const likelyLetters = (locale: string): LettersName => OF_A_LANGUAGE.find(([language]) => language.test(locale))?.[1] ?? 'windows-1252';
