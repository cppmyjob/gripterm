# What was measured, and on what

Facts about programs we do not control. Each one was seen with a command, on the
versions named here, and may change with the next one. Look here before you change
the code that rests on them, and write down what you find.

## Claude Code 2.1.358, Windows 11, 2026-12-27

- `claude agents --json` answers in 0.1 to 0.3 s. Our terminal is the record with
  the `pid` of our process.
- `status` is `busy`, `waiting` or `idle`. For the first 0.2 s the record has no
  `status`. `waitingFor` is `permission prompt` at a question about a permission and at
  the approval of a plan, `input needed` at a question with choices, `dialog open` at
  an offer of its own.
- After `/clear`: the same `pid`, another `sessionId`.
- Esc during a turn, Esc on a question and an error of the service all end in
  `idle`.
- The first sign of the terminal title is `✳` at rest and `◐` or `◑` at work,
  changing about once a second. It changes 0.1 to 0.2 s before the list does. At every
  kind of question named above it is `✳`, so the title alone cannot tell waiting from
  idle.
- A subagent in the background: the title stays at work and the list says `busy` until
  it has ended, also when the turn that started it is over. When it asks for a
  permission, it is `✳` and `waiting`.
- A command in the background, for example a server: when the turn is over the title
  rests, and the list goes on saying `busy` until the command ends. Nothing in the record
  tells it apart, but the two together do. With the sign in the title switched off it looks
  like work. When the command ends by itself, a new turn begins without a person
  (2026-12-28).
- The sign needs a moment of work to change. When a scripted model answered at once, it
  stood still at 3 of 4 questions.
- `/tui` starts the program anew inside the same terminal: another `pid`, the same
  `sessionId`. For 0.5 s nobody is in the list. The process we started stays.
- One question to the list costs 80 to 170 ms of processor time, and nothing in the
  sessions it names. Asked 200 times, half of them from a git repository, it left no
  process behind.
- `/clear` turns the title to work for about 40 ms although nothing is being done.
- A short turn, about 0.1 s, can pass without the list ever saying `busy`. Of turns of 0.7 s our
  window has not shown 8 in 120 as work, and with six windows at once 74 in 192. That a turn is
  over while a command goes on it shows after 2 to 6 s (2026-12-29).
- The mark in the title is a plugin the person can switch off since 2.1.333 (from
  the changelog).
- `<session id>.jsonl` under `projects/` in its home folder appears with the first
  message, or with a command such as `/rename`. No such file: there is nothing to
  continue, and `--resume` ends with code 1. A file left by a cancelled `/resume` can
  be continued.
- A question is in the list up to 0.5 s before it is drawn. A key sent in that gap
  is lost.
- A folder nobody trusted: it asks before it starts, is not in the list at all, and
  the screen stands still. After a No it ends, with the code 0 (2026-12-30).
- One press of the left arrow on an empty line sends the conversation to the
  background: another `pid`, another id, and alive after the terminal is closed.
  `CLAUDE_CODE_DISABLE_AGENT_VIEW=1` prevents it. The same variable switches off
  `claude agents`, so the listing is asked without it.
- `/clear` and `/branch` change the id. A refused question is `idle` in the list at once
  (48 of 48 questions asked within 0.3 s after Esc), and the title does not move at all.
- `dialog open` right after the start is a real question: shall it decide about
  permissions by itself from now on? It stays until it is answered or typed over.
  `hasSeenAutoDefaultNudge` in `.claude.json` remembers that it was asked.
- A start in full screen is noted in `.claude.json` until the program has run for about
  ten seconds or has ended by itself. Killed before that by its number, it draws the
  next time in the classic way; three killed together, and it does so for good, in
  every terminal of the person. When its console is closed it puts the note away.
- `CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT=1` prints seven times as much and changes nothing:
  without it no old text was left on the screen in 8 comparisons.
- It can tell its state to its terminal by itself (OSC 7501: `working`, `blocked`, `idle`,
  `done`, `error`), about 0.2 s before the list. We do not use it. It asks first whether
  the terminal understands, and the console of Windows throws a plain answer away.
  Written as key records it arrives, but only when it is there before the question: a
  race. After that a lone Esc has to be written as a key record too, and the title
  loses its sign.
- `CLAUDE_CODE_CHILD_SESSION` in the environment: the conversation is not written
  down and cannot be continued (2.1.228, 2026-08-13).
- `/cd` moves the conversation: the `cwd` of its record is the new folder, and the settings
  of that folder hold. `--resume` in the old folder takes it back there without a word. A
  `cd` in a command changes no record. A worktree it makes for itself does, and
  `--resume` in the first folder finds back into it.
- Before it goes on with a long conversation it may ask "Resume this conversation?", on
  plans with a 5-hour limit (documentation; not seen here).
- In full screen it pastes at the right button by itself (changelog). Whoever pastes for it
  as well pastes twice.
- In full screen it copies by itself what is marked with the mouse, into the real clipboard
  of the computer, also when the browser has no window. A test that marks something does it
  in a terminal of Codex.
- It shortens a long path on the screen (`~\AppData\…\Controller.cs`). With `FORCE_HYPERLINK=1`
  in its environment the whole address is behind the words as a link, also of a file outside
  its folder; the programs it starts see the variable too. The plan it has written it names
  only below the question about it, by the end of its name, and without a link
  (2026-12-28).
- In full screen nothing that has gone by is kept: 27 of 150 lines were left. In its ordinary
  look all of them.
- The line where one writes to it begins with `❯` at the left edge and stands between two lines
  from edge to edge; the upper one may end with the name of the conversation. What it suggests
  is pale, and its own cursor lies over the first sign of that. Before an answer that can be
  chosen the same sign stands further to the right. Seen in both looks, at a permission, at the
  end of the plan mode and at a question with choices (2026-12-28).
- What is pasted into a question about a permission is no answer. It lands in the line behind
  the question. 500 signs were seen in the line after 30 to 40 ms, and Enter sent them.
- It hears a click with Ctrl like any other (`ESC[<16;…M`).
- It asks git by itself, also with `-c log.showSignature=false`: whoever counts what we start
  has to look closer.

### What it calls a conversation, 2026-12-29

- The name stands in three places: in the listing, in the file of the conversation (lines
  `custom-title` for a given one and `ai-title` for one that is made up), and in a record beside
  that file, `<session id>/custom-title.json`: `customTitle`, `by`, `at`. 2.1.326 wrote the name
  alone there, 2.1.331 all three.
- Started without a name the listing says `shop-web-39`: the folder and two signs, never the word
  of anybody. A second after the first words it says a title, and so does the file.
- Started with `--name` it gets no title any more, also not after `/clear`: the name goes on. So
  whoever gives it one that nobody has thought of takes the title away.
- `/rename`: the name at once and `by: user`. The same name again: nothing in the listing, a newer
  time in the record. `/branch`: a new id, `by: auto`, and `forkedFrom` in the lines of the file.
  `/branch <name>`: `by: user`.
- `/clear` begins a new file at once. A given name goes along (`by: carried`), a title stays in the
  listing until something is said. `/clear <name>` names the one that is left, not the new one.
- `/resume`: id and name change together, but when that conversation has no name the listing goes
  on with the one before. `/compact` changes neither.
- `--resume` with `--name` writes that name into the file and leaves the record as it was. So the
  name a person has given is still there after our versions up to 0.1.3.
- Two open conversations with one name: the second gets two words more, `by: collision`. When it
  was started with that name there is no such record.
- What tells `/resume` from `/clear` and `/branch` is the age of the file: it is older than the
  change, and the others are born with it. File and record are there when the listing shows the
  new id, 125 to 180 ms after Enter.
- It looks for a name itself in the last 64 KB of the file, then in the record, then in the first
  64 KB: one 20 KB before the end was found, one 300 KB before it was not.
