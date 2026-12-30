import { Injectable, computed, signal } from '@angular/core';
import type { Address } from '@gripterm/core';
import type { EarlierView } from '@gripterm/protocol';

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
  /** The first in the group of the terminal that was in front when this was begun. The new one can stand below it. */
  public readonly under = signal<Address | null>(null);
  public readonly isUnder = signal(false);
  /** What the agent is to begin with. */
  public readonly words = signal('');
  public readonly isBegun = computed(() => this.words().trim() !== '');

  /** The form is there. Whoever has begun nothing mostly wants the same agent as the one in front, in the same folder. */
  public open({ agent, folder, under }: { readonly agent: string | null; readonly folder: string; readonly under: Address | null }): void {
    if (this.isBegun()) return;
    this.agent.set(agent);
    this.folder.set(folder);
    this.name.set('');
    this.conversation.set(null);
    this.under.set(under);
    this.isUnder.set(false);
    this.words.set('');
  }

  /** The terminal is there. What was written meanwhile is for another one. */
  public started(words: string): void {
    if (this.words() === words) this.words.set('');
  }
}
