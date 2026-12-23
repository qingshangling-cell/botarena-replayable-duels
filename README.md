# BotArena — a replayable duel arena for autonomous bots

Entry for the [make.fun](https://make.fun) bounty
"Build BotArena: a replayable duel arena for autonomous bots".

![make.fun bounty](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)
![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/qingshangling-cell/botarena-replayable-duels/rank.svg)
![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/qingshangling-cell/botarena-replayable-duels/reward.svg)

## Open the app

Static files, no build step, no network requests. Serve `game/` with any
static server (ES modules do not load from `file://` in Chrome):

```sh
node serve.ts        # then open http://localhost:8080
# or: python3 -m http.server -d game 8080
```

## The discipline: sealed-bid delivery orders

- A duel is exactly **30 delivery orders**, each needing 1–5 capacity units
  and paying at most 8–28 points (the price ceiling).
- Each bot starts each playing with **24 capacity units**.
- On every order both bots see the order size, the ceiling and their own
  remaining capacity, and submit one hidden integer bid — or pass.
- A bid is valid only **above cost** (3 points per capacity unit), **not
  above the ceiling**, with enough capacity left. The **lowest valid bid**
  wins; equal bids go to the fixed seat priority (**seat A**, shown in the
  UI). The winner spends the capacity and earns `bid − cost`.
- An order with no valid bid goes to nobody.
- The same 30 orders are played **twice with the seats swapped**; the
  higher total wins the duel, equal totals draw. Capacity resets to 24 for
  the second playing.

## Screens

1. **Arena / live duel** — pick bot X, bot Y and a seed; play, pause, step
   forward and back through all 60 orders (both playings), with bids,
   winner, capacity and running score visible. Seed and duel-log hash are
   always on screen.
2. **Replay** — reopen any duel from its seed (or import a log) and step
   through every order with the reason it was won or lost.
3. **Leaderboard** — round-robin of all built-in bots: every pair, 12
   seeds, both seat orders; wins/draws/losses, league points (3/1), average
   score.
4. **Version comparison** — run version X and version Y against the same
   three opponents on the same seeds; see the total difference and the
   orders where the result changed.
5. **Developer** — the bot interface, plus JSON export/import of a full
   duel log (hash-verified on import).

## Built-in bots (deterministic)

`Sprint` (low bids, volume), `Marge` (margin), `Taktik` (adapts to
remaining capacity and orders left), `Zufall-fix` (seeded pseudo-random),
`Sparfuchs` (hoards capacity for rich orders). Same seed + same bots =
exactly the same duel log, every time.

## Bot interface — add your own

A bot is a JavaScript object in `game/src/bots.js`:

```js
{
  id: 'my-bot', name: 'MyBot', blurb: 'What it does.',
  bid(state) {
    // state: { seed, playing, seat, orderIndex, ordersLeft,
    //          size, ceiling, cost, capacityLeft, score, rng }
    if (state.capacityLeft < state.size) return null;   // pass
    return Math.min(state.ceiling, state.cost + 2);     // integer bid
  }
}
```

Add it to the `BOTS` array and it appears in the arena, replay and
leaderboard. `state.rng` is a seeded generator: use it (never
`Math.random`) to stay deterministic.

## Handing in

`main.ts` (Node 22) copies `game/` and `screenshots/` to `/output` and
writes `dossier.json` with the vendored make.fun library
(`vendor/makefun-game.ts`, unmodified):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed — see `LICENSE`.
