import { TestBed } from '@angular/core/testing';
import { beforeEach, expect, it } from 'vitest';
import { PretendConnection } from '../testing/pretend-connection';
import { CONNECTION } from './connection';
import { Questions } from './questions';

const BEFORE = { kind: 'before', path: 'a', letters: null } as const;
let program = new PretendConnection();
let questions: Questions;
beforeEach(() => {
  program = new PretendConnection();
  TestBed.configureTestingModule({ providers: [Questions, { provide: CONNECTION, useValue: program }] });
  questions = TestBed.inject(Questions);
});

it('each hears its own answer, or why there is none', async () => {
  const before = questions.ask(BEFORE);
  const drafts = questions.ask({ kind: 'drafts' });
  program.tell('drafts', 'Not now.');
  program.tell('before', { text: 'x' });
  expect(await Promise.all([before, drafts])).toStrictEqual([{ refused: null, told: { kind: 'before', text: 'x' } }, { refused: 'Not now.', told: null }]);
});

it('nobody waits for a program that is gone', async () => {
  const asked = questions.ask(BEFORE);
  program.open.set(false);
  TestBed.tick();
  const nobody = { refused: 'Gripterm does not answer.', told: null };
  expect([await asked, await questions.ask(BEFORE)]).toStrictEqual([nobody, nobody]);
});
