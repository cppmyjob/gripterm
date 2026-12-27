# What we protect, and from whom

Whoever can type into a terminal owns the computer. Whoever can read one sees the
work of the person. Those two things are what this page is about.

## From whom

| Who | What they may try | What stops them |
|---|---|---|
| A web page in another browser of the person | talk to the program on this computer | listens on 127.0.0.1 only; letters need a key, the right `Host` and the right `Origin` |
| Another user of the same computer | the same | the key is new at every start and never travels in an address a server sees |
| Text an agent prints | steer the page or the terminal | it is drawn by a terminal, never as a page; the program answers its questions, the page does not |
| The relay, or whoever breaks into it | read screens, type, send old letters again | it carries closed envelopes and has neither the key nor the code that opens them |
| Another machine | start something here | only what a process file on this disk describes |
| A library | run code while it is installed, bring a fresh surprise | no install scripts, versions fixed in the lock file, nothing younger than a day |

## Not from

- the person's own programs and an administrator: they can do everything anyway;
- an agent: it works with the rights of the person, and its own questions are its
  own business;
- a broken operating system or browser.

So these are **not worth the code**: hiding the key from the same user, encrypting
the list on the disk, limiting how often this computer may ask, cleaning what an
agent prints.

## What never leaves

Screens and key presses are not logged. The log has starts, stops, states and the
complaints of the program itself. A test uses made-up data and an account that does not
exist.

## Changing this page

A new way in, a new thing that leaves the computer, a new library that talks to the
network: change this page in the same commit.
