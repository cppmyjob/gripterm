import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NotNow } from '@gripterm/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FullEnv } from '../programs/environment';
import type { Login } from '../system/tortoise';
import { NOBODY, at, closeShops, copy, openShops, others, set, standsAt } from '../testing/shops';
import { AboutServers } from './about-servers';
import { Git } from './git';
import { settingsOf } from './servers';
import { type End, ToServer } from './to-server';
import { type Way, throughEach } from './ways';

const NOT_IN = 'Permission denied (publickey).\nfatal: Could not read from remote repository.';
const HINT = 'In a terminal git can ask you for what is missing: git fetch origin main';
const PLINK: Login = { program: 'C:\\Program Files\\TortoiseGit\\bin\\TortoiseGitPlink.exe', asks: 'C:\\asks.exe' };
const gitFor = (env: FullEnv): Git => new Git({ find: async () => await Promise.resolve('git'), env });

beforeAll(openShops);
afterAll(closeShops);

/** Which ways are gone when git hears these words each time, and what is said in the end. */
async function goes(folder: string, words: string, over: { readonly login?: Login; readonly env?: FullEnv; readonly server?: string; readonly what?: 'push' } = {}): Promise<{ readonly ways: readonly Way[]; readonly answer: NotNow | string }> {
  const [ways, env]: [Way[], FullEnv] = [[], { ...NOBODY, ...over.env }];
  const world = { git: gitFor(env), env, login: async (): Promise<Login | null> => await Promise.resolve(over.login ?? null) };
  const settings = await settingsOf(world.git, at(folder));
  if ('refused' in settings) throw new Error(settings.refused);
  const { answer } = await throughEach(world, { root: at(folder), server: over.server ?? 'origin', branch: 'main', what: over.what ?? 'fetch', settings }, async (way) => { ways.push(way); return await Promise.resolve({ refused: words }); });
  return { ways, answer };
}
/** The command a way tells git to log in with, and what kind of program that is. */
const command = (way: Way | undefined): readonly (string | undefined)[] => [way?.env.GIT_SSH_COMMAND, way?.env.GIT_SSH_VARIANT];
/** A shop whose server is reached by a program that logs in. */
function overSsh(name: string, ...core: readonly string[]): void {
  copy(name);
  const config = at(`${name}/.git/config`);
  writeFileSync(config, readFileSync(config, 'utf8').replace(/url = .*/u, `url = git@example.com:${at(`${name}-server`).replaceAll('\\', '/')}`));
  if (core.length > 0) set(name, 'core', ...core);
}

describe('the way git goes by itself', () => {
  it('OpenSSH is told to ask nobody: it would wait for an answer in a console that is not there', async () => {
    overSsh('plain');
    expect(command((await goes('plain', 'no')).ways[0])).toStrictEqual(['ssh -o BatchMode=yes', 'ssh']);
  });

  it('what is written down counts, before that what the person has set for the moment, and a whole command before a program', async () => {
    overSsh('written', 'sshCommand = \\"C:/my tools/ssh.exe\\" -i key');
    expect(command((await goes('written', 'no')).ways[0])[0]).toBe('"C:/my tools/ssh.exe" -i key -o BatchMode=yes');
    expect(command((await goes('written', 'no', { env: { GIT_SSH: 'C:\\other\\ssh.exe' } })).ways[0])[0]).toBe('"C:/my tools/ssh.exe" -i key -o BatchMode=yes');
    expect(command((await goes('written', 'no', { env: { GIT_SSH_COMMAND: 'ssh -4' } })).ways[0])[0]).toBe('ssh -4 -o BatchMode=yes');
    overSsh('program');
    expect(command((await goes('program', 'no', { env: { GIT_SSH: 'C:\\other\\ssh.exe' } })).ways[0])[0]).toBe('"C:/other/ssh.exe" -o BatchMode=yes');
  });

  it.each(["'C:/my tools/TortoiseGitPlink.exe' -i key.ppk", 'my-own-way.sh'])('a program that speaks to the person itself is called as they have written it: %s', async (written) => {
    overSsh(`own ${written.length}`);
    expect(command((await goes(`own ${written.length}`, 'no', { env: { GIT_SSH_COMMAND: written } })).ways[0])).toStrictEqual([written, undefined]);
  });
});

