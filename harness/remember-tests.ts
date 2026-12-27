import type { Reporter, TestModule } from 'vitest/node';
import { hashOf, inRepository, rememberRuns, type LastRun } from './memory.ts';

/** Writes down which tests are red right now. The guard of "a red test first" reads it. */
export class RememberTests implements Reporter {
  private readonly _runner: string;

  constructor(runner: string) {
    this._runner = runner;
  }

  public onTestRunEnd(modules: readonly TestModule[]): void {
    const runs: Record<string, LastRun> = {};
    for (const module of modules) {
      const file = inRepository(module.moduleId);
      if (file === null) continue;
      const red = [...module.children.allTests('failed')].map((test) => test.fullName);
      const broken = module.errors().map((error) => `cannot start: ${error.message.split('\n')[0] ?? ''}`);
      runs[file] = { red: [...broken, ...red], green: [...module.children.allTests('passed')].length, hash: hashOf(file) ?? '' };
    }
    rememberRuns(this._runner, runs);
  }
}