- The file moves with the conversation (`/cd`, a worktree of its own) and says so in a line
  `relocated`. `shop-api` and `shop\api` lie in one folder there.
- Its own list (`/resume`) shows the conversations of the folder with the youngest file first; a
  file that was only touched goes to the top. An own list, read from the files as `own-list.ts`
  does it, had the same rows: a name, first words, a command of the project, after `/clear`, off
  a branch. It leaves out `claude -p` (`entrypoint: sdk-cli`), what began with `/loop`, and what
  `/cd` has taken to another folder. One that has gone to a worktree of its own is there too.
- 400 conversations of 0.7 MB each: 0.5 to 0.9 s for the last 200 that are shown, and nothing
  else in the program waits longer than 15 ms for it.
- A command of the person is a line with `<command-message>`, `<command-name>` and `<command-args>`,
  one for the shell `<bash-input>`. `/clear` leaves such a line in the new file with
  `rowSource: local`.

### What stands on its screen when it stops, 2026-12-29

Seen at 200, 160, 120 and 90 columns, in both looks, with a scripted model.

- What it says begins with `●` at the left edge, and every row after that stands two signs further
  in. The next sign at the left edge ends it: `✻ Baked for 0s · done 4:48 PM` (gone with
  `showTurnDuration: false`), `∷ API Error: …`, `∷ Interrupted · What should Claude do instead?`,
  `※ recap: …`, the frame `╭─` with "Resize your terminal to at least 110 columns to show the
  diff panel", the `▔` above a window of its own. An answer without words leaves nothing there.
- What it has done begins with `●` too and has a row with `⎿` below it. These begin so and have
  none: `● Background command "…" completed (exit code 0)`, `● Task "…" still running in
  background` (below a compaction), and the survey `● How is Claude doing this session? (optional)`,
  which came after 10 minutes, 2.6 s after the end of a turn, and in the ordinary look 3.4 s after
  Enter.
- A hook of the person that fails at the end of a turn, or blocks it, stands between the answer and
  the time: `∷ Ran 1 stop hook` with `⎿ Stop hook failed` below. Older versions had `●` there (reports
  on GitHub). What a hook says (`systemMessage`) hangs on the answer itself: `⎿ Stop says: …`.
- Code, a table and a list stand as text, a link without its address, a quotation behind a pale `▎`.
  The words of the person begin with `❯` at the left edge; when an answer is longer than the full
  screen they stay in the first row.
- Its panel of changes stands behind a `│` in one and the same column of all rows, from the first
  to the line above the one to write in. It opens when the agent has changed a file.
- The recap came 181 s after the terminal had lost the focus.
- Scrolled up in full screen, the last row above the line to write in says `Jump to bottom
  (ctrl+end) ↓` or `1 new message (ctrl+end) ↓`.
- A command that needs a permission stands between two rows of `╌`, below its title (`Bash
  command`) and what it is for; a long one has `│` before each of its rows. Below that is a
  question (`Do you want to proceed?`, `Do you want to make this edit to cart.ts?`, for a plan
  `Would you like to proceed?`) and then the answers, the first of them behind `❯`. A question with
  choices stands right above them, without the `╌`.
- `/btw` and `/status` make the list say `waiting` with `dialog open`, also when a turn ends
  below them: `idle` comes when they are closed.
- `/compact`, and a conversation that is made shorter by itself: `busy`, then `idle`; the same
  `sessionId`, the same name. Below the command stands `⎿ Compacted`. When it comes by itself in the
  middle of a turn nothing is left of it in full screen. The ordinary look is drawn anew: `∷
  Conversation compacted` on top, below it the last old answer once more.
- After an hour of rest it may make a conversation shorter by itself, `Compacted while idle`
  (documentation). A conversation that the scripted model counted as 230 000 tokens rested for 66
  minutes in both looks, and nothing came but the recap.
- Words sent while it works, or while it makes a conversation shorter: it goes from one to the other
  without a moment of `idle`.
- With up to ten agents at once `working` was known 0.2 to 1.2 s after Enter, and `idle` 0.2 to 1.9 s
  after Esc, with a command in the background 1.6 to 1.9 s in five tries.
- Esc before the first word of an answer puts the words of the person back into the line and takes
  them off the screen: the last answer there is an old one then, and so is a row with `∷`. Not every
  one of these is an error of the service: a hook that fails at the start leaves
  `∷ SessionStart:startup hook failed` (2026-12-30).
- With neither `TERM` nor `WT_SESSION` in its environment, as after a start from a shortcut, it draws
  `>` in the place of `❯`, before the words of the person and before an answer to choose
  (2026-12-30).
- Where the screen was drawn anew there may be blanks behind the words of a row (2026-12-30).
- With a command in the background a question about a permission is `waiting` like any other.
- `/plan` writes the plan into the conversation. The panel for it, which the documentation has since
  2.1.346, did not open at 160 columns, and the list of the built-in plugins does not name it.

### Tools of a server (MCP) that is named at the start, 2026-12-29

Seen with `--mcp-config=<json>`: `type: http` on 127.0.0.1, a key in a header that names a variable
(`${NAME}`), `alwaysLoad: true`, `discoveryCache: false`.

- It asks `server/discover` and `tools/list` about 0.15 s before its first question to the model,
  and does not wait for the answer. Started with first words, that question had the tools in none
  of 20 starts: it says that the server is still connecting. The next one, in the same turn, has
  the tools and the instructions, also with 9 of 16 processors busy. After going on with a
  conversation the first question had them 5 times in 7. No switch for a window makes it wait
  (documentation).
- The tools that come later are marked `defer_loading`, and those it had stay as they were. With
  `alwaysLoad` it shows them to the model by a block `tool_addition` each and says that they are ready
  to use. Without it the model is told to look for them with `ToolSearch`.
- After `/tui`, in both directions, the tools are there.
- **It asks the person also about a tool that is declared harmless** (`destructiveHint: false`,
  `openWorldHint: false`). `--allowedTools=<tool>` stops that, but not in the plan mode, and a rule
  of the person for this tool, `ask` or `deny`, holds all the same. The question shows every field
  of the call. With `bypassPermissions` nobody is asked, with `dontAsk` the call is refused. Without a
  word in its settings it starts with `auto mode on`, where a judge decides (documentation).
- A call that took 45 s was waited for.
- With `HTTP_PROXY` and `HTTPS_PROXY` it goes through the proxy to 127.0.0.1 too, and the server is
  never asked. With `NO_PROXY=127.0.0.1` it is.
- Its start is not slower: 0.5 to 1.7 s to the first question with the server, 0.5 to 2.1 s without
  one, six starts each.
- Tabs in the first words arrive. It sends no `Origin` to such a server, and neither does Codex.
- One word behind `--` that is the name of a command of the program runs that command: `claude --
  auth` shows how `claude auth` is used, and its help lists `update` and `install` too. With a
  space behind the word, or in a sentence, it is the first message.
- `NO_PROXY` without a proxy changes other programs: Python 3.12 finds something in the environment
  then, and does not look at the proxy in the settings of Windows any more.
- It keeps a `POST` with `subscriptions/listen` and `toolsListChanged: true` open. After
  `notifications/tools/list_changed` there it asks for the list at once, also when nobody had said
  anything for 635 s (2027-01-01).

### A command it does not know, 2026-12-31

- `/review-the-code now`, pasted and sent, leaves its line. The screen says `∷ Unknown command:
  /review-the-code`, and with words behind it also `∷ Args from unknown skill: now`. The model hears
  nothing of it, and it stays `idle`. With a space before the slash the model gets it as a text.
  So does a text of several rows that is pasted, whatever its first row begins with (2027-01-02).
- It says so 138 to 267 ms after Enter, and just so when the command is its first message. On a Mac at
  GitHub it called itself busy for about 0.1 s before that (2027-01-01).

