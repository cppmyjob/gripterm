# What we protect, and from whom

Whoever can type into a terminal owns the computer. Whoever can read one sees the
work of the person. Those two things are what this page is about.

## From whom

| Who | What they may try | What stops them |
|---|---|---|
| A web page in another browser of the person | talk to the program on this computer | listens on 127.0.0.1 only; letters need a key, the right `Host` and the right `Origin` |
| Another user of the same computer | the same | the key is new at every start and never travels in an address a server sees |
| Text an agent prints | steer the page or the terminal | it is drawn by a terminal, never as a page; the program answers its questions, the page does not |
| Whoever has written a file: a document, a picture, a repository | run something in the window, start a program, learn who reads it | a document is drawn piece by piece and never as a page, a picture is known by its content and only drawn, neither fetches anything; git starts nothing that a repository names |
| The relay, or whoever breaks into it | read screens, type, send old letters again | it carries closed envelopes and has neither the key nor the code that opens them |
| Another machine | start something here | only what a process file on this disk describes |
| A library | run code while it is installed, bring a fresh surprise | no install scripts, versions fixed in the lock file, nothing younger than a day |
| Whoever wants to give people another Gripterm | publish a version in its name | npm takes a version only from the check of this repository on GitHub, and only the owner can push there |

## Not from

- the person's own programs and an administrator: they can do everything anyway;
- an agent: it works with the rights of the person, and its own questions are its
  own business;
- a broken operating system or browser.

So these are **not worth the code**: hiding the key from the same user, encrypting
the list on the disk, limiting how often this computer may ask, cleaning what an
agent prints.

## Files and git

The page reads and changes files of this computer through the program: whoever is at the
window could do all of it by hand. Only the door of this computer hears such questions, and
a relay has none for them.

- Nothing is written over that the person has not seen, and nothing is deleted: it goes to
  the Recycle Bin of Windows, or it stays where it is.
- Paths come out of texts anybody may have written. The program does not look at a share of
  another computer, which would hear who asks, unless the person has opened a terminal there
  or has added the folder. Nor at devices, pipes and what hides behind the name of a file.
- Git is the one of the person, and it only looks. It takes no lock, asks for no password,
  does not go to a server, and what does not answer in 20 seconds is ended.
- Another program is opened only when somebody presses for it: their browser for `http` and
  `https`, their editor or a folder of Windows for a file. The file itself is never started.
- A path or a reply for an agent is put into its line only when the screen shows that line
  and no question. Enter is pressed only for a reply, and only when it is seen there.
- Names of files are read off the screens, and only the folders they lead to are kept.

## What never leaves

Screens and key presses are not logged. The log has starts, stops, states and the
complaints of the program itself. A test uses made-up data and an account that does not
exist.

## When it goes to the network

The program calls nobody. It listens on this computer, and the agents in it do what they
do anywhere. Only `gripterm update` goes out, when a person types it: npm asks its registry
for the newest version and fetches it. The words of that command go through a shell, so the
one thing a person may add, the number of a version, is let in only when it looks like one.

## How a version gets to people

The owner pushes a commit with a new number. GitHub checks it, builds the package, tries it
on a clean Windows and gives it to npm; the job that may do that builds nothing and has no
library. There is no key of npm anywhere: npm knows this workflow of this repository. The
first version is the exception, given by the owner's own hand from the file GitHub has built.

The package brings everything it needs. Installing it fetches nothing else and runs no
script. Every build says which commit it was made from.

## Changing this page

A new way in, a new thing that leaves the computer, a new library that talks to the
network: change this page in the same commit.
