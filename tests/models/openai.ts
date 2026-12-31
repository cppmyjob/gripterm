import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Talk } from './anthropic.ts';

/**
 * Stands in for the model behind Codex, so that the real program can be driven
 * step by step: no account, no cost, the same answers every time.
 */
type Move =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'command'; readonly command: readonly string[] }
  /** A tool of a server, by its own name. */
  | { readonly type: 'tool'; readonly name: string; readonly input: Readonly<Record<string, unknown>> }
  /** The service refuses the whole question. */
  | { readonly type: 'error'; readonly text: string };

/** What the program said since the model last spoke. */
interface Asked {
  readonly text: string;
  /** The program brings back what a command printed, or that it was not allowed. */
  readonly results: readonly string[];
  readonly talk: Talk;
}

/** The answer of the model; null leaves the program waiting for as long as it likes. */
type Reply = (asked: Asked) => Promise<Move | null> | Move | null;

/** The versions of the program have different tools for a command: a newer one names it so, and takes one line of text. */
const NEWER_TOOL = 'exec_command';
/** On a Mac the program has a sandbox and tries every command in it without a question. It asks only when the model wants to get out. */
const OUT_OF_ITS_SANDBOX = process.platform === 'darwin' ? { sandbox_permissions: 'require_escalated', justification: 'It writes a file.' } : {};

interface Question {
  readonly input?: readonly Item[];
  readonly tools?: readonly Tool[];
}
/** A newer program puts the tools of one server together under its name. */
interface Tool { readonly name?: string; readonly tools?: readonly Tool[] }
interface Item { readonly type: string; readonly role?: string; readonly content?: readonly { readonly text?: string }[]; readonly output?: unknown }

const OK = 200;
const BAD_REQUEST = 400;
const JSON_TYPE = { 'content-type': 'application/json' };
const NOTHING_USED = { input_tokens: 0, input_tokens_details: null, output_tokens: 0, output_tokens_details: null, total_tokens: 0 };

const isOfTheModel = ({ role, type }: Item): boolean => role === 'assistant' || type === 'function_call';
const textOf = (items: readonly Item[]): string => items.filter((item) => item.role === 'user').flatMap((item) => item.content ?? []).map((piece) => piece.text ?? '').join('\n');

function askedIn(question: Question): Asked {
  const { input: items = [] } = question;
  const first = items.findIndex(isOfTheModel);
  const fresh = items.slice(items.findLastIndex(isOfTheModel) + 1);
  return {
    text: textOf(fresh),
    results: fresh.filter((item) => item.type === 'function_call_output').map((item) => JSON.stringify(item.output)),
    talk: { begins: textOf(first === -1 ? items : items.slice(0, first)), spoken: items.filter(isOfTheModel).length, whole: JSON.stringify(question) },
  };
}

function itemOf(move: Exclude<Move, { type: 'error' }>, id: string, { tools = [] }: Question): Readonly<Record<string, unknown>> {
  if (move.type === 'text') return { type: 'message', role: 'assistant', id, content: [{ type: 'output_text', text: move.text }] };
  if (move.type === 'tool') {
    const [found] = tools.flatMap(({ name = '', tools: inner }) => (inner ?? [{ name }]).map((tool) => ({ name: tool.name ?? '', ...(inner === undefined ? {} : { namespace: name }) }))).filter(({ name }) => name.endsWith(move.name));
    return found === undefined ? { type: 'message', role: 'assistant', id, content: [{ type: 'output_text', text: `I have no ${move.name}.` }] } : { type: 'function_call', call_id: `call_${id}`, ...found, arguments: JSON.stringify(move.input) };
  }
  const call = tools.some(({ name }) => name === NEWER_TOOL)
    ? { name: NEWER_TOOL, arguments: JSON.stringify({ cmd: move.command.join(' '), ...OUT_OF_ITS_SANDBOX }) }
    : { name: 'shell', arguments: JSON.stringify({ command: move.command, ...OUT_OF_ITS_SANDBOX }) };
  return { type: 'function_call', call_id: `call_${id}`, ...call };
}

function send(response: http.ServerResponse, id: string, move: Move, question: Question): void {
  if (move.type === 'error') {
    response.writeHead(BAD_REQUEST, JSON_TYPE).end(JSON.stringify({ error: { message: move.text, type: 'invalid_request_error' } }));
    return;
  }
  response.writeHead(OK, { 'content-type': 'text/event-stream' });
  const events = [
    { type: 'response.created', response: { id } },
    { type: 'response.output_item.done', item: itemOf(move, id, question) },
    { type: 'response.completed', response: { id, usage: NOTHING_USED } },
  ];
  for (const event of events) response.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  response.end();
}

interface OpenAiModel {
  readonly address: string;
  readonly close: () => void;
}

export async function scriptedOpenAi(reply: Reply): Promise<OpenAiModel> {
  let turns = 0;
  const answer = async (body: string, response: http.ServerResponse): Promise<void> => {
    turns += 1;
    const id = `r${turns}`;
    const question = JSON.parse(body) as Question;
    const move = await reply(askedIn(question));
    if (move !== null) send(response, id, move, question);
  };
  const server = http.createServer((request, response) => {
    const pieces: Buffer[] = [];
    request.on('data', (piece: Buffer) => { pieces.push(piece); });
    request.on('end', () => {
      if (request.url?.includes('/responses') !== true) {
        response.writeHead(OK, JSON_TYPE).end('{"data":[],"models":[]}');
        return;
      }
      answer(Buffer.concat(pieces).toString(), response).catch((error: unknown) => { response.destroy(error as Error); });
    });
  });
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  return {
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
    close: (): void => { server.close(); server.closeAllConnections(); },
  };
}