### What is sent to it, on its screen and for its model, 2027-01-01

- 45 to 140 ms after Enter the line is empty, and the whole command stands above it at the left edge,
  `❯ /review-code SHOP-1`, also while it works. Chosen from the list, the line has had only `/review-p`
  and above it stands `❯ /review-plan`. Tab completes and sends nothing. The turn begins 0.4 to 0.5 s
  after Enter.
- What was sent while it worked goes by itself when its turn is over. Its last answer stands there alone
  for 0.72 to 0.83 s, and whoever wants to read it has no longer.
- A paste of many rows (`ESC[200~`, rows with `\n`, `ESC[201~`) is one message. It stands in the line as
  `[Pasted text #1 +17 lines]`: so many rows come after the first. 203 rows and 8000 signs came word
  for word, quotation marks, `$`, `&`, the backtick and Cyrillic among them, when Enter waited until
  that stood there.
- The model gets it between `<pasted_content id="…">` and an end with the same number. The program
  tells it that such a text comes from somewhere else, and that of a message with nothing else in it
  the whole is the wish of the person.

### Its models, 2026-12-31

- `claude -p` with `--input-format stream-json --output-format stream-json --verbose` answers the
  control request `initialize` with the list of its models, and asks no model for that. Each has the
  word for `--model` (`value`), the whole name (`resolvedModel`), one for people and its efforts.
  That took 0.9 to 2.3 s. With a key and without the network it took 20.6 s, and without a key it
  came at once.
- With `--strict-mcp-config`, `--setting-sources user` and `{"disableAllHooks":true}` the question
  starts no server and no hook of the person. Without `--setting-sources user` a folder that names an
  `apiKeyHelper` has it run by the question alone. With `--no-session-persistence` no conversation is
  left behind.
- The row `default` does not say which model the person has set there.
- `--model` and `--effort` hold for one run. A model nobody knows is refused at the first question,
  and an effort nobody knows is passed over without a word. `CLAUDE_CODE_EFFORT_LEVEL` is stronger
  than `--effort` (by its documentation, not tried).
- `--resume` goes on with the last model of the conversation, and not with its effort.
- Every answer in the file of a conversation names `requestedModel` and `effort`. What the program
  says itself (`<synthetic>`) has no model. A large window (`[1m]`) is not written there.
- With the call of a tool it sends its number (`claudecode/toolUseId`). The line with that number is
  in the file 70 to 80 ms later, and names the model of just this turn, also after `/model`.

### For which paper it draws, 2027-01-02

- `--settings={"theme":"light"}` holds for one run and counts for more than what the person has chosen:
  the strip behind their words is `#f0f0f0` then, and `#e8e8e8` with `light-daltonized`. Without it the
  strip is `#323232`. Their `settings.json` stays the same, byte for byte.
- `auto` is dark here: its question for the colour of the paper comes back from the console of Windows
  without an answer. With `COLORFGBG=0;15` it is light, and with `15;0` dark. Without `auto` nobody asks
  that name.
- A `theme` in `.claude.json`, where it stood in earlier versions, still counts when no settings name one.

### Messages from one session to another, 2027-01-02

With a scripted model, and an addition of our own (a folder with `.claude-plugin/plugin.json`,
`hooks/hooks.json` and a module) that is named with `--plugin-dir` for one run.

- It starts without a question and without a trace on the screen. It writes `tsconfig.json` and
  descriptions of its interface into that folder, 1.3 MB. What the agent starts itself, another
  Claude Code for example, has no such addition: nothing in its environment names it. But it
  has everything else of the environment.
- `$.session.send({ to: { sessionId }, text })`: the other one hears it after 0.03 to 0.3 s. At
  rest it begins a turn with it. At work it hears it with its next step. While it asks whether
  it may do something the question stays, and it hears it after the answer. What is begun in
  its line stays. Its model is told from whom it is, and that it comes from another session
  and can allow nothing. On the screen stands `› Message from @name:` and the first row.
- One that was stopped with Esc begins a turn with it all the same. What comes within a tenth of
  a second after Esc begins none, and is heard after the next turn of the person.
- What comes with the last words of a turn begins another one 0.1 s after them. A question in
  them moves up, and nobody has answered it. So it is with both ways.
- An addition hears of a message before it is queued, and may keep it out: a hook on
  `session.receive` that answers `{ consumed }`. Its `origin` names the addition that has sent
  it. The sender hears all the same that it was delivered. A message that is to be held comes by
  there first, before the person is asked.
- There is a next step for certain only after all tools of a reply. What is queued at the end of
  the first of two is heard only after the second, and when the person says No to that one the
  agent begins another turn with it half a second later. `classic.PostToolBatch` comes once after
  all of them, and not at all after such a No. Its hook may hold the next step, and that hears
  what is queued in that time. Held for three seconds nobody sees anything of it. Tools of helpers
  come by there too, with an `agent_id`.
- After Esc `turn.complete` says `aborted` at once. After a No of the person to what a tool is to
  do it says `answer`, like after any other turn. But in the hook of that tool, on `tool.call`,
  the signal of `next` is aborted, both times.
- `$.prompt.submit({ text, wait: false })` says something to its own agent, with the name of the
  addition: `› Prompt from the … plugin`, and the text behind `❯`. It answers when that has
  entered the conversation, in the middle of a turn with the next step, or that it was thrown
  away. A command with a slash does nothing.
- In the module of an addition `$` may only be given to functions that stand at the top of the
  file. Otherwise the whole module is not loaded, and nothing on the screen says so.
  `claude plugin validate <folder>` does.
- In the file of the conversation the `origin` of the first is `peer` and of the second `plugin`.
- After `/clear` and after going back to another conversation there is another id, and no new
  `session.start`, only a `session.end`. What is sent to the old one is refused at once.
- When one of the two asks before it does something and the other does not, the message is held,
  both ways, although it counts as delivered. The list says `waiting`, `permission prompt`. The
  question is called `Held message from another session`, and the first answer is `Deny`. The
  sender is told so, and begins a turn with that; once more when it is denied. After five
  minutes it would be thrown away. With `CLAUDE_CODE_USER_DIALOG_TIMEOUT_MS=0` it was there
  after six.
- `crossSessionInbound` is `accept`, `hold` or `refuse`. Of all its settings the strictest counts
  (documentation). It knows such additions since 2.1.287 (changelog).
- It tells the programs it starts four names more than we knew: `CLAUDE_CODE_CHILD_NOTES_DIR`,
  `CLAUDE_CODE_SESSION_ATTENDED`, `CLAUDE_CODE_STARTER_READS_FOLDER_SETTINGS`, `CLAUDE_EFFORT`.

## Codex 0.129.0 and 0.180.0, Windows 11, 2026-12-27

Where no version is named it was seen with 0.129.0. Both pass the exam. 0.129.0 offers the
newer one on its first screen, and "Update now" is chosen already.

- `-c tui.terminal_title=['activity','run-state','session-id']` works for one run
  and changes nothing at home. Titles: `Ready | <id>`, `<spinner> Working | <id>`,
  `[ ! ] Action Required | <id>`, blinking with `[ . ]`. In its sources there are
  also `Starting`, `Thinking` and `Waiting`, the last for a command in the
  background.
- Esc during a turn and Esc on a question give `Ready` within 20 ms.
- `Waiting` means a command in the background is running, not a question.
- The question at the end of plan mode leaves the title at `Ready` (sources).
- `/new` changes the id in the title.
- The id in the title is cut to 29 characters and `...`. The whole one is in the
  name of `sessions/YYYY/MM/DD/rollout-<date>-<id>.jsonl` under `CODEX_HOME`. The
  file appears with the first task. `codex resume <whole id>` brings the
  conversation back.
