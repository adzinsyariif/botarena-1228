// Built-in BotArena bots and the bot interface developers write against.
//
// BOT INTERFACE — a bot is a plain object:
//   {
//     id: 'my-bot',            // stable slug, used in logs and the leaderboard
//     name: 'MyBot',           // display name
//     tagline: 'one line',     // shown on the bot card
//     color: '#22d3ee',        // accent colour for cards and bars
//     decideBid(visibleState)  // -> integer bid, or null to pass
//   }
//
// decideBid receives ONLY what a bot may see on its turn (visibleState):
//   orderIndex   0..29, which order this is
//   ordersLeft   orders remaining including this one
//   size         capacity units this order needs (1-5)
//   ceiling      most points this order pays (8-28)
//   cost         your cost for it: 3 points per unit
//   capacityLeft your remaining capacity (starts at 24)
//   ownScore     your running score in this leg
//   seed, leg, seat   duel seed, leg 1 or 2, your seat (0 wins ties)
// A bid is valid only if it is an integer above cost, at or below ceiling,
// and capacityLeft >= size. Lowest valid bid wins. Bots must be
// deterministic: same visibleState in, same bid out. To add a bot, write
// one object like the five below and push it into BUILT_IN_BOTS.

import { seededRandom } from './engine.js';

// Sprint: bids barely above cost to win volume before capacity runs out.
export const sprintBot = {
  id: 'sprint', name: 'Sprint', color: '#22d3ee',
  tagline: 'Volume hunter — bids just above cost, takes everything it can carry.',
  decideBid(state) {
    if (state.capacityLeft < state.size) return null;
    const margin = state.ceiling - state.cost;
    if (state.size >= 4 && margin / state.size < 1.6) return null; // skip capacity hogs
    return state.cost + Math.max(1, Math.round(margin * 0.3));
  },
};

// Marge: only plays when the margin is fat, and charges for the privilege.
export const margeBot = {
  id: 'marge', name: 'Marge', color: '#f472b6',
  tagline: 'Margin snob — passes thin orders, bids high on fat ones.',
  decideBid(state) {
    if (state.capacityLeft < state.size) return null;
    const margin = state.ceiling - state.cost;
    if (margin < 5) return null;
    return state.cost + Math.max(2, Math.round(margin * 0.72));
  },
};

// Taktik: adapts to remaining capacity versus orders left — spends freely
// when capacity is plentiful, guards it when orders outnumber capacity.
export const taktikBot = {
  id: 'taktik', name: 'Taktik', color: '#a3e635',
  tagline: 'Adaptive — prices by capacity pressure and orders left.',
  decideBid(state) {
    if (state.capacityLeft < state.size) return null;
    const pressure = state.capacityLeft / Math.max(1, state.ordersLeft);
    const margin = state.ceiling - state.cost;
    if (margin <= 1) return null;
    if (pressure > 1.1) return state.cost + Math.max(1, Math.round(margin * 0.25));
    if (pressure > 0.6) return state.cost + Math.max(1, Math.round(margin * 0.5));
    if (margin < 5) return null; // scarce capacity: save it for fat orders
    return state.cost + Math.max(1, Math.round(margin * 0.7));
  },
};

// ZufallFix: seeded pseudo-random bids — chaotic, but perfectly replayable
// because the randomness is derived from seed + leg + seat + order index.
export const zufallFixBot = {
  id: 'zufall-fix', name: 'ZufallFix', color: '#facc15',
  tagline: 'Seeded chaos — pseudo-random bids, identical on every replay.',
  decideBid(state) {
    if (state.capacityLeft < state.size) return null;
    const rand = seededRandom(
      state.seed * 1000003 + state.leg * 10007 + state.seat * 101 + state.orderIndex * 17,
    );
    if (rand() < 0.15) return null;
    const span = state.ceiling - state.cost;
    return state.cost + 1 + Math.floor(rand() * span);
  },
};

// Sniper: ignores small orders, strikes hard on big high-ceiling ones.
export const sniperBot = {
  id: 'sniper', name: 'Sniper', color: '#fb923c',
  tagline: 'Patient — skips small fry, undercuts hard on big tickets.',
  decideBid(state) {
    if (state.capacityLeft < state.size) return null;
    const margin = state.ceiling - state.cost;
    if (state.size < 3 && margin < 10) return null;
    if (margin < 4) return null;
    return state.cost + Math.max(1, Math.round(margin * 0.35));
  },
};

export const BUILT_IN_BOTS = [sprintBot, margeBot, taktikBot, zufallFixBot, sniperBot];

export function findBotById(id) {
  return BUILT_IN_BOTS.find((bot) => bot.id === id) || BUILT_IN_BOTS[0];
}
