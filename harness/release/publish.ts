/** What npm hands out under this name. */
interface Known {
  readonly versions: Readonly<Partial<Record<string, { readonly dist: { readonly integrity: string } }>>>;
}

interface Built {
  readonly name: string;
  readonly version: string;
  /** The hash of the file, as npm writes it. */
  readonly integrity: string;
}

export interface World {
  /** Null when npm has never heard of the package. */
  readonly known: () => Promise<Known | null>;
  readonly give: (file: string) => Promise<{ readonly ok: boolean; readonly said: string }>;
  readonly pause: (ms: number) => Promise<void>;
  readonly say: (line: string) => void;
}

/** npm looks at a new version before it hands it out. Mostly that takes five minutes. */
const LONGEST_MS = 3_600_000;
const LOOK_EVERY_MS = 30_000;
/** It has this number already, or is still looking at it. */
const IS_THERE = /E409|EPUBLISHCONFLICT|cannot publish over/iu;

/** Gives the file to npm and waits until everybody can install it. Answers with what went wrong and what to do, or with null. */
export async function publish({ name, version, integrity }: Built, { known, give, pause, say }: World): Promise<string | null> {
  const before = await known();
  if (before === null) {
    say(`npm does not know this package yet. Its first version is given by hand: npm publish ${name}`);
    return null;
  }
  if (before.versions[version] === undefined) {
    const { ok, said } = await give(name);
    if (!ok && !IS_THERE.test(said)) return `npm did not take ${version}. Start this job again, and if that does not help, push the next number.\n${said}`;
  }
  for (let waited = 0; waited < LONGEST_MS; waited += LOOK_EVERY_MS) {
    // Between two looks npm may be out of breath.
    const given = (await known().catch(() => null))?.versions[version]?.dist.integrity;
    if (given === integrity) {
      say(`Everybody can install ${version} now.`);
      return null;
    }
    if (given !== undefined) return `${version} is taken by another build. Push the next number.`;
    await pause(LOOK_EVERY_MS);
  }
  return `npm has not handed out ${version} within an hour. Start this job again, and if that does not help, push the next number.`;
}