- A folder nobody trusted: a question on the screen, and no title of its own. While
  nobody is signed in a moving picture is drawn above it: 410 pieces in 8.5 s and never a
  pause of 0.1 s. Whoever is signed in sees the question alone, and nothing moves. After a
  No it clears the screen within 0.1 s and ends a second later, with the code 0 (2026-12-30).
- Beside ten other agents, with every processor busy, 500 pasted signs may not be drawn after
  3 s. They are not lost: an agent that was held still for 5 s had drawn them after 5.5 s,
  and Claude Code just so (2026-12-30).
- It takes the path of a picture for the picture only when nothing else comes with it. Two
  pastes one after the other are one text for it. When the next one waits until the first is
  seen in the line, after 0.12 s, each becomes a picture. In the first seconds after the start
  even one may stay a path. Claude Code takes several at once (2026-12-30).
- Hooks work, but on Windows each of them starts PowerShell. We do not use them.
- Keys that come faster than a person types are taken for a paste, and in a paste Enter
  begins a new line.
- Since 0.157.0 it works through a server in the background that outlives its window. Any
  `-c` but a few keeps it in its own terminal (sources of 0.180.0, `config_exclusion`), and
  we always give it one. No process was left after the window. Started without one it left two that
  went on (2026-12-29). `--no-daemon` says the same, but 0.129.0 does not start with it.
- A command shares the console with it and can name it: `cmd /c title x` and PowerShell
  came through for about 80 ms. Not seen with 0.180.0.
- 0.180.0 asks after `/new` in a git repository where the conversation is to work, and the
  title says `Ready` meanwhile.
- 0.180.0 fetches its plugins with git when it starts, and that goes on after the window
  is closed. `[features] plugins = false` in `config.toml` prevents it.
- 0.180.0 does not start with `approval_policy = "untrusted"`.
- The line where one writes to it begins with `›`, with `»` when it is told to try as hard as it
  can (sources of 0.180.0). The same sign stands before what was said earlier and before an
  answer that can be chosen, but only in the line the cursor is seen: at a question it is hidden.
  What it suggests is pale (0.129.0 and 0.180.0, 2026-12-28).
- **A letter that is pasted into a question about a command counts as a key**: after `y yes 1` the
  command ran, in both versions. Nothing may be put there while it asks.
- 500 signs were seen in its line after 250 to 360 ms, and Enter sent them.
- While it works it moves the cursor about, and for a moment that stands below what the person has
  said before: whoever looks then takes that for its line. Looked at twice a second it was so in 5
  of 24 turns with 0.129.0 (2026-12-29).
- It breaks a long path into rows by itself, also before the edge, at a hyphen, and nothing says
  that they belong together. What it has read it may name by the last part of the path only
  (sources, `short_display_path`).
- 0.129.0 does nothing at Ctrl with a letter while the keyboard of the person is set to a language
  without Latin letters. 0.180.0 does. The bytes that reach the console are the same.
- **With a Russian keyboard 0.129.0 loses 15 of the 32 signs of the plain one**, written as they are:
  `# $ & ' < > @ [ ] ^ { | } ~` and the backtick. Of 2160 pasted signs of code 1740 came, and nothing
  said so. As events all of them come, and sooner: 2160 after 1.4 s and not 2.1, 19 440 after 11 s
  and not 17. 0.180.0 and Claude Code lose none, and a paste takes them as long as before (2026-12-31).
- After Enter there is no line for a moment, while it draws: for 13 ms in 1 of 7, in both versions, and
  longer on a busy computer. Whoever looks just then takes that for words that have gone (2026-12-31).
  After another size of its terminal 0.129.0 hides the cursor for 16 ms on a free computer, and for up to
  530 ms when six of them draw beside 24 programs that only count (2027-01-01). On a Mac at GitHub no line was
  to be seen for more than half a second once.

### What it calls a conversation, 2026-12-29

- `thread-title` in `tui.terminal_title` shows the name at the end of the title, cut to 48 signs.
  Without a name 0.129.0 shows nothing there. 0.180.0 shows the id, then the first words, then a
  title the model has made up.
- As long as there is no name 0.180.0 gives the first words in its place, one line of 60 signs with
  `…` at the end; 0.129.0 gives nothing.
- `/rename`: the name at once. `/fork`: a new id, in 0.180.0 with the name of the one before.
  `/new`: a new id and no name. `/resume`: id and name together.
- Nothing says who has given a name, neither the title nor its server.
- `codex app-server` answers `thread/list` in 0.2 to 0.9 s with the whole name, the first words
  (`preview`), the folder and the times in seconds, also while a window of it is open, and also for a
  conversation that is 1.5 s old. It answers with 25 when no number is said and with 100 at most.
- `thread/read` with the whole id says the same of one conversation, however old it is, and refuses
  when there is no such one (`thread not loaded`).
- It has to be talked to: when its input is closed at once it answers nothing. It says its own
  version in the answer to `initialize` (`gripterm/0.180.0 (…)`), and is gone 20 to 26 ms after its
  input is closed.
- The newer one lists the conversations of all models and of the account that is signed in only
  when it is asked so (`modelProviders: []`, `currentAccountOnly: true`), as its own list does.
- At its start it calls github.com and chatgpt.com. With a proxy nobody listens at it answers as
  fast, and nothing goes out.

### What stands on its screen when it stops, 2026-12-29

Seen in both versions at 120 and 90 columns, with a scripted model.

- What it says begins with a pale `•` at the left edge, and the rows after that stand two signs
  further in. So do `• Edited 2 files (+3 -1)`, `• Proposed Plan`, `• Context compacted` and
  `• Model changed to …`. `• Ran …` and `• Working (…)` have a bright one; in 0.180.0 what it has
  run is pale as a whole and has no `•`.
- Below an answer 0.180.0 writes `Worked for <1s • 4:44 PM`, all of it pale, and at times
  `└ Tip: …`, of which only the sign is. Both stand two signs further in, like the answer itself.
  0.129.0 writes nothing there.
- A mishap begins with `■` at the left edge, a warning with `⚠`, a refusal with `✗`. A mishap that
  is longer than a row goes on at the left edge, without a sign, and what the service has said in
  JSON stands there as it came (2026-12-30).
- 0.180.0 fills the screen: the words of the person stay in the first row, scrolled up the last row
  says `↓ Back to bottom · esc`, and `/status` lies over the end of the answer until Esc, while the
  title goes on saying `Ready`.
- A command that needs a permission stands behind `$`, its next rows one sign further in, below
  `Would you like to run the following command?`. For files the question is `Would you like to make
  the following edits?`. A question with choices stands above them, below `Question 1/1`. All three
  are `Action Required`.
- The plan mode ends with `Implement this plan?` and three answers, and the title says `Ready`. The
  key `1` begins the work without Enter; `3` and Esc take the question off the screen, and the title
  says nothing of that. `n` refuses a command like Esc.
- On a busy computer 0.129.0 said `Ready` more than 0.7 s before the answer was drawn.
- `/compact`, and a conversation that is made shorter by itself: `Working`, then `Ready`; the number
  stays.
- `Working` is known 13 to 140 ms after Enter or Tab, `Ready` 12 to 30 ms after Esc, in 0.180.0 135 to
  207 ms. There Esc at a question brings `Working` first.
- Words that wait for the end of a turn (Tab), or were sent while it makes a conversation shorter:
  0.180.0 says `Ready` for 38 to 72 ms before it goes on with them, 0.129.0 does not. Those sent with
  Enter go into the turn that is under way.

### Tools of a server (MCP) that is named at the start, 2026-12-29

Seen in both versions with `-c mcp_servers.<name>.url="…"` and
`-c mcp_servers.<name>.bearer_token_env_var="…"`.

- 0.129.0 begins with a `GET` and goes on at once when that is refused with 405. With an open answer to
  it the start took 15 s longer (2027-01-01).
