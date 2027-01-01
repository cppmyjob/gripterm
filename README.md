# Gripterm

**One window for all your coding agents. It tells you which of them needs you right now.**

Claude Code and Codex run in it together, each in a real terminal, as if you had started them by
hand. The list on the left says who works, who is free and who waits for your answer. One key
takes you there.

![Four agents work in one window. The list says who needs you and why: one waits for a permission, one has asked something, one has ended and nobody has looked. Alt+J leads from one to the next. One sends its work to testing: it opens a terminal for the tester below its own, and goes on when it hears the answer. Alt+F shows what was changed, a commit is pushed, and Alt+N goes on with an old conversation.](docs/pictures/gripterm.gif)

## Try it

    npm install -g gripterm
    gripterm up

It needs Windows 11 or a Mac with macOS 15 or newer, Node 22 or newer, Microsoft Edge or Google
Chrome to draw the window, and the agents you work with: Claude Code, Codex or both. This is an early
version, made to be tried, and on a Mac the very first one. The keys below are those of Windows: on a
Mac hold `⌃` and `⌘` where `Alt` stands.

## What it does

- **Says who needs you, and why.** One that waits for a permission shows the command, one that has
  ended its turn with a question shows the question, and one you have not looked at says so.
  `Alt+J` leads round them and back to where you were.
- **One agent hands work to another.** Tell an agent to send its change to testing. It opens a
  terminal for the tester below its own, and when that one says `passed` or `failed` it reads the
  word and goes on. You need not carry it from one terminal to the other.
- **Follows your work by stages.** `Alt+A` opens a board with your own way of working: plan, code,
  review, whatever it is. Every terminal has a card there. Carry it on, and the words of the next
  stage are offered for its agent. You see whose turn it is, yours or that of the PM, how long it
  took, and what goes round in circles. Agents move their own cards, and ask you first where you
  want to have a look.

  ![A board with one workflow. The stages go down, and across them stands whose turn it is: yours first, then a column for the PM, the lead and the tester. One card asks you something, two work, one comes to the review for the third time, and the stages show how long it was at each. Two cards wait for the lead and for the PM.](docs/pictures/board.png)

- **Real terminals.** An agent has your computer, your settings and your account, as always.
  Gripterm never answers for you. What it types by itself is one line at a time: what came of a
  terminal that agent has opened, or that you let it go on. It says that it is not from you.
- **Shows what was changed.** `Alt+F` opens the files beside the agent: what is not committed yet,
  the whole project, and every difference since the last commit. Put one back, or write into the
  file yourself.
- **Git at hand.** See what is not committed and what is not sent, then `Pull` or `Push` with one
  press. Nothing is forced.
- **Forgets nothing.** Close the window and the agents stop. The next time the list and the
  conversations are there again, and it says who had asked you something and who was cut off at
  work. A terminal closed by mistake comes back with `Alt+Z`, and `Alt+N` finds the older
  conversations of a folder by their names and by what you have noted about them.
- **Keeps to itself.** No account and no service. Gripterm does not write down what is on the
  screens, does not count it and sends it to nobody. It remembers what you note about a terminal
  and what that is called, and a name may be the first words you have written there. That an agent
  had a question it remembers too, but not the question.

[Everything it can do, key by key](apps/up/README.md)

## The extension for VS Code

Gripterm began as an extension for VS Code. That code is on the branch
[`vscode-extension`](https://github.com/cppmyjob/gripterm/tree/vscode-extension).

## For developers

Node 24 and pnpm.

    pnpm install
    pnpm check       what every commit has to pass
    pnpm start       builds the program and opens its window

[`CLAUDE.md`](CLAUDE.md) says how the code is laid out and how a change is made,
[`docs/PRODUCT.md`](docs/PRODUCT.md) what Gripterm is for, and
[`docs/SECURITY.md`](docs/SECURITY.md) what it protects and from whom.

## Licence

None is given for now: all rights are with the author. The extension on its own branch is under
Apache-2.0.
