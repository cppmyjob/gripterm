import type { Deed, Works } from '@gripterm/core';
import { address } from './address';
import { isSpot, isWorkflowChange } from './board';
import { isSentRemarks } from './remarks';
import { type Check, count, listOf, oneOf, orMissing, orNull, record, text, word, yesOrNo } from './shape';

/** Words of the person for an agent. */
export const whatTheyAre = word('file', 'not-yet', 'remarks', 'stage');
export const isWorks = record<Works>({ model: orNull(record<NonNullable<Works['model']>>({ id: text, full: text, title: text })), effort: orNull(text) });
/** What a page may want done. Whether that is allowed the core decides. */
export const deed: Check<Deed> = oneOf<Deed>(
  record<Extract<Deed, { kind: 'open' }>>({ kind: word('open'), name: text, agent: text, folder: text, conversation: orMissing(record<{ readonly id: string; readonly called: string }>({ id: text, called: text })), works: orMissing(isWorks), words: orMissing(text), under: orMissing(address), at: orMissing(isSpot), answers: orMissing(listOf(text)), closes: orMissing(yesOrNo), card: orMissing(address) }),
  record<Extract<Deed, { kind: 'forget-folder' }>>({ kind: word('forget-folder'), folder: text }),
  record<Extract<Deed, { kind: 'close' }>>({ kind: word('close'), terminal: address }),
  record<Extract<Deed, { kind: 'let-go' }>>({ kind: word('let-go'), terminal: address }),
  record<Extract<Deed, { kind: 'close-finished' }>>({ kind: word('close-finished'), terminal: address }),
  record<Extract<Deed, { kind: 'bring-back' }>>({ kind: word('bring-back'), terminal: address }),
  record<Extract<Deed, { kind: 'rename' }>>({ kind: word('rename'), terminal: address, name: text }),
  record<Extract<Deed, { kind: 'note' }>>({ kind: word('note'), terminal: address, note: text }),
  record<Extract<Deed, { kind: 'dismiss' }>>({ kind: word('dismiss'), terminal: address }),
  record<Extract<Deed, { kind: 'drop-owed' }>>({ kind: word('drop-owed'), terminal: address, from: count }),
  record<Extract<Deed, { kind: 'let-write' }>>({ kind: word('let-write'), terminal: address, to: count, allowed: yesOrNo }),
  record<Extract<Deed, { kind: 'move' }>>({ kind: word('move'), terminal: address, before: orNull(address) }),
  record<Extract<Deed, { kind: 'add-folder' | 'drop-folder' }>>({ kind: word('add-folder', 'drop-folder'), terminal: address, folder: text }),
  record<Extract<Deed, { kind: 'seen-folders' }>>({ kind: word('seen-folders'), terminal: address }),
  record<Extract<Deed, { kind: 'restart' }>>({ kind: word('restart'), terminal: address, fresh: yesOrNo, byItself: orMissing(yesOrNo) }),
  record<Extract<Deed, { kind: 'place' }>>({ kind: word('place'), terminal: address, at: orNull(isSpot), before: orMissing(orNull(address)), who: orMissing(orNull(text)) }),
  record<Extract<Deed, { kind: 'wait-for' }>>({ kind: word('wait-for'), terminal: address, who: text, isOver: yesOrNo }),
  record<Extract<Deed, { kind: 'drop-offer' }>>({ kind: word('drop-offer'), terminal: address }),
  record<Extract<Deed, { kind: 'let-on' }>>({ kind: word('let-on'), terminal: address, stage: text, allowed: yesOrNo }),
  record<Extract<Deed, { kind: 'put-back' }>>({ kind: word('put-back'), terminal: address }),
  record<Extract<Deed, { kind: 'go-on' }>>({ kind: word('go-on'), terminal: address, fresh: yesOrNo }),
  record<Extract<Deed, { kind: 'take-off' }>>({ kind: word('take-off'), terminal: address }),
  record<Extract<Deed, { kind: 'put-down' }>>({ kind: word('put-down'), name: text, agent: text, folder: text, works: orMissing(isWorks), words: orMissing(text), at: orMissing(isSpot), card: orMissing(address) }),
  record<Extract<Deed, { kind: 'is-done' }>>({ kind: word('is-done'), terminal: address }),
  record<Extract<Deed, { kind: 'open-again' }>>({ kind: word('open-again'), terminal: address }),
  record<Extract<Deed, { kind: 'drop-done' }>>({ kind: word('drop-done'), terminal: address }),
  record<Extract<Deed, { kind: 'undo' }>>({ kind: word('undo') }),
  record<Extract<Deed, { kind: 'add-workflow' }>>({ kind: word('add-workflow'), text }),
  record<Extract<Deed, { kind: 'take-workflow-off' }>>({ kind: word('take-workflow-off'), workflow: text }),
  record<Extract<Deed, { kind: 'change-workflow' }>>({ kind: word('change-workflow'), workflow: text, change: isWorkflowChange }),
  record<Extract<Deed, { kind: 'type' }>>({ kind: word('type'), terminal: address, text }),
  record<Extract<Deed, { kind: 'put' }>>({ kind: word('put'), terminal: address, text, send: yesOrNo, waits: orMissing(whatTheyAre), remarks: orMissing(isSentRemarks) }),
  record<Extract<Deed, { kind: 'send-words-now' | 'take-words-back' }>>({ kind: word('send-words-now', 'take-words-back'), terminal: address }),
);
