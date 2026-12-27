import { describe, expect, it } from 'vitest';
import { releases, wrongAddress } from './package.ts';

const HERE = 'https://github.com/cppmyjob/gripterm';

describe('a push releases a version', () => {
  it.each([
    ['when it changes the number', '0.1.0', '0.1.1', true],
    ['when it goes back too: npm decides whether that number is free', '0.2.0', '0.1.9', true],
    ['not when the number is the same', '0.1.0', '0.1.0', false],
    ['not when nobody knows what was there before: a branch that is new', null, '0.1.0', false],
  ])('%s', (_what, before, now, yes) => {
    expect(releases(before, now)).toBe(yes);
  });
});

describe('the address in the package', () => {
  it('is the one of the repository that builds it, letter by letter', () => {
    expect(wrongAddress('git+https://github.com/cppmyjob/gripterm.git', HERE)).toBeNull();
  });

  it.each(['git+https://github.com/Cppmyjob/gripterm.git', 'https://github.com/cppmyjob/gripterm', undefined])('%s: npm would not take a version from here', (address) => {
    expect(wrongAddress(address, HERE)).toContain('git+https://github.com/cppmyjob/gripterm.git');
  });
});
