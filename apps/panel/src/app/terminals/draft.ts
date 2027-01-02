import { Injectable, computed, signal } from '@angular/core';
import { type Address, type Begun, type Model, type Spot, type Works, effortsWith, saidOf } from '@gripterm/core';
import type { EarlierView } from '@gripterm/protocol';

/** The stage of a workflow where a new terminal is to stand, and the words that has for an agent. */
export interface Beginning extends Spot {
  readonly say: string;
  /** Nobody has said that: the list shows the terminals of this workflow alone. Left out when somebody has. */
  readonly isUsual?: true;
}

/** A file somebody wants a new agent for, and how the agent reads its path. */
export interface Handed {
  readonly path: string;
  readonly words: string;
}

/**
 * A new terminal somebody has begun to describe. The form for it comes and goes. As long as
 * there are words for its agent it comes back as it was, and they count as a message that is
 * not sent.
 */
@Injectable()
export class Draft {
  public readonly agent = signal<string | null>(null);
  public readonly folder = signal('');
  public readonly name = signal('');
  /** The conversation to go on with; null for a new one. */
  public readonly conversation = signal<EarlierView | null>(null);
  /** The model and the effort for it, by the words of its agent; nothing as long as that takes what it takes by itself. */
  public readonly model = signal('');
  public readonly effort = signal('');
  /** The first in the group of the terminal that was in front when this was begun. The new one can stand below it. */
  public readonly under = signal<Address | null>(null);
  public readonly isUnder = signal(false);
  /** The stage it begins at; null for no workflow. */
  public readonly at = signal<Beginning | null>(null);
  /** Where it will stand. A conversation that is there already has its place, and only the person puts it elsewhere. */
  public readonly stands = computed(() => (this.at()?.isUsual === true && this.conversation() !== null ? null : this.at()));
  /** What the agent is to begin with. */
  public readonly words = signal('');
  /** The files that stand in the words. Their paths alone are no message yet. */
  public readonly files = signal<readonly Handed[]>([]);
  /** Another one, and the form does not know of it yet. */
  public readonly handed = signal<Handed | null>(null);
  public readonly isBegun = computed(() => { const words = this.words().trim(); return words !== '' && words !== this._ready() && words !== this.files().map((file) => file.words).join(' '); });
  /** What its stage has for the agent, with what it is to be called so far. */
  private readonly _ready = computed(() => saidOf(this.at()?.say ?? '', this.name()));
  /** Pictures that were let go here, until their copies are made. */
  private _coming: Promise<unknown> = Promise.resolve();

  /** The form is there. Whoever has begun nothing mostly wants the same agent as the one in front, in the same folder; or the one they have `begun` with at this stage before. */
  public open({ agent, folder, under, begun }: { readonly agent: string | null; readonly folder: string; readonly under: Address | null; readonly begun?: Begun | undefined }): void {
    if (this.isBegun()) return;
    this.chooseAgent(begun?.agent ?? agent);
    this.model.set(begun?.model ?? '');
    this.effort.set(begun?.effort ?? '');
    this.folder.set(folder);
    this.name.set('');
    this.under.set(under);
    this.isUnder.set(false);
    this._empty();
  }

  /** It is to be called so. The words of its stage have that name in them as long as they are just those. */
  public call(name: string): void {
    const isReady = this.words().trim() === this._ready();
    this.name.set(name);
    if (isReady) this.words.set(this._ready());
  }

  /** It is to stand there, and its agent begins with the words of that stage, unless the person has written some of their own. */
  public beginAt(at: Beginning): void {
    const isOwn = this.isBegun();
    this.at.set(at);
    if (!isOwn) this._empty();
  }

  /** It stands nowhere after all. The words of the stage go with that. */
  public leaveStage(): void {
    const isOwn = this.isBegun();
    this.at.set(null);
    if (!isOwn) this._empty();
  }

  /** Another agent has other conversations and other models. */
  public chooseAgent(agent: string | null): void {
    this.agent.set(agent);
    this.conversation.set(null);
    this.model.set('');
    this.effort.set('');
  }

  /** What is chosen, as far as there still is such a model, and it has such an effort. */
  public works(models: readonly Model[]): Works {
    const chosen = models.find(({ id }) => id === this.model());
    const effort = effortsWith(models, chosen?.id ?? null).find((one) => one === this.effort()) ?? null;
    return { model: chosen === undefined ? null : { id: chosen.id, full: chosen.full, title: chosen.title }, effort };
  }

  /** The path of the file comes behind what stands there, and the next words behind that. */
  public take(file: Handed): void {
    const words = this.words().trimEnd();
    this.words.set(`${words === '' ? '' : `${words} `}${file.words} `);
    this.files.update((all) => [...all, file]);
    this.handed.set(null);
  }

  /** The agent is not to begin without what is on its way here. */
  public expect(coming: Promise<unknown>): void {
    this._coming = Promise.all([this._coming, coming]);
  }

  public async whole(): Promise<void> {
    await this._coming;
  }

  /** The terminal is there. What was written meanwhile is for another one. */
  public started(words: string): void {
    const isSame = this.words() === words;
    this.at.set(null);
    if (isSame) this._empty();
  }

  /** Only what its stage has for it. */
  private _empty(): void {
    this.words.set(this._ready());
    this.files.set([]);
  }
}
