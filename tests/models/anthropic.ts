import { randomUUID } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * Stands in for the model behind Claude Code, so that the real program can be
 * driven step by step: no account, no cost, the same answers every time.
 */
type Block =
  /** The service refuses the whole question. */
  | { readonly type: 'error'; readonly text: string }
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'tool_use'; readonly id: string; readonly name: string; readonly input: Readonly<Record<string, unknown>> };

/** What the program said since the model last spoke. */
export interface Said {
  readonly text: string;
  readonly results: readonly { readonly id: string; readonly refused: boolean; readonly text: string }[];
  readonly talk: Talk;
}

/** The whole conversation, for a model that does one thing after the other. */
export interface Talk {
  /** The first message of the person, with everything the program has put around it. */
  readonly begins: string;
  /** So many times the model has spoken in it. */
  readonly spoken: number;
  /** Everything that was sent, also the tools the model may use. */
  readonly whole: string;
}

/** The answer of the model; null leaves the program waiting for as long as it likes. */
export type Think = (said: Said) => Promise<Block | null> | Block | null;

interface Part { readonly type: string; readonly text?: string; readonly tool_use_id?: string; readonly is_error?: boolean; readonly content?: string | readonly { readonly text?: string }[] }
interface Message { readonly role: string; readonly content: string | readonly Part[] }
interface Question { readonly model: string; readonly stream?: boolean; readonly tools?: readonly { readonly name: string }[]; readonly messages?: readonly Message[] }

const OK = 200;
const BAD_REQUEST = 400;
const JSON_TYPE = { 'content-type': 'application/json' };

const wordsOf = (content: Part['content']): string => (typeof content === 'string' ? content : (content ?? []).map((piece) => piece.text ?? '').join(' '));

const talkIn = (question: Question): Talk => ({ begins: JSON.stringify(question.messages?.[0]?.content ?? ''), spoken: (question.messages ?? []).filter(({ role }) => role === 'assistant').length, whole: JSON.stringify(question) });

function saidIn(question: Question): Said {
  const { messages = [] } = question;
  const parts = messages.slice(messages.findLastIndex(({ role }) => role === 'assistant') + 1)
    .flatMap(({ content }) => (typeof content === 'string' ? [{ type: 'text', text: content }] : content));
  return {
    text: parts.map((part) => part.text ?? '').join('\n'),
    results: parts.filter((part) => part.type === 'tool_result').map((part) => ({ id: part.tool_use_id ?? '', refused: part.is_error === true, text: wordsOf(part.content) })),
    talk: talkIn(question),
  };
}

type Content = Exclude<Block, { type: 'error' }>;

function message(model: string, content: readonly Content[], stop: string | null): Record<string, unknown> {
  // The program takes two messages with one number for one message.
  return { id: `msg_${randomUUID()}`, type: 'message', role: 'assistant', model, content, stop_reason: stop, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } };
}

function eventsOf(model: string, block: Content): readonly Readonly<Record<string, unknown>>[] {
  const tool = block.type === 'tool_use';
  return [
    { type: 'message_start', message: message(model, [], null) },
    { type: 'content_block_start', index: 0, content_block: tool ? { ...block, input: {} } : { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: tool ? { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } : { type: 'text_delta', text: block.text } },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: tool ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } },
    { type: 'message_stop' },
  ];
}

function send(response: http.ServerResponse, question: Question, block: Block): void {
  if (block.type === 'error') {
    response.writeHead(BAD_REQUEST, JSON_TYPE).end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: block.text } }));
    return;
  }
  if (question.stream !== true) {
    response.writeHead(OK, JSON_TYPE).end(JSON.stringify(message(question.model, [block], block.type === 'tool_use' ? 'tool_use' : 'end_turn')));
    return;
  }
  response.writeHead(OK, { 'content-type': 'text/event-stream' });
  for (const event of eventsOf(question.model, block)) response.write(`event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`);
  response.end();
}

async function answer(question: Question, response: http.ServerResponse, { think, title }: Mind): Promise<void> {
  // The program also asks small things on the side, such as a title. Those come without its tools.
  const main = question.tools?.some((tool) => tool.name === 'Write') === true;
  const said = saidIn(question);
  const block = main ? await think(said) : { type: 'text' as const, text: title === undefined ? 'ok' : JSON.stringify({ title: title(said.text) }) };
  if (block !== null) send(response, question, block);
}

interface Mind {
  readonly think: Think;
  /** What it calls a conversation that begins with these words. Without it the program finds no title. */
  readonly title?: ((words: string) => string) | undefined;
}

export interface Model {
  /** The settings that make the real program talk to this model and see nothing of the person's own. */
  readonly address: string;
  readonly close: () => void;
}

export async function scriptedAnthropic(think: Think, title?: Mind['title']): Promise<Model> {
  const server = http.createServer((request, response) => {
    const pieces: Buffer[] = [];
    request.on('data', (piece: Buffer) => { pieces.push(piece); });
    request.on('end', () => {
      if (request.url?.startsWith('/v1/messages') !== true || request.url.includes('count_tokens')) {
        response.writeHead(OK, JSON_TYPE).end('{"input_tokens":1}');
        return;
      }
      answer(JSON.parse(Buffer.concat(pieces).toString()) as Question, response, { think, title }).catch((error: unknown) => { response.destroy(error as Error); });
    });
  });
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  return {
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: (): void => { server.close(); server.closeAllConnections(); },
  };
}
