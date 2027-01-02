import { type TestPage, until } from './started';

const OK = 200;

export interface Way {
  readonly url: string;
  readonly key: string;
}

/** What the program in the terminal was told of the door. A narrow terminal has broken it into rows. */
export async function wayIn({ screen }: TestPage): Promise<Way> {
  const told = await until(() => [...screen().replaceAll(/\p{Cc}\[[\d;?]*[A-Za-z]|\s/gu, '').matchAll(/door(?<url>http.*?\/agents)key(?<key>[\da-f]{64})\./gu)].at(-1)?.groups, 'the way to the door');
  return { url: told.url ?? '', key: told.key ?? '' };
}

async function ask<Result>({ url, key }: Way, method: string, params: object): Promise<Result | number> {
  const response = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  return response.status === OK ? ((await response.json()) as { readonly result: Result }).result : response.status;
}

/** Asks what to do as the addition to the program of an agent does that brings messages, in a conversation that is called so. */
export async function nextOrder({ url, key }: Way, session: string): Promise<unknown> {
  const response = await fetch(`${url}/carrier`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ first: session, id: session, done: null }) });
  return response.status === OK ? await response.json() : response.status;
}

/** Uses a tool as the program of an agent does, and brings back what the agent reads; or the number of the refusal. */
export async function call(way: Way, name: string, args: object): Promise<string> {
  const said = await ask<{ readonly content: readonly { readonly text: string }[] }>(way, 'tools/call', { name, arguments: args });
  return typeof said === 'number' ? `${said}` : said.content.map(({ text }) => text).join('');
}

/** The tools it is offered, as they are described to it. */
export async function offered(way: Way): Promise<unknown> {
  return await ask(way, 'tools/list', {});
}
