# @bidbowl/engine

The game logic for Bid & Bowl, a cricket auction and tactical match game. It is pure TypeScript with no runtime dependencies. The web client runs it for offline play and the game service runs it online.

This is a fictional game. All names and characters are invented. It has no affiliation with, and no endorsement by, any player, team, league or board.

## The loop

```ts
import { createGame, step, nextWakeAt, viewFor, rulesFor } from '@bidbowl/engine';

let state = createGame({ seed: 42, rules: rulesFor('blitz'), seats, manualMatches: false, now: Date.now() });

function apply(command) {
  const result = step(state, command, Date.now());
  if (result.error) return result.error;
  state = result.state;
  publish(viewFor(state, seat), result.events);
  const at = nextWakeAt(state);
  if (at !== null) setTimeout(() => apply({ type: 'TICK' }), Math.max(0, at - Date.now()));
}
```

Keep one timer and clear it before setting the next one.

* `step` never reads a clock or `Math.random`. The dice live in `state.rngState`, so the same state, command and time always give the same result. It never changes the state passed in.
* A rejected command returns the same state object and an `error`.
* The state is plain JSON, so it can be saved and resumed.

## A game

1. **Auction.** Bids must equal `nextBid(view)`. Short squads are completed automatically, so nobody is knocked out.
2. **Squads.** Each human sends `READY`.
3. **Tournament.** Knockout or league with a final. Each match runs lineup, toss, overs and innings break.

With `manualMatches: true` the client starts each fixture with `START_MATCH` or plays it out with `SIM_MATCH`, including the fixtures between two computer sides.

With `rules.clock: 'relaxed'` humans are never timed out, apart from the auction hammer and the ball animation. Breaks end with `CONTINUE`.

## Design

| Folder | Holds |
|---|---|
| `src/auction` | pool, eligibility, computer bidding, auto fill |
| `src/match` | one handler per match phase (State pattern), ball odds, computer tactics |
| `src/tournament` | fixtures, table, awards |
| `src/names` | team name validation |
| `src/data` | the invented roster |

Formats are data in `src/rules.ts`. Computer spending styles are a small Strategy table in `src/auction/cpuBidder.ts`.

`step` copies only what a command may change, so finished matches are shared between old and new states. Treat every state as read only.

## Scripts

```bash
npm run build
npm test
npm run typecheck
npm run sim     # balance report
```
