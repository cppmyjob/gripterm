# Gripterm

One window for many coding agents. `gripterm up` opens a window of its own on your
computer. The agents in it, Claude Code and Codex, work in real terminals with full
access to that computer, as if you had started them by hand. The list on the left says
who works, who is free, who needs you and why.

![Four agents work in one window. The list says who needs you and why, and Alt+J leads from one to the next. One opens a terminal for a tester and goes on when it hears the answer.](https://raw.githubusercontent.com/cppmyjob/gripterm/main/docs/pictures/gripterm.gif)

This is an early version, made to be tried.

## What it needs

- Windows 11 on an ordinary 64-bit processor (x64), or a Mac with macOS 15 or newer. On a Mac this
  is the first version: see [On a Mac](#on-a-mac);
- Node 22 or newer;
- Microsoft Edge or Google Chrome, which draws the window. A Mac comes with neither;
- the agents themselves: Claude Code, Codex or both;
- git, for what has changed in a file. Without it the files are there all the same.

## Install

    npm install -g gripterm
    gripterm up

Close the window to stop the agents. The next time the list and the conversations are
there again, and the window stands where you have closed it. Words you have begun to write to
an agent would be lost, so the window asks before it closes, and says above when there are
such words somewhere you do not look.

PowerShell may say that scripts are disabled on this system. The same commands work there
with another ending:

    npm.cmd install -g gripterm
    gripterm.cmd up

`gripterm --version` says which version this is and what it was built from. The settings in
the window say it too.

## Who needs you

The list says for each agent what you would come for:

- **waits for you**: it cannot go on without your answer. The command it wants to run, or its
  question, stands below the name.
- **asks you**: its turn is over, and its last words are a question. That stands below the name
  until you have answered.
- **not seen yet**: its turn is over, and you have not looked. Below stands how its answer begins,
  or what went wrong when its service has refused. It goes as soon as you choose the terminal.

While a command of it still runs it is **working**, also when its turn is over. Only a question
comes before that, and an answer to you that you have not seen.

`Alt+J` leads round: to everybody who waits or asks, back to where you were, then to those you have
not seen, and back again. The number above and on the icon of the window says how many wait or ask.

A question you will not answer goes away with `No answer needed` below it, or `Alt+S`. A press on
`note` beside the name, or `Alt+E` and then `Tab`, writes your own words about a terminal, "waits
for Ben" for example. They stand in the list too, until you take them away. A note belongs to the
conversation: when you have closed the terminal and go on with that later, it is there again.

The next time you open the window the list says who had asked you something, who was cut off at
work and whom you had not looked at, and the terminal you were at is in front. What an agent has
asked or answered is written down nowhere.

Gripterm finds a question by its question mark. An agent that asks for something in another way
only says "not seen yet".

## Terminals

`Alt+N` opens another one. Below the folder stand the last ones you have worked in, and below the
name the conversations the agent has had there. `Enter` begins a new one. The arrows go to an old
one, and `Enter` goes on with it: one that is open already is shown where it is. The arrows go
through the list of the field you are in, and a part of a name finds a folder or a conversation.
The words of a note find it too.

**Model** and **Effort** stay the usual ones of the agent until you choose others. What there is the
agent says itself, a moment after the form opens. Your choice holds for this terminal alone, also the
next day, and your settings stay as they are. When you change it there, with `/model` for example, the
terminal goes on with that the next time. The list says what each was started with.

What stands in **First words** the agent does as soon as it is there: a task, or a command of your
own like `/run-tests`. `Shift+Enter` begins a new line. Words you have begun wait for you when you
leave the form. `New terminal` above an open file, or in the menu of a list, begins with the path
of that file.

Tick `Under …`, and the new one stands below the terminal you were at. A group has one number, that
of its first terminal: `Alt+1` goes there, and `1` again, while you hold `Alt`, to the next one
below it. Those below take one line as long as they need nothing from you. When the work of one is
done, and the answer given that another agent waits for, it is **finished**, and you close it like
any other. For several `Close 3 finished, 1 not seen` stands below the group: that or `Alt+Shift+X`
closes all of them, also the one whose last words you have not seen, and `Alt+Z` brings them all
back. A terminal that you have opened by itself is never closed so.

A terminal is called what its conversation is called. At first that is what you have said there,
then the title the agent finds for it, and with `/rename` or `/resume` in the agent the name you
have given. A press on the name above the terminal, or `Alt+E`, writes another one. `Enter` keeps
it, whatever the agent finds later. The names are remembered with the list, the first words too.

`Alt+X` or `Close` closes a terminal. One that is free goes at once, and for ten seconds `Alt+Z`
brings it back as it was. One whose agent is busy is asked about first.

## One agent opens another

An agent can open a terminal by itself. The new one opens none: when it needs another terminal, it
asks the first. Tell the first one to send its change to testing: it opens a terminal below its own,
gives the new agent its first words and says which answers it waits for, `passed` or `failed` for
example. The new one answers with one of these words when it is done. Gripterm types that into the
first terminal, and the agent goes on:

    Gripterm, not the person: terminal t12 answered: failed

While the first agent works, has asked you something, or you have begun to write there, that line
waits above its terminal, and the list says quietly `1 answer on its way`. An agent you have stopped
hears of it only after your next word to it, and then the list says that. A press on the line above
the terminal takes it away, when you have said it yourself.

**Does the new terminal close?** The agent that opens it says so with `when_done`. With `stay`, the
usual, you close it. With `close` it goes by itself, a few seconds after the new agent has given its
answer and has come to rest, and for ten seconds `Alt+Z` brings it back. It stays all the same when
it ends with a question or an error, and when you have said or noted something there or have started
it again. As long as you have it before you, or are in the middle of something with it, it stays too:
it goes a few seconds after you have turned to another one. Without an answer to give it also waits
until the first agent has read what it has written, and has come back to it when that was a question.
What is still there when you close the window stays until you close it. So tell the first agent, and
not the new one: "open a terminal for the test, and let it close by itself".

**The first agent can close it later too**, with `close_terminal`: when the work there is done, or at
once, also in the middle of it. A line below tells you which agent has closed what, and as long as
the terminal was free `Alt+Z` brings it back. It never closes one where you have taken part: where
you have said or noted something, have stopped the agent, started it again or brought it back. To
allow a command or to give a name does not count. One you are looking at stays until you go on to
another one.

**They can write to each other**, any text and as often as they like, with `send_message` and
`read_messages`. Gripterm types only that there is something, and the agent fetches the words
itself. So it does not take them for yours:

    Gripterm, not the person: terminal t12 has written to you. Call read_messages.

Whoever has answered and gets another message can answer once more: "I have mended it, test it
again". When the first agent has written ten times to the same terminal without a word from you, the
next message waits. The first one asks you then, in red, and below its terminal you say whether it
may go on. Your next word to that agent lets it go on too.

When to do this and what to wait for your own rules say, in `CLAUDE.md` for Claude Code and in
`AGENTS.md` for Codex. For example:

    When a change is ready, open a terminal for codex in C:\work\shop-tests with the first
    words "test SHOP-101" and wait for passed or failed. After failed read report.md there,
    mend what it says, and send it to testing again.

The new agent knows what stands in its folder and its first words. It knows nothing of the
conversation it comes from.

**The new agent works with the same model and effort** as the first one just then, when both are of one
kind. Another agent takes its usual ones. You can say which it should be: "let Haiku run the test, with
low effort". Then the first one names them, and hears which there are when there is none of that name.

**Whether you are asked** is a matter of your permissions, as with everything an agent does. In
Claude Code the name to use is `mcp__gripterm__open_terminal`. Under `permissions` in its settings
`ask` asks you every time, `allow` never does, and `deny` takes it away. In Codex these lines in
`config.toml` take it away, and the answers and messages with it:

    [mcp_servers.gripterm]
    enabled = false
    url = "http://127.0.0.1"

To answer, to write, to read and to close need no permission. In Claude Code `ask` or `deny` with
`mcp__gripterm__send_message` or `mcp__gripterm__close_terminal` changes that.

Agents can have eight terminals open that are not done yet, and thirty in all. Without a word from
you they open no more than thirty one after the other, also when each closes by itself. For you
there is no limit. An agent cannot type into another terminal or give it a name. It reaches nobody
but the one that has opened its terminal and those it has opened itself. First words that would
change your settings, your account or your rights are refused.

A proxy that the environment names does not stand between the agents and Gripterm. One that stands
in the settings of the agent itself does: let it leave out `127.0.0.1`.

## The board: your work by stages

`Alt+A` opens the board, and `Alt+A` leads back to the terminal. It shows how you work, stage by stage,
and where each of your terminals stands. Without it everything is as it was.

![A board with one workflow. The stages go down, and across them stands whose turn it is: yours first, then a column for the PM, the lead and the tester. Each terminal has a card at its stage, with what it does and what it asks.](https://raw.githubusercontent.com/cppmyjob/gripterm/main/docs/pictures/board.png)

`New workflow` takes the stages, one on each line. Or paste any text that has them, or drop a file:
JSON, Markdown and plain text can be read, and what was not taken is said. `Edit` changes them later:
their order, the words for the agent at each, who takes part beside you, which stage may be skipped, and
from where the work goes back. Each workflow is a file in `workflows`, in the folder where Gripterm keeps
its data: `%LOCALAPPDATA%\Gripterm`, on a Mac `~/Library/Application Support/Gripterm`. What you change
there by hand is on the board a moment later, and a file with a mistake costs nothing: the board says in
which line, and shows it as it was.

**Put a terminal on a stage** with `Move` on its card or `M`, or carry the card with the mouse or with
`Shift` and the arrows. In the terminal itself a press on a stage in the line above it does the same.
`Alt+Z` takes your last step back, up to twenty of them.

**The words of a stage**, `/review-code` for example, are offered when you have put a card there. They go to
the agent only when you press `Send`, and you can change them before. `+` at a stage begins a new terminal
there, with these words.

**Whose turn it is.** Carry a card into the column of the PM when you wait for them, or press their name
above the terminal. It stands there, smaller, with how long already, and nothing in it calls you until its
agent says something new. With `Waits for something else…` you wait for a release or another ticket.

**A terminal you close before its work is done leaves its card.** A press on that goes on with the same
conversation. At the last stage no card is left.

**An agent can say where it is.** It has a tool for that, `move_to_stage`, and knows the names of your
stages from it. Its card says who has moved it, and `Put back` is beside that. In your own skills one line
is enough:

    If there is a tool move_to_stage, call it first, with the stage that begins now.

It moves no card but its own, and sets nobody to work with it. Tick `ask me before the next` at a stage,
under `More`, and no agent goes on from there without you: it says `ready for PR`, and you press `Allow`, or
`Not yet` and what is still to be done. Untick `Agents may move their terminals` in `Edit`, and in that
workflow only you move them. In plan mode Claude Code asks you before it uses the tool.

**Those it has opened work at stages of their own.** It names the stage with `open_terminal` or
`send_message`. Or its first words tell, when they begin with the command of one stage. There each has a
line with the name of the work. While the first agent waits for them its card goes after them, to the
earliest stage where one still works.

**How long it took.** Point at a card, or go to it with the arrows: each stage shows how long it was there
and how often, and each column how long you have waited for that person. A stage that was passed in less
than half a minute does not count. With `Mark who comes again` a card says `4th time` when the work goes round
in circles. For a new task in the same terminal take its card to `In no workflow` and back: then it counts
anew. `/clear` does not do that.

## Files

`Alt+F` opens the files of the terminal in front, on the right. The line **Works in** says of which
projects. Another one comes into it by itself when the agent names a file there, so you see what is
changed where it really works. A line below says so and why, until you press `OK`. `✕` takes a
project away, and then it does not come back by itself.

- **Recent** has what is changed and not committed yet, in every project the agent works in. Two
  terminals in one folder show the same. A plan of the agent that lies outside of git is there too,
  and what git leaves out is not. The files of your last commits are folded away below.
- **All files** has the whole project, with the marks git has in an editor, and finds a file by a
  part of its name. The right button of the mouse or `Shift+F10` makes a file, gives it another
  name or moves it to the Recycle Bin.
- **Git** has each project with what is not committed, what is not sent, and what the server had
  when somebody asked it the last time. A press on a commit shows its files, and one on a file what
  was changed in it. `Check now` asks the server, `Pull` brings what it has, and `Push` sends the
  commits you see. Nothing is forced, and what you have not committed stays as it is. When git is
  not let in, the way of your TortoiseGit is tried too.

A file opens below the list. It shows what has changed since the last commit, and every such
place can be put back. `Read` shows Markdown as it is meant to be read, and its boxes can be
ticked: the next Markdown file opens so too, until you press `Edit` or `Changes`. `Ctrl+S` saves.
What you have not saved is counted above and kept, also when the computer fails in between.
When the agent has written into the same file meanwhile, nothing is written over: you see both
texts and say which one counts.

`Alt+K` gives a file the whole width, with a line below it to write to the agent. `Alt+I` or the
mouse puts the path of a file into the line of the agent. While you are in its text `Alt+I` adds
the line you are at, or those you have marked: `src/cart.ts:11-14`. A picture that you drag there from
another program goes to the agent as a copy, which is thrown away after a month. `Ctrl` and a click on a path in the
terminal opens that file beside it, and you go on writing to the agent. `Esc` closes the file as
long as you have written nothing: after that it is for the agent again. `F6` goes from the
terminal to the list, to the file and back. In a file `Ctrl` and a click follow a path too, and
with `Read` a click alone. The button before the name of a file leads to the one you have looked
at before it, and so does `Alt+←` in the file.

## On a Mac

The keys above are those of Windows. On a Mac hold `⌃` and `⌘` together where `Alt` stands, and the
window shows them so everywhere:

| On Windows | On a Mac |
|---|---|
| `Alt` with a letter or a digit | `⌃⌘` with the same one |
| `Alt+Shift+X` | `⌃⇧⌘X` |
| `Alt+PageUp`, `Alt+PageDown` | `⌃⌘↑`, `⌃⌘↓` |
| `Alt+←` | `⌃⌘←` |
| `Ctrl+S`, `Ctrl+F`, `Ctrl+,` | `⌘S`, `⌘F`, `⌘,` |
| `Ctrl` and a click on a path | `⌘` and a click |
| `Ctrl+C`, `Ctrl+V` | `⌘C`, `⌘V`. With `Ctrl` a letter is always for the agent |
| `Shift` and the mouse, to mark a text while the agent listens to the mouse | `⌥` and the mouse |
| `F6`, `F2`, `Shift+F10` | the same with `fn` |
| `Delete` in the list of files | `⌘⌫` |

- When npm may not write into its folder, `sudo npm install -g gripterm` installs it.
- `gripterm shortcut` puts Gripterm among your programs, in `Applications` in your own folder. When you
  start it from there, it asks your shell which programs you have, so the agents are found as in a console.
- The window is drawn by Chrome or Edge, so their icon stands in the Dock and their name in the menu
  above. How many agents wait stands in the window only.
- What you throw away goes to the Trash.
- The window is a second Chrome, or Edge, beside your own. When your own is not running, or was started
  after it, a link you click in another program may open in that one: without your accounts, and gone
  when you close Gripterm. Links you follow in Gripterm itself go to your own browser as always.

Nobody has worked with it for a day on a Mac yet. It was tried on Macs without anybody before them,
where the system asks no questions: yours may ask whether Gripterm may look into a folder, move
something to the Trash or show a window for folders. Tell us what you meet:
[issues](https://github.com/cppmyjob/gripterm/issues).

## On the desktop

    gripterm shortcut

puts Gripterm on your desktop, on a Mac among your programs. From there it opens its window and no console beside it. New
terminals start in the folder where you have typed this, unless you say otherwise. An update
leaves the shortcut as it is.

On Windows it starts Gripterm through `conhost.exe --headless`, so that no console is seen. Malware hides
in the same way, and what guards a computer of a company may ask about it.

## Update

Close the window first.

    gripterm update
    gripterm up

The list of terminals, the conversations and the settings stay.

## Go back

With the window closed:

    gripterm update 0.1.0

When a version does not start at all, npm brings another one:

    npm install -g gripterm@0.1.0

A version before 0.1.10 has no board. Your terminals, your notes and the files of your workflows stay. But it
forgets where the cards stood, and the cards of closed terminals are gone.

## Licence

None is given for now: all rights are with the author. The libraries inside have licences
of their own, in `LICENSES.txt` and `page/3rdpartylicenses.txt`.
