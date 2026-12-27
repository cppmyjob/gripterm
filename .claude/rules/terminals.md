---
paths:
  - "apps/up/**"
---

# The program on a machine

- This process holds every agent: when it falls, they all fall. A failure outside is a
  value here, not an exception that travels.
- The oddities of terminals on Windows are in `docs/MEASURED.md`. Do not work around
  one that is not written there: measure it first.
- What has to be decided is decided in `packages/core`. Here it is only done.
- Agents are named in one file, `apps/up/src/agents.ts`.
- A new way in or out of the computer changes `docs/SECURITY.md` in the same commit.
