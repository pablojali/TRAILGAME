# Chat

Owner request, 3 December 2026: a public chat at every refuge's firepit, run by the refuge's
owner, and a big chat for each Sunday Major.

## Decisions (owner, 3 December 2026)

- **Firepit.** Any visitor reads and writes. The refuge's owner deletes any message, silences a
  runner at their fire (and lets them speak again), and can put the fire out (read-only) or light it.
- **Major.** One room per event, open from registration opening, during the race and until 24 hours
  after the finish; then read-only. Nobody moderates it in the game (reports go to Trail Studio).
- **Moderation from the start.**
  - Word filter: a list edited in Trail Studio (Chat tab); each whole listed word becomes asterisks, in any case.
  - Rate limit: 1–200 characters, one message every 3 seconds per runner, no links.
  - Reports: any runner reports another's message once. Three reports hide it until reviewed.
  - In Trail Studio the administrator keeps the message (shown again), hides it, or hides it and bans
    its author from every chat (the ban can be lifted there).

## How it works

- Database: migration `20261203150000_chat.sql`, checked by `supabase/tests/chat.test.sql`.
  - Rooms are `camp:<owner user id>` and `major:<event id>`. The game names a refuge by its runner's
    name and a Major by its id.
  - The tables are closed to players: everything goes through the functions `chat_read`,
    `chat_send`, `chat_hide`, `chat_report`, `chat_camp_set_open` and `chat_camp_mute`.
  - Trail Studio uses `chat_admin_*`, which check `major_admins`.
- Rooms show their last 50 visible messages. An open chat asks again every 4 seconds while shown
  (`ChatSheet`, `CHAT_POLL_MS`).
- A firepit is any exterior decor with the `chat` action in `basecamp.csv`. All ten firepits have it;
  Trail Studio offers "Firepit chat" in the action list for new pieces.
  - The owner opens their chat from their own firepit.
  - Visitors open it from the firepit of the refuge they visit.
  - A Major's chat is the "Chat" button on its screen (also while racing).
- A runner needs a career to write; anyone signed in reads.
- Messages keep the runner's name as it was when written.

## Runner card (owner request, 4 December 2026)

Tapping a name in a chat, or another runner's name in the Career ranking or a Major's standings, opens that runner's card: their avatar's face, country flag, name, level
and XP, and a "Visit Base Camp" button that opens their refuge. Database function `runner_card`
(migration `20261204100000_runner_card.sql`, tested by `supabase/tests/runner_card.test.sql`)
answers only those fields: a player's avatar (sex and appearance), or an NPC's sex.