- It asks `initialize` and `tools/list` and waits for the answer: the first question to the model
  has the tools and the instructions, in 6 of 6 starts, after going on with a conversation, and in
  0.129.0 with every processor busy. The start is not slower, but the first one was, by 0.5 s.
- A model of the newest kind (`gpt-6-sol` in 0.180.0) finds them inside of a tool that runs a
  script, `exec`: `tools.mcp__gripterm__open_terminal(…)`. Until it looks there it knows the name
  of the server and **the first 247 signs of its instructions**. `gpt-5` gets the tools themselves
  and all 1400 signs, in both versions.
- When a call takes longer than 30 s such a script goes on by itself, and the model hears
  `Script running with cell ID 1` and has to ask again. Without scripts 45 s were waited for.
- It asks the person about a tool with `destructiveHint: true` and not about one with
  `destructiveHint: false` and `openWorldHint: false`, also out of a script. **The question shows
  three fields, the first ones by the alphabet**, and 60 signs of each. The whole call stands above
  it in 0.129.0 only.
- `approval_policy = "never"`: in a sandbox 0.129.0 asks about such a tool all the same, and
  0.180.0 refuses by itself (`MCP tool call requires approval, but approval policy is never`). With
  `sandbox_mode = "danger-full-access"` both call it.
- `[mcp_servers.<name>]` with `enabled = false` and any `url` in `config.toml` switches the server
  off, although we name it. Without a `url` it does not start outside of our window:
  `invalid transport`. Its `app-server` answers in both cases.
- Two at once, with one home and a key each: every call came with the key of its own window.
- With a proxy in the environment it is as in Claude Code: the server is asked only with
  `NO_PROXY=127.0.0.1`.
- One word behind `--` is the first message in both, also `login` and `features`, which are
  commands of the program.
- First words arrive letter for letter in both: rows, tabs, quotes, `%PATH%`, Cyrillic, a beginning
  like `--`, and 7889 signs.
- 0.180.0 offers a newer model before it begins (`Try new model`, `Use existing model`), without a
  title of its own. The first words wait behind that and arrive after the answer.

### A command it does not know, 2026-12-31

- Both keep `/review-the-code now` in the line and say `• Unrecognized command '/review-the-code'. Type
  "/" for a list of supported commands.` after 0.06 s (0.129.0). The cursor stands before the first
  sign then (0.129.0) or behind the last one (0.180.0), so `Ctrl+U` does not empty the line in both.
- `Ctrl+A`, a space and, 60 ms or 250 ms later, Enter send the same line to the model as a text, in
  both, three times of three.
- On a computer with far too much to do (20 programs that only count beside six windows with two agents
  each) Enter after 250 ms came before the space, or the space was not seen yet: 9 of 12 trials failed.
  When Enter waits until the space is seen, 9 of 12 went, and in the other three the words themselves
  had not been drawn within 10 s. Alone it draws pasted words after 0.13 s, there after 0.7 to 6.3 s.
- On Windows 0.129.0 takes no `Ctrl+U`, `Ctrl+A`, `Ctrl+E`, `Ctrl+K` and `Ctrl+W` in its line, whether the
  words in it were typed or pasted. 0.180.0 takes them. Home and Backspace work in both.
- 0.180.0 does not come up in a folder of its own with a long path: the socket of its server has to be
  `shorter than SUN_LEN`.

### What is sent to it, on its screen and for its model, 2027-01-01

- `$review-p` and Enter at its list of skills puts `$review-plan` into the line, after 62 ms at most, and the
  next Enter sends it. Who presses twice at once sends `$review-p`. The turn begins 30 ms after
  Enter in 0.129.0 and 0.4 s after it in 0.180.0.
- What was sent stands above the line behind `›`. While it works it stands behind `↳`, below `• Messages
  to be submitted after next tool call`, and there Tab sends too.
- While 0.129.0 works its line is read wrong for 15 to 50 ms at a time: as words of before, or as the row
  with the name of the model.
- A paste of more than 1000 signs stands in the line as `[Pasted Content 5736 chars]`, and the next one of
  that length has ` #2` behind it (sources). 8000 signs came word for word and as one message: after
  0.6 s in 0.180.0, after 4 to 6 s in 0.129.0.
- On Windows nobody tells 0.129.0 that something is pasted. It gets every sign as a key, and takes what
  comes quickly for a paste. More than 60 ms between two signs make two of one (sources,
  `paste_burst.rs`): once the first signs of 8000 stood there as they were, and
  `[Pasted Content 7343 chars]` behind them.
- **So a short row in another alphabet may be sent alone**: of four Russian rows of one word each, pasted
  with `\r` between them, the first three were three messages, and the last stood in the line. With `\n`
  they were one, in one row. Rows that begin in plain letters came as they were. Enter with Shift as an
  event (`ESC[13;28;10;1;16;1_` and the same with `0` for its end) begins a new row in both versions
  and in Claude Code, wherever it stands.
- J with Ctrl (`ESC[74;36;10;1;8;1_`) does that too, as long as the window in front has an English
  keyboard. With a Russian one 0.129.0 loses it without a word, and the rows stand in one: it asks that
  keyboard which letter J is (sources, `get_char_for_key` in crossterm). Enter with Ctrl it loses too.
  0.180.0 and Claude Code hear both. Ctrl+C that somebody types there does nothing in 0.129.0 either.
- A tab in a paste begins a new row in 0.129.0 and stays a tab in 0.180.0. Claude Code makes four
  spaces of it.

### Its models, 2026-12-31

- Its own server (`app-server`) answers `model/list` in 1.3 to 4.3 s: the name for `-m`, one for
  people, the efforts and whether it is hidden. Without the network it names those its version knows.
- With `features.plugins=false` and `features.remote_control=false` it called nobody as long as
  nobody was signed in. As it is it calls chatgpt.com and github.com. What it calls when somebody is
  signed in was not looked at.
- `-m` and `-c model_reasoning_effort="high"` hold for one run. 0.129.0 does not start with an effort
  it does not know, and 0.180.0 starts and sends it as it is.
- `resume` of 0.129.0 forgets both, and 0.180.0 goes on with the last ones.
- At the beginning of every turn it writes both into the file of the conversation (`turn_context`), and
  sends both with the call of a tool (`x-codex-turn-metadata`), also from a script of its own.
- Asked for a yes to a tool it shows the first three fields by the alphabet and no more. So the field
  is called `reasoning_effort`: `effort` would push out the folder.
- 0.180.0 with a model that has a newer one asks the person once whether they want that.
- Two of its servers that began at the same time in an empty home both answered, 28 times of 28 with
  each other. Once before one had failed with "failed to initialize state runtime".

## A stage that an agent names, both agents with a scripted model, 2026-12-31

Claude Code 2.1.358 and Codex 0.129.0, each in its terminal in Gripterm.

- Neither asks the person about `move_to_stage`. Each has the names of the stages and of the people from
  what the tool says of itself, and hears them again when it names another one.
- The line that says that it may go on gets through when the person has allowed that before the end of
  its turn, after a question of its own, after `Esc`, with its screen scrolled up, and after a restart.
- Each lets two others work at stages of their own, at once and one after the other, and its card goes
  after them.

## Keys the agents use with Alt, 2026-12-27

Claude Code: B, D, F, M, O, P, T, V, W, Y, Up, Down, Enter. Codex: B, D, F, R, comma,
point, Up, Left, Right, Enter, Backspace, Delete, and L and H from 0.181 on (sources). The
window takes F, which goes a word forward in the line of both, and none of the others: Ctrl with
the right arrow does the same there, in Claude Code 2.1.358 and in Codex 0.129.0 and 0.180.0
(2026-12-29). With Shift as well none of the three does anything at S, D, J and X (2026-12-29).

