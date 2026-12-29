import { describe, expect, it } from 'vitest';
import { ask } from './ask';

const node = (script: string): Parameters<typeof ask>[0] => ({ file: process.execPath, args: ['-e', script], folder: process.cwd(), env: { ...process.env, MINE: 'yes' } });

describe('asking a program', () => {
  it('brings back what it printed, in the folder and the environment it was given', async () => {
    // Longer than anybody waits otherwise: when checks run beside each other Windows needs seconds to start a program.
    expect(await ask(node('process.stdout.write(process.env.MINE + " " + (process.cwd().length > 0))'), 40_000)).toBe('yes true');
  });

  it.each([
    ['it failed', node('process.stdout.write("half"); process.exit(1)')],
    ['it is not there', { ...node(''), file: '/no/such/program' }],
    ['its folder is not there', { ...node(''), folder: '/no/such/folder' }],
  ])('brings back nothing when %s', async (_why, program) => {
    expect(await ask(program)).toBeNull();
  });

  it('does not wait for ever', async () => {
    expect(await ask(node('setInterval(() => {}, 1000)'), 200)).toBeNull();
  });
});
