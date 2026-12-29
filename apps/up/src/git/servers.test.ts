import { describe, expect, it } from 'vitest';
import { follows, serversFor, settingsIn } from './servers';

const settings = (...lines: readonly string[]): ReturnType<typeof settingsIn> => settingsIn(lines.map((line) => `${line.replace(' ', '\n')}\0`).join(''));
const ONE = 'remote.origin.url git@example.com:shop.git';
const TWO = [ONE, 'remote.mine.url https://example.com/ann/shop.git'];

it('settings are read by their names, and some have several values', () => {
  expect([...settings('branch.a.b.remote origin', 'remote.origin.url one', 'remote.origin.url two\nlines')]).toStrictEqual([['branch.a.b.remote', ['origin']], ['remote.origin.url', ['one', 'two\nlines']], ['', ['']]]);
});

it.each<[string, readonly string[], boolean]>([
  ['every branch', ['+refs/heads/*:refs/remotes/origin/*'], true],
  ['this one alone', ['+refs/heads/fix/limit:refs/remotes/origin/fix/limit'], true],
  ['some, and it is among them', ['+refs/heads/main:refs/remotes/origin/main', 'refs/heads/fix/*:refs/remotes/origin/fix/*'], true],
  ['only another one, as a copy that was made with `--depth`', ['+refs/heads/main:refs/remotes/origin/main'], false],
  ['every branch by a name of its own', ['+refs/heads/*:refs/remotes/up/*'], false],
  ['this one by a name of its own', ['refs/heads/fix/limit:refs/remotes/up/limit'], false],
  ['nothing', [], false],
])('a copy that follows %s', (_what, lines, isFollowed) => {
  expect(follows('origin', 'fix/limit', settings(...lines.map((line) => `remote.origin.fetch ${line}`)))).toBe(isFollowed);
});

describe('the servers git itself would take', () => {
  it.each<[string, readonly string[], string | null, string | null]>([
    ['there is none', [], null, null],
    ['the only one, whatever its name is', ['remote.shared.url x', 'branch.main.merge refs/heads/main'], 'shared', 'shared'],
    ['of several the usual one, when nobody has said anything', ['remote.mine.url x', ONE], 'origin', 'origin'],
    ['of several that have other names the first one', ['remote.mine.url x', 'remote.shared.url y'], 'mine', 'mine'],
    ['the one the branch is linked with', [...TWO, 'branch.main.remote mine'], 'mine', 'mine'],
    ['another one to send to, for every branch', [...TWO, 'branch.main.remote origin', 'remote.pushdefault mine'], 'mine', 'origin'],
    ['or for this one', [...TWO, 'remote.pushdefault mine', 'branch.main.pushremote origin'], 'origin', 'origin'],
    ['not a branch of this folder, and not a server that is gone', [...TWO, 'branch.main.remote .', 'remote.pushdefault lost'], 'origin', 'origin'],
    ['an address without a name: that is where git goes', [...TWO, 'branch.main.remote https://example.com/fork/shop.git'], 'https://example.com/fork/shop.git', 'https://example.com/fork/shop.git'],
    ['of several values the last one', [...TWO, 'branch.main.remote origin', 'branch.main.remote mine'], 'mine', 'mine'],
    ['what is said of another branch does not count', [...TWO, 'branch.other.remote mine'], 'origin', 'origin'],
  ])('%s', (_what, lines, push, pull) => {
    expect(serversFor('main', settings(...lines))).toMatchObject({ push, pull });
  });

  it('what the person has chosen goes before all of that, as long as it is there', () => {
    const lines = settings(...TWO, 'branch.main.remote origin');
    expect(serversFor('main', lines, { push: 'mine' })).toMatchObject({ push: 'mine', pull: 'origin' });
    expect(serversFor('main', lines, { push: 'lost', pull: 'mine' })).toMatchObject({ push: 'origin', pull: 'mine' });
  });

  it('all of them are named', () => {
    expect(serversFor('main', settings(...TWO, 'remote.origin.fetch +refs/heads/*:refs/remotes/origin/*', 'remote.a.b.url z')).all).toStrictEqual(['origin', 'mine', 'a.b']);
  });
});
