/**
 * Brings what the agents in other terminals of Gripterm have written to the one here, and what
 * Gripterm itself has to say to it.
 *
 * Gripterm decides what goes to whom, and whether it may. This asks at its door what to do, does
 * that, and says what has come of it. The request is held there until there is something, so
 * nothing here looks again and again. It sees no message of anybody else, and keeps nothing.
 *
 * In the middle of its turn an agent hears something new only with a next step, and there is one
 * for certain only after the last tool of a reply. What comes with its last words begins another
 * turn at once, and a question in them moves up before the person has seen it. So nothing is let
 * in then, nor after the first of several tools: the person may still say No to another one, and
 * that has to end the turn. Instead this asks after the last one whether there is something, and
 * waits a moment for it.
 */

/** Gripterm answers sooner than that, also when there is nothing. */
const HELD_MS = 40_000;
/** And at once to everything else. */
const AT_ONCE_MS = 2000;
/** Nobody has answered, so it is tried again after that. */
const AGAIN_AFTER_MS = 1000;
/** Another program does this here already. It may be about to end. */
const LATER_MS = 5000;
const ANOTHER_ONE = 409;
/** With these it says that this terminal has another program by now. */
const NOT_ANY_MORE = new Set([401, 403]);

/** The next step waits no longer than that for what is on its way. */
const WAITS_MS = 3000;
const LOOKS_EVERY_MS = 20;
/** What is given to the program here stands in its queue by then. */
const QUEUED_AFTER_MS = 100;

/** The last line of what Gripterm has brought names its number. */
const NUMBER = /\(Message (\d+) from t\d+ in Gripterm\./gu;
const numberIn = ({ origin, text, agentId }) => (origin.plugin === 'gripterm' && agentId === undefined ? Number([...text.matchAll(NUMBER)].at(-1)?.[1] ?? 0) : 0);

const tell = async ($, { url, key, first }, words, timeoutMs = AT_ONCE_MS) => await $.http.fetch(`${url}/carrier`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ first, id: await $.session.id(), ...words }),
  timeoutMs,
});

/** With the next step of its turn, or since it is at rest. Whoever was stopped by the person waits for them. */
const hearsNow = ({ isInTurn, isStopped, isBetweenSteps }) => (isInTurn ? isBetweenSteps : !isStopped);

async function send($, order, { to, text }) {
  const { isDelivered } = await $.session.send({ to: { sessionId: to }, text }).catch(() => ({ isDelivered: false }));
  return { order, isDelivered };
}

/** Whether its agent has heard that is known only with the next step. So it is told by itself, and the next order may come meanwhile. */
async function submit($, here, order, { text, isAnyway }) {
  if (isAnyway !== true && !hearsNow(here)) {
    await tell($, here.door, { missed: order });
    return;
  }
  const heard = $.prompt.submit({ text, wait: false }).catch(() => ({ drop: 'failed' }));
  await $.clock.sleep(QUEUED_AFTER_MS);
  here.come += 1;
  const { drop } = await heard;
  await tell($, here.door, { since: { order, isDelivered: drop === undefined } });
}

async function bring($, here) {
  let done = null;
  for (;;) {
    const { ok, status, text } = await tell($, here.door, { done }, HELD_MS).catch(() => ({ ok: false, status: 0, text: '' }));
    if (NOT_ANY_MORE.has(status)) return;
    if (ok) {
      const given = JSON.parse(text);
      done = given.send === undefined ? null : await send($, given.order, given.send);
      if (given.submit !== undefined) submit($, here, given.order, given.submit).catch(() => undefined);
    } else await $.clock.sleep(status === ANOTHER_ONE ? LATER_MS : AGAIN_AFTER_MS);
  }
}

/** Before the next step: what there is for its agent comes now, one after the other. Words of Gripterm itself are the last, for that they were heard is known only after that. */
async function hear($, here, signal) {
  const until = Date.now() + WAITS_MS;
  here.isBetweenSteps = true;
  try {
    for (let comes = 'message'; comes === 'message' && Date.now() < until;) {
      const before = here.come;
      const { text } = await tell($, here.door, { hears: true }, Math.min(AT_ONCE_MS, until - Date.now()));
      comes = JSON.parse(text).comes;
      while (comes !== undefined && here.come === before && Date.now() < until) await $.clock.sleep(LOOKS_EVERY_MS, { signal });
    }
  } finally {
    here.isBetweenSteps = false;
  }
}

export const register = (on) => {
  /** What is known of the turn of the agent here. Its helpers have turns of their own. `come` counts what has come. */
  const here = { door: null, isInTurn: false, isStopped: false, isBetweenSteps: false, come: 0 };

  on('session.start', async ($, e, next) => {
    const [url, key] = here.door === null ? [await $.env.get('GRIPTERM_URL'), await $.env.get('GRIPTERM_KEY')] : [];
    if (url && key) {
      // An agent may start other programs, and they have the same key. By its first conversation this one is told from them.
      here.door = { url, key, first: await $.session.id() };
      $.clock.after(0, () => { bring($, here).catch(() => undefined); });
    }
    return next(e);
  });
  // After /clear the conversation has another number. Gripterm lets go of the request then, and the next one names it.
  on('session.end', async ($, e, next) => {
    Object.assign(here, { isInTurn: false, isStopped: false });
    if (here.door !== null) await tell($, here.door, { left: e.reason }).catch(() => undefined);
    return next(e);
  });

  on('turn.start', ($, e, next) => {
    if (e.agentId === undefined) Object.assign(here, { isInTurn: true, isStopped: false });
    return next(e);
  });
  on('turn.complete', ($, e, next) => {
    if (e.agentId === undefined) Object.assign(here, { isInTurn: false, isStopped: here.isStopped || e.reason === 'aborted' });
    return next(e);
  });
  // The person has stopped it or has said No. Of a turn that ends with a No it is said only that it has come to its end.
  on('tool.call', async ($, e, next) => {
    const result = await next(e);
    if (e.agentId === undefined && next.signal.aborted) here.isStopped = true;
    return result;
  });
  // All tools of a reply are over. After a No this does not come, and a hook of the person may end the turn here.
  on('classic.PostToolBatch', async ($, e, next) => {
    const result = await next(e);
    const isOver = next.signal.aborted || result?.block !== undefined || result?.preventContinuation === true;
    if (here.door !== null && e.agent_id === undefined && !isOver) await hear($, here, next.signal).catch(() => undefined);
    return result;
  });
  on('session.receive', async ($, e, next) => {
    const order = here.door === null ? 0 : numberIn(e);
    if (order === 0) return next(e);
    const isHeard = hearsNow(here);
    await tell($, here.door, isHeard ? { came: order } : { missed: order }).catch(() => undefined);
    if (!isHeard) return { consumed: 'Gripterm brings it when the agent can hear it' };
    const queued = await next(e);
    here.come += 1;
    return queued;
  });
};
