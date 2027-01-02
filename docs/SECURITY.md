# What we protect, and from whom

Whoever can type into a terminal owns the computer. Whoever can read one sees the
work of the person. Those two things are what this page is about.

## From whom

| Who | What they may try | What stops them |
|---|---|---|
| A web page in another browser of the person | talk to the program on this computer | listens on 127.0.0.1 only; letters need a key, the right `Host` and the right `Origin` |
| Another user of the same computer | the same | the key is new at every start and never travels in an address a server sees |
| Text an agent prints | steer the page or the terminal | it is drawn by a terminal, never as a page; a line or two of it stand in the list as bare words, cut short and without links; the program answers its questions, the page does not |
| Whoever has written a file: a document, a picture, a theme, a repository | run something in the window, start a program, learn who reads it | a document is drawn piece by piece and never as a page, a picture is known by its content and only drawn, neither fetches anything; a theme can name colours and nothing else; git starts nothing that a repository names when it only looks |
| The relay, or whoever breaks into it | read screens, type, send old letters again | it carries closed envelopes and has neither the key nor the code that opens them |
| Another machine | start something here | only what a process file on this disk describes |
| An agent that a foreign text has talked into something | open terminals, type into others, turn another agent round, break off its work | its door opens a terminal, and answers, writes to and closes only what has to do with it; see below |
| A library | run code while it is installed, bring a fresh surprise | no install scripts, versions fixed in the lock file, nothing younger than a day |
| Whoever wants to give people another Gripterm | publish a version in its name | npm takes a version only from the check of this repository on GitHub, and only the owner can push there |

## Not from

- the person's own programs and an administrator: they can do everything anyway;
- an agent, in whatever it does in its own terminal: it works with the rights of the
  person, and its own questions are its own business. What it asks of Gripterm is another
  thing, see below;
- a broken operating system or browser.

So these are **not worth the code**: hiding the key from the same user, encrypting
the list on the disk, limiting how often this computer may ask, cleaning what an
agent prints.

## The door of the agents

An agent that runs here can ask for another terminal, answer the one who has opened its own,
write to that one and to those it has opened itself, and close those. It reaches nobody else.
Its door is on this computer only, beside that of the page, and the key of one opens nothing
at the other.

- Every terminal has a key of its own, in its environment and new with every start. By that
  the program knows who asks, and not by what somebody says. It is worth nothing any more when
  the terminal is closed or its agent has ended.
- No browser gets in: whatever names an `Origin` is refused.
- A new agent may be allowed more than the one that opens it. So the command is marked as one
  that can do harm, and the program of the agent asks the person, or does not, by the rules
  they have set there. To answer, to write and to close are marked as harmless, and are
  allowed from the start.
- The agent may say with which model and effort the new one works, and so how much it costs.
  Says it nothing, a new one of its own kind works with those it works with itself. The usual
  ones of the person stay as they are.
- What stands in the line of an agent it takes for the words of the person. A message is any
  text another agent has made up, so it never comes there. The program types only that there
  is one, and the number of the terminal it is from. The agent fetches the text itself, and
  gets it as the words of another agent. Where the programs of both agents can bring it, the
  one of the sender brings the text itself, and the other agent is told that it comes from
  another session and allows nothing. Between sessions that do not ask in the same way the
  program of the agent holds it, and the person says there whether it may come. An agent can
  still be talked into something, as by any file it reads. What it may do its own rules say.
- For that the program gives an agent a small addition for one run. It opens no door of its
  own: it asks at ours, with the key of its terminal, and learns only what it is to bring.
  What the program of an agent lets its sessions write to each other without our tools goes
  past this one. The person sees that in those terminals, and not in the list.
- Whoever has opened a terminal may write there ten times without a word of the person. The
  next message waits until they allow it or say something to that agent themselves, so that
  two agents cannot go on for ever alone.
