import { describe, expect, it } from 'vitest';
import { notForAnAgent } from './begun-by-an-agent';

const GUARDED: ReadonlySet<string> = new Set(['model', 'login']);

describe('what one agent may set another one to', () => {
  it.each(['/run-it SHOP-101', 'Read the plan. Then ask /model', '', '/models', '/tools:model', '42', '- first this'])('is any work: %j', (words) => {
    expect(notForAnAgent(words, GUARDED)).toBeNull();
  });

  it.each(['/model opus', '/login', '/MODEL', '/model\nopus'])('is no command that changes what belongs to the person: %j', (words) => {
    expect(notForAnAgent(words, GUARDED)).toMatch(/^The first words cannot begin with "\/(?:login|model|MODEL)": it changes the settings, the account or the rights of the person\. Tell them what you wanted it for\.$/u);
  });

  it('is nothing that a console would get, past the agent', () => {
    expect(notForAnAgent('!del *', GUARDED)).toBe('The first words cannot begin with "!": the agent would run them at once, without a question. Write what is to be done instead.');
  });

  it.each(['/run-it', '!dir', '$run', ' ?'])('has to begin like a sentence where nobody knows its commands: %j', (words) => {
    expect(notForAnAgent(words, undefined)).toBe('For this agent the first words have to begin with a letter or a digit.');
  });

  it.each(['go on', '\u041F\u043B\u0430\u043D', '3 files are left', ''])('and like that it does: %j', (words) => {
    expect(notForAnAgent(words, undefined)).toBeNull();
  });
});