describe('when nobody lets git in', () => {
  it('the way of TortoiseGit is tried, with the key that is written down for it', async () => {
    overSsh('key');
    set('key', 'remote "origin"', 'puttykeyfile = C:\\\\my $keys\\\\shop.ppk');
    const { ways, answer } = await goes('key', NOT_IN, { login: PLINK });
    expect(ways.map(({ whose }) => whose)).toStrictEqual(['git', 'TortoiseGit']);
    expect(command(ways[1])).toStrictEqual(['"C:/Program Files/TortoiseGit/bin/TortoiseGitPlink.exe" -i "C:/my \\$keys/shop.ppk"', 'tortoiseplink']);
    // The words of both, and what the person can do.
    expect(answer).toStrictEqual({ refused: `git: ${NOT_IN}\nTortoiseGit: ${NOT_IN}\n${HINT}` });
  });

  it('without a key of its own too, and an OpenSSH of TortoiseGit may ask in a window', async () => {
    overSsh('keyless');
    expect(command((await goes('keyless', NOT_IN, { login: PLINK })).ways[1])).toStrictEqual(['"C:/Program Files/TortoiseGit/bin/TortoiseGitPlink.exe"', 'tortoiseplink']);
    const { ways } = await goes('keyless', NOT_IN, { login: { program: 'C:\\Windows\\ssh.exe', asks: 'C:\\asks.exe' }, env: { DISPLAY: '' } });
    expect(ways[1]?.env).toMatchObject({ GIT_SSH_COMMAND: '"C:/Windows/ssh.exe"', GIT_SSH_VARIANT: 'ssh', SSH_ASKPASS: 'C:\\asks.exe', SSH_ASKPASS_REQUIRE: 'force' });
  });

  it('what is sent may go to another address, and that one counts', async () => {
    copy('pushed');
    set('pushed', 'remote "origin"', 'pushurl = git@example.com:shop.git');
    expect((await goes('pushed', NOT_IN, { login: PLINK })).ways).toHaveLength(1);
    const { ways, answer } = await goes('pushed', NOT_IN, { login: PLINK, what: 'push' });
    expect([ways.length, answer]).toStrictEqual([2, { refused: expect.stringMatching(/: git push origin main$/u) as string }]);
  });

  it.each<[string, string, Login | undefined, string]>([
    ['the network is gone', `ssh: Could not resolve hostname example.com: Name or service not known\n${NOT_IN}`, PLINK, 'origin'],
    ['nobody answers there', `ssh: connect to host example.com port 22: Connection refused\n${NOT_IN}`, PLINK, 'origin'],
    ['there is no TortoiseGit', NOT_IN, undefined, 'origin'],
    ['the server is a folder', NOT_IN, PLINK, 'folder'],
    ['the server has no such name', NOT_IN, PLINK, 'nobody'],
  ])('no other key is tried when %s', async (why, words, login, server) => {
    overSsh(why);
    set(why, 'remote "folder"', 'url = C:/shops/server');
    const { ways, answer } = await goes(why, words, { ...login === undefined ? {} : { login }, server });
    expect([ways.length, answer]).toStrictEqual([1, { refused: `${words}\n${HINT.replace('origin', server)}` }]);
  });

  it('another refusal is no question of who somebody is', async () => {
    overSsh('refused');
    const { ways, answer } = await goes('refused', 'error: failed to push some refs', { login: PLINK });
    expect([ways.length, answer]).toStrictEqual([1, { refused: 'error: failed to push some refs' }]);
  });
});

describe('with a real git', () => {
  const ask = async (folder: string, login: Login | null): Promise<End> => await new ToServer({ git: gitFor(NOBODY), env: NOBODY, login: async () => await Promise.resolve(login) })
    .check({ root: at(folder), shown: standsAt(folder) as { branch: string; head: string }, about: new AboutServers(), stop: new AbortController().signal, hears: () => undefined }, ['origin']);

  it('the first way refuses, and the second one leads in', async () => {
    mkdirSync(at('tools'));
    // Each writes down how it was called. The server lies beside.
    const put = (name: string, then: string): string => { writeFileSync(at(`tools/${name}`), `#!/bin/sh\necho "${name} $*" >> '${at('tools/calls').replaceAll('\\', '/')}'\n${then}\n`); return at(`tools/${name}`); };
    overSsh('ways', `sshCommand = \\"${put('ssh', 'echo "Permission denied (publickey)." >&2; exit 255').replaceAll('\\', '/')}\\"`);
    set('ways', 'remote "origin"', 'puttykeyfile = shop.ppk');
    others('ways', 'main', 'theirs');
    expect(await ask('ways', { program: put('TortoiseGitPlink', 'for last; do :; done; exec sh -c "$last"'), asks: '' })).toStrictEqual({ state: 'done', words: '1 commit on origin/main is not here yet.' });
    expect(readFileSync(at('tools/calls'), 'utf8').trim().split('\n')).toStrictEqual([expect.stringMatching(/^ssh -o BatchMode=yes .*git@example\.com git-upload-pack/u), expect.stringMatching(/^TortoiseGitPlink -i shop\.ppk -batch .*git@example\.com git-upload-pack/u)]);
  });

  describe('and a server of the web', () => {
    let web: Server;
    beforeAll(async () => {
      web = createServer((_request, response) => { response.writeHead(401, { 'WWW-Authenticate': 'Basic realm="shop"' }).end(); });
      await new Promise<void>((resolve) => { web.listen(0, '127.0.0.1', resolve); });
    });
    afterAll(() => { web.close(); });

    it.each([['', /^origin: fatal: could not read Username for 'http:\/\/127\.0\.0\.1:\d+': terminal prompts disabled\nIn a terminal git can ask you/u], ['ann:secret@', /^origin: (?:remote: .*\n)?fatal: Authentication failed for 'http:\/\/127\.0\.0\.1:\d+\/shop\.git\/'\nIn a terminal/iu]])('a password that is missing is no reason to wait, and one in the address is not shown: "%s"', async (who, words) => {
      const name = `web ${who.length}`;
      copy(name);
      set(name, 'credential', 'helper =');
      const config = at(`${name}/.git/config`);
      writeFileSync(config, readFileSync(config, 'utf8').replace(/url = .*/u, `url = http://${who}127.0.0.1:${(web.address() as AddressInfo).port}/shop.git`));
      expect(await ask(name, PLINK)).toStrictEqual({ state: 'failed', words: expect.stringMatching(words) as string });
    });
  });
});
