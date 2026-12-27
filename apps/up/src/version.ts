import type { Version } from '@gripterm/protocol';

/** The builder puts it here. Whoever runs the sources as they are has none. */
declare const GRIPTERM_VERSION: Version | undefined;

export const VERSION: Version = typeof GRIPTERM_VERSION === 'undefined' ? { number: '0.0.0', commit: 'sources' } : GRIPTERM_VERSION;

export const inWords = ({ number, commit }: Version): string => `gripterm ${number} (${commit})`;
