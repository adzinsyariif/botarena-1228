# BotArena — a replayable duel arena for autonomous bots

[![make.fun bounty](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/adzinsyariif/botarena-1228/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/adzinsyariif/botarena-1228/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Two bot strategies bid sealed on 30 delivery orders. Watch the duel live,
replay a loss order by order from its seed, run the league leaderboard, and
compare two versions of your bot on identical tasks. Fully deterministic:
same seed + same bots = identical duel log (and identical log hash), every
time. Static files only, no network, no accounts, no money.

## Open it

Serve the `game/` folder with any static server and open it in Chrome:

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080
```

Screenshot states are built in: `?shot=arena`, `?shot=replay`,
`?shot=leaderboard`, `?shot=compare`.

## The duel rules

- Exactly 30 delivery orders; each needs 1–5 capacity units and pays at
  most 8–28 points (the ceiling).
- Each bot starts with 24 capacity. Cost is 3 points per unit.
- On every order both bots see the size, the ceiling and their own
  remaining capacity, then submit one hidden integer bid, or pass.
- A bid is valid only if it is above cost, at or below the ceiling, and
  the bot has enough capacity. Lowest valid bid wins; equal bids go to the
  fixed seat priority (seat 0).
- The winner spends the capacity and earns its bid minus its cost.
- The same order sequence is played twice with the seats swapped. Higher
  combined total wins; equal totals are a draw.

## Screens

1. **Arena** — pick bot A, bot B and a seed; play / pause / step forward /
   step back through all 60 orders (two legs), with both bids, the winner,
   capacity bars, running score, score-race bar, and the seed + duel-log
   hash in large type.
2. **Replay** — reopen any finished duel from its seed (or an imported
   log), step every order, and read why each order was won or lost.
3. **Leaderboard** — round-robin of all built-in bots, both seat orders,
   with W/D/L, league points (3 per win, 1 per draw) and average score.
4. **Version comparison** — bot X vs bot Y against the same three
   opponents on the same seeds: score diff per opponent plus the orders
   whose outcome flipped between versions.
5. **Developer** — the bot interface, plus duel-log JSON export/import
   (`exportDuelLogJSON` / `importDuelLogJSON` in `game/src/duel-log.js`,
   hash-validated on import).

## Built-in bots

| Bot | Strategy |
| --- | --- |
| **Sprint** | Volume: bids just above cost, skips capacity-hog orders |
| **Marge** | Margin: passes thin orders, bids high on fat ones |
| **Taktik** | Adaptive: prices by remaining capacity vs orders left |
| **ZufallFix** | Seeded pseudo-random bids — chaotic but replayable |
| **Sniper** | Patient: ignores small fry, undercuts on big tickets |

## Bot interface — add your own bot

A bot is a plain object with a `decideBid(visibleState)` function. It only
sees what a bot may see; it returns an integer bid or `null` to pass, and
must be deterministic.

```js
export const myBot = {
  id: 'my-bot', name: 'MyBot', color: '#38bdf8',
  tagline: 'Bids halfway to the ceiling.',
  decideBid(state) {
    // state: orderIndex, ordersLeft, size, ceiling, cost,
    //        capacityLeft, ownScore, seed, leg, seat
    if (state.capacityLeft < state.size) return null;
    const margin = state.ceiling - state.cost;
    return state.cost + Math.max(1, Math.round(margin / 2));
  },
};
```

Add the object to `BUILT_IN_BOTS` in `game/src/bots.js` and it appears in
every screen, including the leaderboard and version comparison.

## Layout

- `game/index.html` — page shell and arena styling
- `game/src/engine.js` — duel engine: orders, bidding, legs, hash,
  leaderboard, version comparison
- `game/src/bots.js` — bot interface docs and the five built-in bots
- `game/src/duel-log.js` — `exportDuelLogJSON` / `importDuelLogJSON`
- `game/src/ui.js` — the five screens
- `main.ts` — copies `game/` + `screenshots/` to the output directory and
  writes `dossier.json` via the vendored make.fun library
  (`vendor/makefun-game.ts`, unchanged)

## License

MIT — see [LICENSE](LICENSE).
