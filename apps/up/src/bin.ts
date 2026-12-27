#!/usr/bin/env node
import { tooOld } from './node-version';

const FIRST_OF_OURS = 2;

const why = tooOld(process.versions.node);
if (why === null) {
  // Read only now. An old Node falls over the first word it does not know, and nobody understands what it says then.
  const { main } = await import('./main');
  process.exit(await main(process.argv.slice(FIRST_OF_OURS)));
} else {
  process.stderr.write(`${why}\n`);
  process.exit(1);
}
