import { isDark } from './colour';
import type { TerminalName } from './names';
import type { Theme } from './theme';

type Sixteen = Readonly<Record<TerminalName, string>>;
const NOTHING_ELSE = { more: {}, moreOfWindow: {} } as const;

/** The usual ones of a dark terminal. */
const USUAL: Sixteen = {
  black: '#000000', red: '#cd3131', green: '#0dbc79', yellow: '#e5e510', blue: '#2472c8', purple: '#bc3fbc', cyan: '#11a8cd', white: '#e5e5e5',
  brightBlack: '#666666', brightRed: '#f14c4c', brightGreen: '#23d18b', brightYellow: '#f5f543', brightBlue: '#3b8eea', brightPurple: '#d670d6', brightCyan: '#29b8db', brightWhite: '#e5e5e5',
};
const PLAIN: Sixteen = {
  black: '#1f1f20', red: '#e06c6c', green: '#7fc08a', yellow: '#dcb970', blue: '#78aee0', purple: '#c090d8', cyan: '#70c0c4', white: '#dcdcdc',
  brightBlack: '#8a8a8d', brightRed: '#f08a8a', brightGreen: '#98d6a2', brightYellow: '#eccd8c', brightBlue: '#96c2ec', brightPurple: '#d2aae6', brightCyan: '#8cd4d8', brightWhite: '#ffffff',
};
const ON_LIGHT: Sixteen = {
  black: '#1d2a31', red: '#b8322a', green: '#1a7f4b', yellow: '#8a6100', blue: '#1f62a8', purple: '#8a3f9c', cyan: '#147488', white: '#dfe7ea',
  brightBlack: '#5d717b', brightRed: '#c8321f', brightGreen: '#1f8f56', brightYellow: '#9a6d00', brightBlue: '#2a72bd', brightPurple: '#9a4cad', brightCyan: '#17829a', brightWhite: '#f3f6f7',
};

/** The look the window has when nobody has chosen another one. All its colours are named, so that its file gives the same window again. */
export const GRIPTERM: Theme = {
  name: 'Gripterm', background: '#10191e', foreground: '#e3ecf0', terminal: USUAL, ...NOTHING_ELSE,
  window: {
    side: '#19262e', field: '#243641', pick: '#2d424f', bar: '#2e6f8e', 'bar-hot': '#1c495f', 'on-bar': '#ffffff', ink: '#e3ecf0', dim: '#9fb4be', idle: '#b8c8d0', calls: '#ff8877', work: '#82c4e0',
    veil: '#ffffff1c', 'veil-thin': '#ffffff10', 'veil-hot': '#ffffff33', shade: '#00000099', 'shade-light': '#00000088', 'shade-deep': '#000000bb', 'shade-carried': '#000000cc',
    line: '#263741', 'line-part': '#2a3c47', 'line-column': '#30434f', edge: '#65808f', 'edge-field': '#60788a', 'edge-hold': '#6d8796',
    stage: '#3a5261', been: '#7f9aa8', way: '#87a0ad', own: '#212e35', 'own-veil': '#ffffff08', card: '#2f4350', 'card-hot': '#5a7585', 'call-edge': '#b65b50', stub: '#4b6473', bad: '#6b3a35',
    plus: '#7fc79a', minus: '#e79a93', 'git-new': '#73c991', 'git-added': '#81b88b', 'git-changed': '#e2c08d', 'git-clash': '#ff8688', 'git-ignored': '#aaaaaa',
    here: '#ffffff0d', marked: '#2e6f8e80', hit: '#e2c27a3a', 'hit-now': '#e2c27a', 'come-line': '#2f6b4a40', come: '#3f8f6260', 'gone-line': '#8a3a3433', gone: '#a5483f55',
    'c-word': '#8fc7e8', 'c-text': '#c9d98f', 'c-number': '#e2c27a', 'c-note': '#a9bec9', 'c-does': '#f0d9a8', 'c-kind': '#a9d8c2', 'c-field': '#bcd3de', file: '#d4d7d6',
  },
};
const DAY: Theme = { name: 'Day', background: '#fcfdfd', foreground: '#1d2a31', terminal: ON_LIGHT, window: { bar: '#2e6f8e' }, ...NOTHING_ELSE };
const GRAPHITE: Theme = { name: 'Graphite', background: '#1b1b1c', foreground: '#e4e4e4', terminal: PLAIN, window: { bar: '#4d5a66' }, ...NOTHING_ELSE };
const CONTRAST: Theme = {
  name: 'High contrast', background: '#000000', foreground: '#ffffff', terminal: { ...PLAIN, black: '#000000' }, ...NOTHING_ELSE,
  window: { bar: '#0b5a8f', side: '#0c0c0c', field: '#1c1c1c', pick: '#123a55', line: '#565656', edge: '#a8a8a8' },
};
/** Those that are there from the beginning, by the names under which the choice is written down. */
export const READY = { gripterm: GRIPTERM, day: DAY, graphite: GRAPHITE, contrast: CONTRAST } as const;
export type ReadyName = keyof typeof READY;
export const isReady = (name: string): name is ReadyName => Object.hasOwn(READY, name);

/** What a program in a terminal can name, and the theme does not say. */
export const sixteenOf = ({ background, terminal }: Theme): Sixteen => ({ ...(isDark(background) ? USUAL : ON_LIGHT), ...terminal });
