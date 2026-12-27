---
name: verify
description: Check a change in the running program, the way a person will meet it. Use before a commit that changes what the program does or how it looks, and whenever somebody asks whether something works.
---

# Verify

Tests say that the code does what was meant. This says that the program does what a
person needs.

## How

1. Say in one sentence what a person should now be able to see or do.
2. Build: `pnpm build`.
3. Write a throw-away script outside the repository that opens the real program with
   the helper of the whole-program tests, `tests/window.ts`, and run it with `node`.
   The window stays off the screen. The agents are the real programs with scripted
   models from `tests/models/`.
4. Do what a person would do. Take pictures on the way and read them: compare with
   "The screen" in `docs/DESIGN.md`.
5. Then try to break it. Keys while it starts. Two things at once. Closing in the
   middle. A reload of the page. A long paste. An agent that dies. An empty name.
6. If the change is about speed, measure before and after.

## What to report

What you did, what you saw, what broke, what you did not check. A picture says more
than a sentence about looks.

## Always

- Never the person's own account, sessions or data folder: the helper sets all of
  them aside. Never a window that takes the keyboard away from the person.
- End everything you started, also when a step fails.
- What you broke by hand becomes a test before it is fixed.
- A change that no running program shows yet, or one of tests and documents only,
  has nothing to verify here. Say so and go on.