The window takes A for the board. None of the three does anything at it, with Shift or without, in a
line with words, in an empty one, in the list of commands and while it works; Alt with B went a word
back in the same run (2026-12-31). At a question of Claude Code any Alt with a letter is Escape first.

## Terminals: node-pty 1.1.0, Windows 11 build 26300, 2026-12-27

- A size given at the start is seen at once. Of two sizes in a row the last one
  stays.
- `kill()` takes the program and all its children within 0.1 s. It also starts a
  helper that always fails here, prints its failure, and five seconds later ends
  whatever has got the number of our program by then. Without the helper the stop is
  as complete.
- Ending only the program itself leaves its children alive.
- A sign that is on no key (a dash, `U+2116`, `U+20AC`, quotation marks) the console turns into Alt and
  a number. Codex 0.129.0 throws that away, typed and pasted, Claude Code 2.1.358 does not. Written
  as a key event (`ESC[0;0;<code>;1;0;1_` and the same with `0` for its end) it reaches both. A sign
  of two places (`U+1F642`) is the other way round: it comes through as text and is lost as
  events. Letters of any language come through as text (2026-12-28).
- **After one such event Escape alone does nothing any more**: the console takes it for the
  beginning of the next event and waits. Claude Code could not be stopped then, Codex could.
  Written as an event too (`ESC[27;1;27;1;0;1_`) it reaches both, 0.180.0 as well (2026-12-28).
- **A console that is closed before its program has come to it leaves the program running**, without
  a terminal: Claude Code, Codex and a plain Node, whenever the stop came at once after the start.
  The console says its first word after 0.12 to 0.15 s. Closed from then on it took the program
  along, 8 of 8. With two whole checks beside each other on 16 processors it had not begun after
  two seconds, every time (2026-12-28), and once in four times not after ten (2026-12-29).
- When the process that owns the terminal ends, its console is closed, and the programs
  in it can say goodbye first. Children go too. Three Claude Codes were gone after
  1.1 s, one that would not listen after 5.0 s. We stop terminals this way. A server
  an agent has left in the background goes within 0.9 s. One that was detached on
  purpose stays, and it also stays after `/exit`.
- The console answers by itself: who it is, where the cursor is, which modes are on. It
  swallows questions about colours, so nobody hears them. The version of the terminal
  and OSC 7501 are handed on to us.
- `useConptyDll` brought the whole process down with a segmentation fault.
- The library reads its output in a thread without error handlers, so a broken pipe of
  one terminal ends the process (sources). In a process of its own for each terminal:
  first words after 0.17 s, a clean stop in 75 ms, about 44 MB each.
- `resize` throws after the program has ended.
- When the program that has started them is killed, the keepers, the agents and the window
  go with it at once: Node ties what it starts to itself on Windows.
- A program that ends by itself is reported about 1 s later.
- A folder or a program that is not there: `spawn` itself throws.
- The console begins a link (OSC 8) while the cursor still stands where it was before: 21 of 492 links
  that Claude Code had drawn. It may end one when the cursor has gone on, at times with the next
  drawing only. What stands there already it steps over (`ESC [ n C`), in 124 of them (2026-12-29).

## Screens: @xterm/headless 6.0.0, @xterm/addon-serialize 0.14.0, 2026-12-27

- The library asks what leads somewhere in a row when the mouse comes to that row, and goes by the
  answer until the mouse leaves it, whatever is written there meanwhile (`Linkifier.ts`,
  2026-12-28).

- A picture taken with `serialize` brings back the text with its colours, the
  alternate buffer and the place of the cursor. It **loses** the hidden cursor
  (`?25l`), the way the mouse is reported (`?1006h`), the scroll region and an open
  synchronized update (`?2026h`). The parser can be asked to show these on the way
  in, so they can be remembered and added.
- The cursor of such a picture is led to its place from the end of the last row. When that row is
  full to its edge the cursor waits behind the last cell there, and comes out one cell too far to the
  left (2026-12-30).
- `ESC c` does not bring back a cursor that was hidden, `ESC [ ! p` does (2026-12-30).
- An empty `write` calls back exactly between two pieces of output. If the first
  piece ends inside an escape sequence, a picture taken there is wrong all the same:
  the rest of the sequence is then printed as text.
- Without `@xterm/addon-unicode11` switched on, `✅` and `🙂` take one cell instead of
  two, and everything after them is off by one. Both sides need it.
- It answers `ESC[c`, `ESC[6n`, `ESC[>c` and `ESC[?…$p` by itself.
- It reads about 9 million characters a second. A terminal gave about 3.5.
- A picture has the words of a link and not its address. The parser shows the address on the way
  in (OSC 8), and between its beginning and its end stand the words (2026-12-28).
- Reading the names of files off 43 rows takes 0.7 ms, off 200 rows 2.9 ms (2026-12-28). All that we
  want to know of 50 rows takes 4 ms, and of 200 rows 8 to 12 ms (2027-01-01).
- In the browser a link that is looked for by a provider is shown only when the mouse stands at the
  same sign as when it was asked. Another sign of the same row does not ask again (sources of
  @xterm/xterm 6.0.0, `Linkifier`; seen with Codex 0.180.0, 2026-12-28).

## The window: Edge with `--app`, 2026-12-27

- With a profile folder of its own, `--no-first-run`, `--no-default-browser-check` and
  `--disable-background-mode` the process lives exactly as long as the window and
  ends with code 0 when the window is closed. Without the three it was not tried.
- `beforeunload` asks before closing, in the language of the browser, and only after
  somebody has clicked or typed in the page. "Stay" keeps the window.
- It opens in about 2 s.
- It writes down where the window stood, under `browser.app_window_placement` in
  `Default/Preferences` and the name of the page, `127.0.0.1_/`. Every point in that name is one
  step further in there, and for the next window the whole name is looked for. So nothing is found,
  and every window opened at 10, 10 with 1265 × 1372 on a screen of 2560 × 1392: 4 of 4. With the
  entry moved to the whole name it stands where it was closed, as large as it was, over the whole
  screen too, and the size below that is kept: 11 of 11, three of them started as the shortcut does
  it (Edge 159, 2026-12-29).
- With `__COMPAT_LAYER` in its environment the first process ends with code 0 after 50 ms
  and the window goes on in another one. Windows gives that variable to editors, and
  their terminals hand it on (Edge 159). Without it the first process stays.
- `--disable-renderer-backgrounding` and `--disable-backgrounding-occluded-windows` are
  there so that a window behind another one goes on counting. Not tried by hand yet.
- `--headless=new` beside `--app` gives the same page without any window. The process
  does not end with its last page then. Tests use it.
- The page may not read the clipboard until the person says yes, once for every address
  and port. With `profile.content_settings.exceptions.clipboard` for `http://127.0.0.1,*`
  in `Default/Preferences` it may on every port, and Edge keeps the entry.
- A minimised window is not put to sleep: with the limit of Edge set to 30 s, a tab in the
  background froze after 30 s and our window answered every second for 95 s (without a
  screen).
- The menu of the browser offers a search for what is marked and the source of the page.
  Both open an ordinary window in the same process (sources of Chromium; not tried in
  Edge), so the page lets no menu open.
- An app window keeps no keys for itself, so Ctrl+W, Ctrl+N and Ctrl+T reach the
  page (sources of Chromium, `IsReservedCommandOrKey`; not tried by hand yet).
- With `zoom` on the whole page and the reverse of it on the terminal the page fills the
  window to the pixel, and a double click marks the word it points at: text of 10 to 32
  pixels, all the rest at 80 to 200 percent (Edge 159).
- A new profile folder signs in by itself with the Microsoft account of Windows, and begins to
  fetch what it knows of the person: 2 of 2. With `--disable-features=msImplicitSignin` it does
  not: 3 of 3, with the network and without. `--allow-browser-signin=false` changes nothing,
  `--disable-sync` leaves the account in, and a folder that is signed in stays so (Edge 159,
  2026-12-28).
