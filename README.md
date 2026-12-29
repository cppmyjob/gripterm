# Gripterm

One window for many coding agents, whichever they are and wherever they run.

`gripterm up` opens a window of its own on your computer. The agents inside work
in real terminals with full access to that computer. The list on the left says
which one works, which one is free and which one waits for you.

This branch builds that program from the start. The extension for VS Code lives
on the `main` branch and goes on as it is.

## Status

An early version, made to be tried. Windows 11 only for now:

    npm install -g gripterm
    gripterm up

## For developers

Node 24 and pnpm.

    pnpm install
    pnpm check       what every commit has to pass
    pnpm start       builds the program and opens its window

`CLAUDE.md` says how the code is laid out and how a change is made.
