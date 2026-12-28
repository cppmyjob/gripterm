# Gripterm

One window for many coding agents. `gripterm up` opens a window of its own on your
computer. The agents in it, Claude Code and Codex, work in real terminals with full
access to that computer, as if you had started them by hand. The list on the left says
which one works, which one is free, which one still has a command running and which one
waits for you.

This is an early version, made to be tried.

## What it needs

- Windows 11 on an ordinary 64-bit processor (x64);
- Node 22 or newer;
- Microsoft Edge or Google Chrome, which draws the window;
- the agents themselves: Claude Code, Codex or both.

## Install

    npm install -g gripterm
    gripterm up

Close the window to stop the agents. The next time the list and the conversations are
there again.

PowerShell may say that scripts are disabled on this system. The same commands work there
with another ending:

    npm.cmd install -g gripterm
    gripterm.cmd up

`gripterm --version` says which version this is and what it was built from. The settings in
the window say it too.

## On the desktop

    gripterm shortcut

puts Gripterm on your desktop. From there it opens its window and no console beside it. New
terminals start in the folder where you have typed this, unless you say otherwise. An update
leaves the shortcut as it is.

It starts Gripterm through `conhost.exe --headless`, so that no console is seen. Malware hides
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

## Licence

None is given for now: all rights are with the author. The libraries inside have licences
of their own, in `LICENSES.txt` and `page/3rdpartylicenses.txt`.