- Edge hangs a blue dot on the cursor of a terminal, its offer to help with the writing.
  `writingsuggestions="false"` on the page takes it away, being signed out does not (Edge 159,
  2026-12-28).
- Cascadia Mono draws `U+2116` so small that nobody can read it. In Consolas it can be read, and
  it is one cell wide too: with that one sign from there the columns stay where they were, to
  0.03 of a pixel (Edge 159, 2026-12-28).
- The browser gives a page the name of a chosen folder and never its place. The window of Windows,
  opened from PowerShell, is there 0.3 s after the shell has begun, with the compiling of its few
  lines. When it belongs to a window nobody sees, which belongs to that of Gripterm, it lies above
  Gripterm, Gripterm goes on hearing keys and the mouse, and it does so too when the shell is killed.
  It goes with the window of Gripterm. Whether it takes the keyboard at once was not seen: that
  takes a screen (2026-12-28).
- That process shares the keyboard with the thread of our window, because its window belongs to
  ours. When it ended after a choice, no window was active for our thread, and on the screen of
  the owner another program came to the front of Gripterm. A window that is no popup does not
  hand the place on to the one it belongs to. With `SetForegroundWindow` for our window before it
  ends ours is the active one, after a choice and after "Cancel", and on the screen of the owner
  Gripterm stayed in front after a choice (2026-12-29).
- The browser remembers a zoom of its own for `127.0.0.1` whatever the port, so it is still
  there at the next start. It was written into the profile; the keys were not tried by hand.

## The board: Edge 159, 2026-12-31

- With 30 terminals and 100 closed cards it is there 0.18 to 0.3 s after the key when a page opens it
  for the first time: the browser shapes every text then. Later it takes 0.03 to 0.05 s. Fewer styles
  change nothing of that.
- The terminal below gets no other size while the board opens, closes and moves its cards.
- With 0.1.9 on the same data, and then this one again, the list of terminals is whole, and so are the
  files of the workflows. Where the cards stood, the card of a closed terminal and what an agent had
  asked for are gone: 0.1.9 writes the file without them.

## Files and git: Node 24, git 2.45.1, Windows 11 build 26300, 2026-12-28

- Two writes in a row may give a file the same time: 1353 of 2000. So a file is told from another
  by its content.
- `fs.rename` lets a folder take the place of a file without a word. `MoveFileExW` without any flag
  refuses every name that is taken, and lets a name change only its large and small letters.
  Asked through PowerShell it takes about a second.
- The usual way to delete into the Recycle Bin (`IFileOperation`) promises the bin for a file that
  is too large for it and then destroys it (reports of others). `ITransferSource::RecycleItem` moves
  it there or refuses: `0x80270037` for a file of a terabyte, `0x8027003A` for a share of another
  computer. A file and a folder went there in 0.7 to 0.9 s and were whole. A bin that is switched
  off and a USB stick were not tried.
- `git status` writes the index anew and locks it for that moment: then half of the commands of an
  agent beside it failed. With `GIT_OPTIONAL_LOCKS=0` it does not, and `git diff` does all the same
  unless `diff.autoRefreshIndex` is false. With both, 79 commits beside an open panel, none failed.
- What git starts by the settings of a repository when somebody only looks: `core.fsmonitor`, the
  filters, `diff.external`, `textconv`, `gpg.program`. A submodule brings its own unless its
  changes are ignored.
- A copy without all its content fetches what is missing by itself. `GIT_ALLOW_PROTOCOL=none`
  prevents that: git begins to fetch, and no server hears of it.
- `git diff-tree -m --first-parent` shows what a merge has brought into both branches, 2.45.1 and
  2.56.1 alike. So two commits are given to it, the merge and the one before it.
- After every fetch, also one that has brought nothing, git writes down the branches it was told of
  and the address, in `FETCH_HEAD`. After `git clone` it does not. What was sent stands in the log
  of the branch of the server.
- In a copy that follows only one branch git does not write down where another one is, not even
  after it was sent. `git branch --set-upstream-to` refuses there; the two settings can be written.
- Git tidies up inside of `git fetch` on Windows and not after it, unless `maintenance.auto` and
  `gc.auto` are off.
- `merge.autoStash=true` hides what is not committed until the hooks of the merge are done. With
  `--no-autostash` it stays where it is.
- A merge writes over a file that git ignores without a word, and `git pull` does the same. With
  `--no-overwrite-ignore` it refuses and names the file. `branch.<name>.mergeOptions=--squash`
  counts beside `--ff-only`: git says that it is done, and the branch has not moved. At a path of
  more than 260 characters it stops in the middle of the files, unless `core.longpaths` is on
  (2.45.1 and 2.56.1, 2026-12-28).
- Before the first commit `--no-overwrite-ignore` does nothing: files that git ignores are written
  over, and a folder of them goes when a file of that name comes. With `core.sparseCheckout` that
  happens to every file git does not know: it warns, writes over them and says that it is done
  (2.45.1 and 2.56.1, 2026-12-28).
- A merge stops in the middle at a file another program has open: "unable to unlink old". What came
  before that stays, and the next merge takes it for changes of the person. To give such a file the
  name it has fails with `EBUSY`, and a free one stays as it is by that. A program that runs and a
  library in use can get another name, and nobody can take them away: to open them for writing
  fails (2026-12-28).
- When a file comes in the place of a submodule, git takes the whole folder away, with what was
  changed in it and with commits that were never sent (2.45.1 and 2.56.1, 2026-12-28).
- With `diff.autoRefreshIndex=false` a `git diff --name-only` also names files whose text is the
  same and only their time is not. `git hash-object --stdin-paths` compares the texts (2026-12-28).
- `git push` sends all the server does not have, also a commit somebody has taken back there. With
  `--force-with-lease=<branch>:<commit>` it refuses with "stale info" when the server is somewhere
  else, before it sends anything (2.45.1 and 2.56.1, 2026-12-28).
- `git clone` makes `refs/remotes/origin/HEAD`, which goes on to show the usual branch after that
  one is gone, and `--remotes` counts it (2026-12-28).
- A fetch that is ended while it writes down tags leaves the locks of some, up to 291 of 1500, and
  then every fetch that brings tags fails (2026-12-28).
- What the hook `pre-push` prints stands on the output git has for its answers, and only the last
  words of git on the other one. When the name of an old branch of the server is in the way, the push
  succeeds, and git does not write down where the new one is (2026-12-28).
- Git LFS logs in by itself in the middle of a merge, and when it is refused half of the files are
  new. After `git lfs fetch` the merge asks nobody. In a copy without all its content a `git diff`
  to the other side brings what is missing.
- `submodule.recurse=true` makes `git push` refuse a commit by its number, unless
  `--recurse-submodules` is given.
- A program that a hook has left in the background holds the outputs of git for as long as it lives:
  the merge itself was over after 51 ms. The daemon of `core.fsmonitor=true` does not hold them
  (git 2.45.1, 2026-12-28).
- The branch has moved and `index.lock` is gone before the hook `post-merge` begins (2026-12-28).
- A fetch and a push that are ended in the middle leave no lock here, 10 of 10. The push may have
  arrived: a server moves the branch before it answers. A merge that is ended leaves its lock.
- Whatever the program that logs in has said, the last words of git are "Could not read from remote
  repository", and nothing was sent by then.
- OpenSSH asks in its console. When nobody sees that, the one of Git refuses at once, and the one of
  Windows waits for ever. With `BatchMode=yes` both refuse after 0.2 to 0.3 s.
- TortoiseGitPlink (TortoiseGit 2.18) takes no notice of `-batch`. It speaks to the person in windows
  of its own.
