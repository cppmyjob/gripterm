# Gripterm

One window for many coding agents. `gripterm up` runs them in real terminals on
this machine; the panel shows the terminals of every machine and answers them.

Why it is the way it is: `docs/PRODUCT.md`, `docs/DESIGN.md`, `docs/SECURITY.md`.
What other programs were seen to do: `docs/MEASURED.md`.

## Where things live

    apps/up            the program on each machine: terminals, states, files, git, task files
    apps/panel         the page: in the window of `gripterm up` and in a browser
    apps/relay         the server between machines: carries closed envelopes
    packages/core      the rules: terminal, task, stage, command. No files, no network
    packages/protocol  letters between the program and the page, and their encryption
    packages/envelope  what the relay sees of a letter: from, to, size
    packages/testkit   stand-ins for tests, and the exam every agent passes
    agents/<name>      everything known about one agent, and nowhere else
    tests/             the whole program, in its window, with the real agents
    harness/           the guards of the rules below, and how a version comes out

The arrows between the parts are drawn in `harness/map.ts`. A part or an arrow
that is not there cannot be used.

## How a change is made

1. One test that says what should become true. It runs when you save it. Red.
2. The least code that turns it green. Code is locked until a test of the same
   part is red.
3. Reshaping without new behaviour: `node harness/refactor.ts "why"`. The tests
   stay as they are and green.
4. When it changes what the program does, look at the running program: `/verify`.
5. Commit. The check takes seconds and is never skipped.
6. A piece is finished: `/code-review medium` over its commits before the next one.

## How a version comes out

The number is in `apps/up/package.json`. A push to `main` that changes it releases that
version, any other push is only checked: say before a push which of the two it is. A
number is good for one release, and whatever is mended after it gets the next one. GitHub
does the rest by `.github/workflows/check.yml`: check on Windows and on a Mac, package, a clean
Windows and clean Macs, the whole program on a Mac, npm.

## The rules, and what holds each of them

| Rule | Held by |
|---|---|
| A red test comes before the code | `harness/tdd.ts` |
| A new test fails on the old code | `harness/commit/red-proof.ts` |
| Every new line is run by a test | `harness/commit/run.ts` |
| A part uses only what the map allows | `gripterm/map` |
| Common parts do not name an agent or a process | `gripterm/no-agent-names` |
| Which system this is only `apps/up/src/system` knows | `gripterm/one-system` |
| Pure parts see no files, network, clock or chance | `gripterm/map`, `no-restricted-globals` |
| Everything here is in English | `gripterm/english-only` |
| Nothing private, no secrets, no AI signature | `harness/commit/words.ts` |
| A workaround has an end date, and there are at most three | `gripterm/workaround` |
| A file has at most 300 lines of code, a function 60 | `max-lines`, `max-lines-per-function` |
| None of the agreed lint rules goes missing | `harness/lint-rules.test.ts` |
| Nothing unused: files, exports, libraries | `harness/tools.ts` |
| Rules and principles change only with the owner's yes | `harness/rules.ts` |
| Nothing is sent to GitHub or npm by the agent | `harness/commands.ts` |
| The guards themselves are attacked before every show | `harness/check-all.ts` |

A rule without a guard is a wish: a new line here needs its guard and a trial that
breaks it. Only the owner sends to GitHub, signs in at npm and says yes to a changed rule.

## Before you say "done"

- `pnpm check` is what the commit runs. `pnpm check:all` comes before every show.
- "Checked" comes with the command and its output. "Not checked" is a fair answer.
- Windows opened by tests stay hidden: somebody is working on this machine.
- The guards work only in a session opened in this folder. The commit check works
  always.
