# What was measured, and on what

Facts about programs we do not control. Each one was seen with a command, on the
versions named here, and may change with the next one. Look here before you change
the code that rests on them, and write down what you find.

## Claude Code 2.1.358, Windows 11, 2026-12-27

- `claude agents --json` answers in 0.1 to 0.3 s. Our terminal is the record with
  the `pid` of our process.
- `status` is `busy`, `waiting` (with `waitingFor`, for example `permission
  prompt`) or `idle`. For the first 0.2 s the record has no `status`.
- After `/clear`: the same `pid`, another `sessionId`.
- Esc during a turn, Esc on a question and an error of the service all end in
  `idle`.
- The first sign of the terminal title is `✳` at rest and `◐` or `◑` at work,
  changing about once a second. It changes 0.1 to 0.2 s before the list does. At a
  question it is `✳`, so the title alone cannot tell waiting from idle.
- A question is in the list up to 0.5 s before it is drawn. A key sent in that gap
  is lost.
- A folder nobody trusted: it asks before it starts, is not in the list at all, and
  the screen stands still.
- `CLAUDE_CODE_CHILD_SESSION` in the environment: the conversation is not written
  down and cannot be continued (2.1.228, 2026-08-13).

## Codex 0.129.0, Windows 11, 2026-12-27

- `-c tui.terminal_title=['activity','run-state','session-id']` works for one run
  and changes nothing at home. Titles: `Ready | <id>`, `<spinner> Working | <id>`,
  `[ ! ] Action Required | <id>`, blinking with `[ . ]`. In its sources there are
  also `Starting`, `Thinking` and `Waiting`, the last for a command in the
  background.
- Esc during a turn and Esc on a question give `Ready` within 20 ms.
- `/new` changes the id in the title.
- The id in the title is cut to 29 characters and `...`. The whole one is in the
  name of `sessions/YYYY/MM/DD/rollout-<date>-<id>.jsonl` under `CODEX_HOME`. The
  file appears with the first task. `codex resume <whole id>` brings the
  conversation back.
- A folder nobody trusted: a question on the screen, and no title of its own.
- Hooks work, but on Windows each of them starts PowerShell. We do not use them.

## Terminals: node-pty 1.1.0, Windows 11 build 26300, 2026-12-27

- A size given at the start is seen at once. Of two sizes in a row the last one
  stays.
- `kill()` takes the program and all its children within 0.1 s. It also starts a
  helper that always fails here, prints its failure, and five seconds later ends
  whatever has got the number of our program by then. Without the helper the stop is
  as complete.
- Ending only the program itself leaves its children alive.
- `useConptyDll` brought the whole process down with a segmentation fault.
- `resize` throws after the program has ended.
- When the process that owns the terminals is killed, the programs in them go too.

## Screens: @xterm/headless 6.0.0, @xterm/addon-serialize 0.14.0, 2026-12-27

- A picture taken with `serialize` drew the same screen again in 8 cases of 8, with
  the alternate buffer, the modes and the place of the cursor.
- An empty `write` calls back exactly between two pieces of output, so a picture
  taken there loses nothing and repeats nothing.
- It answers `ESC[c`, `ESC[6n`, `ESC[>c` and `ESC[?…$p` by itself.
- It reads about 9 million characters a second. A terminal gave about 3.5.

## The window: Edge with `--app`, 2026-12-27

- With a profile folder of its own the process lives exactly as long as the window.
- An app window keeps no keys for itself, so Ctrl+W, Ctrl+N and Ctrl+T reach the
  page (sources of Chromium, `IsReservedCommandOrKey`; not tried by hand yet).
