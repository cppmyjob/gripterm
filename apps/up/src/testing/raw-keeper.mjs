import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

/** The keeper of a terminal as it stands here, and not built. Node reads its language, and wants to hear the whole name of every file. */
registerHooks({
  resolve: (name, context, next) => {
    if (!/^\.{1,2}\//u.test(name) || context.parentURL === undefined) return next(name, context);
    const file = [`${name}.ts`, `${name}/index.ts`].find((one) => existsSync(fileURLToPath(new URL(one, context.parentURL))));
    return next(file ?? name, context);
  },
});
await import('../keeper.ts');