- An agent closes no terminal but one it has opened itself: when the work there is done, or
  at once. It closes none where the person has taken part. They have written or noted
  something there, have answered what its agent has asked, have stopped it, started it again
  or brought it back. That is remembered on this disk. One the person has before them stays
  until they look at another one. The window says who has closed it. What was said and done
  in it stays in its conversation, and the person finds that again. So a foreign text can
  talk an agent into breaking off the work of those it has opened, and of nobody else.
- A terminal that an agent has opened opens none itself, as long as the one that has opened it
  is there. Its agent has to ask that one. So there are no chains of agents.
- The agent of a terminal that belongs to no other one may say at which stage of a workflow
  it is, whom it waits for, and at which stage those work that it has opened. It moves no
  others, and that wakes nobody, so it is allowed from the start, and the person can forbid
  it for each workflow. Whom it names stands on the board as bare words.
- A file with a workflow may come from anybody. Nothing in it starts anything. Its words for
  an agent stand before the person whole, and go only when they press. The names of its
  stages and people an agent reads in what the tools of Gripterm say, and never in a line
  the program types itself.
- At most eight that have not done their work, and thirty in all. Without a word of the
  person an agent opens no more than thirty one after the other, also when each closes by
  itself. The person has no limit.
- Words that begin with `!`, or with a command known to change settings, the account or what
  the agent may do, are refused. So is a folder on another computer where the person has
  opened no terminal, before the program looks there.
- What an agent is told the program types itself, or that addition says it to its agent, and
  it says that it is not the person. Only the number of a terminal and the word stand there: a
  name was made up by an agent. When the list of what an agent can ask for has changed, the
  program tells so to one that has asked for that, and nothing else.
- Where the environment names a proxy, the program adds `127.0.0.1` to `NO_PROXY`. The key
  would go through the proxy otherwise.

## Files and git

The page reads and changes files of this computer through the program: whoever is at the
window could do all of it by hand. Only the door of this computer hears such questions, and
a relay has none for them.

- Nothing is written over that the person has not seen, and nothing is deleted: it goes to
  the Recycle Bin of Windows or the Trash of a Mac, or it stays where it is.
- Paths come out of texts anybody may have written. The program does not look at a share of
  another computer, which would hear who asks, unless the person has opened a terminal there
  or has added the folder. Nor at devices, pipes and what hides behind the name of a file.
  On a Mac that is `/net`, `/Network`, `/home` and `/dev`.
- Git is the one of the person. By itself it only looks: it takes no lock, asks for no
  password, does not go to a server, and what does not answer in 20 seconds is ended.
- It goes to a server only when somebody presses Check now, Pull or Push, and then as in a
  console: with the keys, the programs and the hooks that are set for it. Where nobody lets
  it in, the program that logs in for TortoiseGit is tried, with the key that is written
  down there for this server.
- Only a program of the person asks them for a password or about a new server, in a window of
  its own. Git and OpenSSH refuse instead. No password is read or kept here, and one that
  stands in an address is left out of every message.
- Push sends the commits the list has shown, into the branch of that name. No newer one goes
  with them, and nothing goes at all when the server is not where the list has shown it.
  Nothing is thrown away there. Where git does not write down what a server has, the list says
  so. Pull only goes on from where the branch is, neither hides nor
  writes over anything that is not committed, and asks once more while the turn of an agent
  goes on in that folder. When the branch has become another one meanwhile nothing is done.
- Another program is opened only when somebody presses for it: their browser for `http` and
  `https`, their editor, the Explorer or the Finder for a file, TortoiseGit or TortoiseSVN
  for a project. The file itself is never started.
- A path or a reply for an agent is put into its line only when the screen shows that line
  and no question. Enter is pressed only for a reply, for what an opener is told and for
  first words that an agent does not take at its start, also for the words of a stage that
  the person sends, for their remarks in a file when they send them, and for the line that
  tells an agent it may go on, and only when they are seen there. Of a long paste an agent
  shows only how long it is, and then that is what has to be seen.
- Names of files are read off the screens, and only the folders they lead to are kept.