- Where TortoiseGit is stands in the registry (`HKLM\SOFTWARE\TortoiseGit`, `ProcPath`), and so does
  the program it logs in with (`HKCU\Software\TortoiseGit`, `SSH`). The key for a server stands in the
  settings of the repository, `remote.<name>.puttykeyfile`. Each question takes 0.1 s.
- The words of git are not the same in every version: a repository that is not where it should be is
  "not a git repository" for 2.45 and "gitfile does not point to a valid repository" for 2.56.
- When git is ended, what it has started goes on. Its children have to be found by the number of
  the parent and by the time: numbers are given again. That does not find whoever was started by a
  third who has gone already: of a program that goes on starting others 26 to 32 were left, 5 of 5.
  All of them are attached to the console nobody sees, and Windows names them
  (`GetConsoleProcessList`): none was left, 5 of 5.
- The birth of a process, as Windows tells it, may be some milliseconds beside `Date.now()`.
- A file that is made anew within some seconds after one of the same name has gone has the time of
  birth of that one. Its number is another one.
- A file that is being saved is held for that moment, and whoever reads it just then gets `EBUSY`.
- The window was there after 789 ms before it had files and after 727 ms with them, the middle of 24
  starts each. One start took 0.6 to 2.1 s.

## Starting without a console, Windows 11 build 26300, 2026-12-28

- `conhost.exe --headless <command>` runs a program of the console, and no console is seen. From a
  shortcut with that the window was there after 1.1 to 1.4 s, both agents worked in it, and nothing
  was left when it was closed. What the program prints is seen by nobody.
- `WScript.Shell`, the usual way to make a shortcut, writes a question mark for every letter that
  is not in the alphabet of this Windows, and cannot save into a folder with such a name. The link
  object of `Shell.Application` keeps them all, but only changes a file that is there. An empty one
  is enough.
- Rules that look for malware know `conhost.exe --headless`. One of Sigma, for hunting, takes any
  program that was started so, one of Elastic only when a shell or a script is named beside it. The
  shortcut names Node and `gripterm.mjs`, which the second one lets pass (the rules were read, not
  tried).

## Installing with npm 10.9.9, 11.19.1 and 12.2.3, Windows 11, 2026-12-27

- With the library of terminals inside, the package is 0.5 MB to fetch and 1.7 MB on the disk.
  All three install such a package in 2 to 3 s without a warning, without the network too.
- The library brings `winpty` for a Windows older than build 18309 and does not touch it on a
  newer one. Without it both agents work on build 26300.
- As an ordinary dependency the library is 15 MB more to fetch, and npm 12 does not run its
  scripts and warns of them.
- npm makes a command that runs the file only when its first line is `#!/usr/bin/env node`.
  Without that line the command opens the file in an editor.
- The program built for Node 22 worked with both agents on Node 22.24.0 and 26.15.1. Node 20.20.2
  ended with a `SyntaxError`.
- While a terminal of the installed program runs, Windows lets nobody write over the files of
  its library (`EBUSY`) or delete them (`EPERM`).
- npm remembers what the registry has said for as long as the registry allows, five minutes. A
  version that came out in that time is not found by `npm install -g`, and without the network
  the old answer comes with code 0. `--prefer-online` helps against the first only. With an
  empty memory the version is found, and without the network the code is 1.
- When nobody answers, npm is silent for more than 45 s. Without repeating it says so after 1.7 s.
- A package that is spoiled on its way ends with code 1, and the version before stays.
- An npm that was started without a window hears nothing of a Ctrl+C in the console it came
  from: pressed three times in the middle of an installation, and it finished its work.
- npm replaces the files under a window that is open, warns that it could not delete the old
  ones, and the window goes on. New terminals in it are kept by the new version then.
- npm looks at a new version before it hands it out: about five minutes, 15 and more at times.
  `npm view` does not see it until then, and the same number cannot be published again (GitHub,
  2026-07-28; npm/cli#9889; not seen here).
- PowerShell with the policy `Restricted`, as a new Windows has it, refuses `npm` and `gripterm`.
  `npm.cmd` and `gripterm.cmd` work there.

## On a Mac: macOS 15.7 and 26.7 on GitHub's computers, Chrome and Edge 159, 2026-12-31

Intel and Apple processors did the same wherever both were asked. The protection of the system is
off on those computers, so nobody was asked whether a program may look into a folder.

- **The window.** The browser lives on when its window is closed, so its end says nothing. With
  `--remote-debugging-pipe` it tells over that line within 0.2 s that the page is gone, and ends by
  itself when the other end of the line does. A page that is loaded again keeps its number, and one
  that has fallen is still there.
- **Terminals.** The helper of node-pty 1.1.0, `spawn-helper`, comes from npm without the right to
  run, and then no terminal opens (`posix_spawnp failed`). A terminal that goes takes nobody along:
  Claude Code with a command in the background, and Codex, left within 0.1 s, and a program that did
  not want to go stayed. A command in the background of Claude Code has a group of processes of its own.
- **Claude Code 2.1.358** sets `⏺` before what it says, where Windows has `●`. Both agents name a folder
  by its real name, `/private/var/…` for `/var/…`, and do not know one again that was trusted by the
  other. `/cd` goes to another folder without a question.
- **Codex 0.129.0** has a sandbox of its own there. A command it asks about on Windows it tries in that
  first, and asks when the model wants to be out of it (`require_escalated`).
- **Codex 0.180.0** draws its header and its empty line first, with `loading` where the folder will stand, and
  sets no title before the rest of it is there. On a busy Mac that took up to a minute in 3 of 4 starts,
  0.129.0 a second or two. What it waits for is not known. Its sources show such a draft without a title
  (`tui/src/startup_draft.rs`, read, 2026-12-31).
- **Keys.** `Option` with `N`, `E` or `I` begins an accent although the page has taken the key. `Ctrl` and
  `Cmd` together with a letter, a digit or `←` come to the page and print nothing.
- **The only one on a folder.** A file opened with `O_EXLOCK` is held as long as its program runs, however
  that ends. A socket is a file that stays when its program was killed.
- **git.** Where the tools of the developers are missing `/usr/bin/git` is only a stand-in that offers to
  install them. `xcode-select -p` says where they are (read, not tried).
- **npm** refuses to write where the folder belongs to the administrator (`EACCES`), and the version before
  stays. An update that fails may leave the folder without either: npm says `ENOTEMPTY` when it puts the
  old one back.
- **Starting from an icon.** A program whose only file to run is a script goes by the translator for Intel
  on a Mac with an Apple processor, and so does every universal program that is started from there:
  Chrome showed no window for more than half a minute. One that `osacompile` has made is a real program
  for both processors and runs by itself, and so does what it starts. With `LSArchitecturePriority` a
  script did too, on a Mac that had never seen it.
- What was clicked has `/usr/bin:/bin:/usr/sbin:/sbin` for its `PATH`, `SHELL` and no `LANG`. The shell of the
  person told their environment in 0.1 to 1.5 s, `bash` and `zsh`, with `-ilc`.
- **To the front.** `Target.activateTarget` over the line to the browser takes a window out of the Dock and
  brings it before all others, on macOS 15 and 26. `SetFrontProcessWithOptions` brings the program to the
  front and leaves its window in the Dock. Without a window to show, `activateWithOptions` changed nothing
  on macOS 26.
- **Cmd+Q.** Chrome wants it to be held as long as `browser.confirm_to_quit` in its `Local State` is not
  `false`. With that a press of 0.12 s closed the window of Gripterm on both.
- **Links.** What another program opens in Chrome with `open -a` came into the browser of our window when no
  other Chrome was running, and on macOS 26 also when the other one had been started after it. A Chrome
  that was there before got them itself. They go when the window is closed.
- A computer of GitHub with macOS 26 and an Intel processor stopped answering in the middle of a build, as
  others have reported (actions/runner-images#15596). Those with macOS 15 did not.
