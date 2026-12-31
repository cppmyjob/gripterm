import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findProgram } from './find-program';

let home = '';
beforeEach(() => { home = mkdtempSync(path.join(tmpdir(), 'gripterm-find-')); });
afterEach(() => { rmSync(home, { recursive: true, force: true }); });

function put(file: string, text = ''): string {
  const full = path.join(home, file);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, text);
  chmodSync(full, 0o755);
  return full;
}
const look = async (name: string, over: Partial<Parameters<typeof findProgram>[1]> = {}): ReturnType<typeof findProgram> => await findProgram(name, { path: [path.join(home, 'one'), path.join(home, 'two')].join(path.delimiter), endings: ['.EXE', '.CMD'], ...over });

/** What npm writes beside its packages, line for line. */
const shim = (target: string): string => [
  '@ECHO off', 'GOTO start', ':find_dp0', 'SET dp0=%~dp0', 'EXIT /b', ':start', 'SETLOCAL', 'CALL :find_dp0', '',
  'IF EXIST "%dp0%\\node.exe" (', '  SET "_prog=%dp0%\\node.exe"', ') ELSE (', '  SET "_prog=node"', '  SET PATHEXT=%PATHEXT:;.JS;=;%', ')', '',
  `endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\${target}" %*`, '',
].join('\r\n');

describe('a program on this computer', () => {
  it('is taken from the first folder that has it', async () => {
    put('two/agent.exe');
    const first = put('one/agent.exe');
    expect(await look('agent')).toStrictEqual({ file: first, before: [] });
  });

  it('is not there', async () => {
    expect(await look('agent')).toBeNull();
    expect(await look('agent', { path: undefined })).toBeNull();
  });

  it('a file without an ending cannot be started on Windows, a folder nowhere', async () => {
    put('one/agent');
    mkdirSync(path.join(home, 'two/agent.exe'), { recursive: true });
    expect(await look('agent')).toBeNull();
  });

  it('needs the ending that this system asks for, and none where it asks for none', async () => {
    const file = put('one/agent');
    expect([await look('agent', { endings: ['.exe'] }), await look('agent', { endings: [''] })]).toStrictEqual([null, { file, before: [] }]);
  });

  it('a folder that is not named from the root is not looked into: it means another place for us', async () => {
    put('one/agent.exe');
    expect(await look('agent', { path: 'one' })).toBeNull();
  });
});

describe('a program that npm has installed', () => {
  it('is a script: node runs it, and no shell stands between', async () => {
    const script = put('one/node_modules/@maker/agent/bin/agent.js');
    put('one/agent.cmd', shim('node_modules\\@maker\\agent\\bin\\agent.js'));
    expect(await look('agent')).toStrictEqual({ file: process.execPath, before: [script] });
  });

  it('is a program of its own behind the same kind of file', async () => {
    const program = put('one/node_modules/@maker/agent/bin/agent.exe');
    put('one/agent.cmd', shim('node_modules\\@maker\\agent\\bin\\agent.exe'));
    expect(await look('agent')).toStrictEqual({ file: program, before: [] });
  });

  it('is not there when the file points to nothing', async () => {
    put('one/agent.cmd', shim('node_modules\\@maker\\agent\\bin\\agent.js'));
    expect(await look('agent')).toBeNull();
  });

  it('is left alone when the file is something else: a shell would have to run it', async () => {
    put('one/agent.cmd', '@echo hello\r\n');
    expect(await look('agent')).toBeNull();
  });
});