## Earlier conversations

The form for a new terminal shows which conversations an agent has had in a folder and how
long ago: by their names, and by the first words of the person where there is no name. A
note of the person stands beside it.

- They are read from the files of the agent, or its own program tells them. Nothing is
  written there. What has another form than expected is left out.
- Only the door of this computer hears that question, and a relay has none for it. The list
  is not written down and not logged.
- The name of a terminal is another thing. It is kept with the terminal, and whoever sees the
  list of terminals sees it, also when it is the first words of the person. A note keeps it
  longer: in a small file for that conversation, with the folder and the time, until the
  person takes the note away.
- Codex tells its conversations only when it is started once more. That happens while the
  form is open, and for a moment when a terminal of Codex has gone to another conversation or
  has another name. It would call its makers then, so its plugins are off and its way to the
  network leads to an address where nobody is.

## What never leaves

Screens, key presses, names of conversations and what an agent asks or answers are not
logged. The log has starts, stops, states and the complaints of the program itself, which
terminal has opened which and has written to which, by their numbers, and how every Check now,
Pull and Push has ended, with the words of git when it was refused. First words are not in
it, and no answer and no message one agent has given another. The log also says which
terminal has come to which stage of which workflow and who has moved it: the terminal by its
number and its name, the rest by numbers. When nobody has given it a name, that is what the
agent calls its conversation or the first words of the person, and only in these lines does
the log have them. A test uses made-up data and an account that does not exist.

## The window, and the icon on a Mac

- On a Mac a browser lives on when its window is closed. So Gripterm speaks with the one of its
  window over a line between the two alone, which no other program can hear and which opens no
  port. It asks whether its page is still there, and to show it when the person looks for it.
- Gripterm that was clicked there knows nothing of the person, so it asks their shell which
  environment they have, as a console does. That runs what stands in their profile, once at
  every start, and what it answers goes to the programs Gripterm starts and nowhere else.
- The icon is a small program the Mac makes itself on this computer, of one line that starts
  Gripterm. Nothing is fetched for it.

## What lies on this disk

In its folder in the profile of the person Gripterm keeps the list of terminals, the
settings, the log, the notes and what the browser of its window needs. There are also the
workflows and the themes; with each terminal its stage, its times, whom the person waits for
and what its agent has asked for; the cards of terminals that were closed; the list of what
is done; the tasks for later with their first words; remarks that are not sent yet; and the
addition for the program of an agent, beside which that program writes files of its own. Two
things from elsewhere lie there too. What somebody has written into a file and not saved is
kept until it is saved or taken back, so that a fall of the program does not cost it. And a
picture that is dropped on a terminal is copied, because the browser does not say where it
lies: the agent gets the path of the copy, and after a month that is thrown away.

## When it goes to the network

The program itself calls nobody. It listens on this computer, and the agents in it do what
they do anywhere. One thing it lets them do unasked: to know which models an agent has, it
starts its program once more and asks for the list, when the form for a new terminal opens or
when an agent names a model it does not know. That asks no model, reads no settings of the
folder and starts nothing the person has added to that agent. It may ask the service of that
agent for the list, signed in as the person. Git goes to the servers of a project when a
person presses one of its three buttons. And `gripterm update` goes out when a person types
it: npm asks its registry for the newest version and fetches it. The words of that command go
through a shell, so the one thing a person may add, the number of a version, is let in only
when it looks like one.

## How a version gets to people

The owner pushes a commit with a new number. GitHub checks it, builds the package, tries it
on a clean Windows and on clean Macs, tries the whole program on a Mac, and gives it to npm;
the job that may do that builds nothing and has no library. There is no key of npm
anywhere: npm knows this workflow of this repository. The first version is the exception,
given by the owner's own hand from the file GitHub has built.

The package brings everything it needs. Installing it fetches nothing else and runs no
script. Every build says which commit it was made from.

## Changing this page

A new way in, a new thing that leaves the computer, a new library that talks to the
network: change this page in the same commit.
