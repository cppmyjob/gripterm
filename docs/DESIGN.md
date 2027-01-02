# How it is built

## The code

1. **Core decides, the program does, the page shows.** Core takes the desk of
   terminals and a command and answers with a new desk and what has to be done. It
   sees no files, no network and no clock. Whoever gives commands later, a person,
   a rule or another agent, comes in through the same door. A question about files or git
   is no command: nothing on the desk changes, so the program answers it by itself.
2. **An agent knows how to learn its own state.** Common code offers it the title, the
   silence of the screen and a way to ask its own program. It never asks which agent this
   is. The agent also finds on its screen the line where one writes to it, or says that
   there is none now; what it has said last; and what it asks. It knows its own mark,
   which conversations it has had in a folder, and what each of them is called and by
   whom. And it knows how its program is given the first words and the door of Gripterm at
   its start, and which of its commands change settings, the account or what it may do. What
   an agent cannot do its module leaves out, and the common code gets along without that.
3. **The screen lives in the program.** A page that opens, reloads or falls behind
   gets a picture of the screen and then goes on with the stream. So a page keeps
   nothing it cannot lose. What somebody has written into a file and not saved lies with
   the program too.
4. **The page does not know where the letters come from.** Its own program or a
   relay, it is one interface.
5. **A broken letter, a missing program, a full disk are answers, not crashes.** One
   process holds every agent: when it falls, they all fall. Only the terminals are
   apart: each has a keeper process of its own, because the terminal library can bring
   down the process it lives in.

## What holds from the first day

It costs nothing now and cannot be added later:

- the address of a terminal is a machine and a number, even with one machine;
- every command has an author, and the program names the author, not the letter;
- every letter has a version, because machines are not updated together, and every desk
  says which program it comes from;
- how big things are belongs to the window a person looks into, not to the machine whose
  terminals are in it: it has a letter of its own and does not travel with the desk. The same
  holds for the theme. The widths of the columns of the board are the exception: they lie in
  the file of the workflow and go along with it;
- states and screens are separate topics, so that one can be shown without the
  other;
- a command from another machine starts only what a file on this disk describes.

The parts and the arrows between them are drawn in `harness/map.ts`.

## The screen

- The list on the left, one terminal beside it, and on the right the files of that
  terminal when somebody wants them. Nothing else moves. The settings lie over them while
  they are open, and stay in their place whatever they change.
- A file can take the whole width. The terminal stays under it as it is, and a line below
  the file says what the agent does and takes words for it.
- The board lies over the list, the terminal and the files, and to open it changes the size
  of none of them. Its rows are the stages, its columns whose turn it is. The warm colour
  means the same there as in the list. In both it also means that an agent asks to go on to
  the next stage, and in neither what the person has passed on to somebody else. The frame
  of a card is warm also when one of the terminals below it calls.
- What changes by itself waits while the mouse is over a list, and is counted above it: a
  row that slips away is another file. In the list of terminals only the words below a name
  and a new row from an agent wait, and only as long as the mouse moves: what an agent does
  is seen at once there, so nothing above tells of it.
- The list shows all terminals, or those of one workflow. The one in front is always among
  them. Above them stand the names of the workflows, and each says how many there wait for
  the person, in the warm colour, or how many they have not seen.
- A terminal that an agent has opened, or that the person has put there, stands below the one
  it belongs to. They are a group with one number, that of the first. The others have one row
  each as long as they need nothing from the person.
- What can be done with something stands beside it and says what it does, in words that make
  sense to somebody who sees it for the first time. The head of a terminal has only what is
  about the terminal itself.
- One warm colour on the whole screen, and it means "waits for you": the agent says so, its
  turn has ended with a question, or Gripterm asks whether it may go on writing to another
  one. Whoever is counted above the list is warm in it too, and nobody else. What the window
  has concluded besides is white. The names of files have the colours git has in an editor,
  and the marks of the agents have cool ones. They call nobody.
- Which colours the window has a theme says, and anybody may write one. Whatever it says,
  every word can be read, and the warm colour cannot be taken for another one: the window
  moves a colour until that is so.
- Keys are found by their place on the keyboard, so they work in every layout. On a Mac `⌃` and
  `⌘` are held together where Windows has `Alt`: `Option` begins an accent there. The screen
  shows the keys and the names of the system it runs on.
- Everything can be done without a mouse and read by a screen reader.
