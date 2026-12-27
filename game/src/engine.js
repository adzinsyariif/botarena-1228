// BotArena duel engine: sealed-bid delivery orders, fully deterministic.
// Balance-tuned: ceilings follow order size so margins stay contestable.
// Rules: 30 orders (size 1-5, ceiling 8-28 pts), each bot starts with 24
// capacity, cost is 3 pts per unit, a valid bid is an integer above cost,
// at or below the ceiling, with enough capacity left. Lowest valid bid wins,
// ties go to the fixed seat priority (seat 0). The winner spends capacity and
// earns bid minus cost. The same order sequence is played twice with the
// seats swapped; the higher combined total wins, equal totals are a draw.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

// Deterministic PRNG (mulberry32) so a seed always rebuilds the same duel.
export function seededRandom(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Small stable string hash (FNV-1a) used for the readable duel-log hash.
export function hashText(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0').toUpperCase();
}

// Build the 30 delivery orders for a seed: size 1-5, ceiling 8-28 points,
// always at least one point above cost so every order can be won.
export function generateOrders(seed) {
  const rand = seededRandom(seed * 2654435761);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rand() * 5);
    const cost = size * COST_PER_UNIT;
    // Ceiling tracks order size (bigger delivery, bigger budget) with a
    // random premium, clamped into the 8-28 point band of the rules.
    const ceiling = Math.min(28, Math.max(8, cost + 2 + Math.floor(rand() * 11)));
    orders.push({ index: i, size, ceiling, cost });
  }
  return orders;
}

// Why a bid counts or not, in words a replay screen can show verbatim.
export function judgeBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'passed' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'not an integer bid' };
  if (capacityLeft < order.size) return { valid: false, reason: 'not enough capacity' };
  if (bid <= order.cost) return { valid: false, reason: `bid ${bid} is not above cost ${order.cost}` };
  if (bid > order.ceiling) return { valid: false, reason: `bid ${bid} beats ceiling ${order.ceiling}` };
  return { valid: true, reason: 'valid bid' };
}

// Play one leg: botInSeat0 / botInSeat1 are bot objects from bots.js.
// Each bot only sees its own visible state (see makeVisibleState in bots.js).
export function playLeg(orders, botInSeat0, botInSeat1, seed, leg) {
  const seats = [botInSeat0, botInSeat1];
  const capacity = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const entries = [];
  orders.forEach((order, i) => {
    const bids = seats.map((bot, seat) => bot.decideBid({
      orderIndex: i,
      ordersLeft: orders.length - i,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      capacityLeft: capacity[seat],
      ownScore: score[seat],
      seed,
      leg,
      seat,
    }));
    const judged = bids.map((bid, seat) => judgeBid(bid, order, capacity[seat]));
    let winnerSeat = -1;
    if (judged[0].valid && judged[1].valid) winnerSeat = bids[0] <= bids[1] ? 0 : 1;
    else if (judged[0].valid) winnerSeat = 0;
    else if (judged[1].valid) winnerSeat = 1;
    let earned = 0;
    if (winnerSeat >= 0) {
      earned = bids[winnerSeat] - order.cost;
      capacity[winnerSeat] -= order.size;
      score[winnerSeat] += earned;
    }
    entries.push({
      leg, orderIndex: i, size: order.size, ceiling: order.ceiling, cost: order.cost,
      bids: [bids[0] ?? null, bids[1] ?? null],
      valid: [judged[0].valid, judged[1].valid],
      bidReasons: [judged[0].reason, judged[1].reason],
      winnerSeat, earned,
      capacityAfter: [...capacity], scoreAfter: [...score],
      why: explainOrder(order, bids, judged, winnerSeat, seats),
    });
  });
  return { entries, score, capacity };
}

// Plain-language explanation of one order, shown on the replay screen.
export function explainOrder(order, bids, judged, winnerSeat, seats) {
  const label = (s) => (bids[s] === null || bids[s] === undefined ? 'passed' : `bid ${bids[s]}`);
  if (winnerSeat < 0) return `No winner: ${seats[0].name} ${label(0)} (${judged[0].reason}), ${seats[1].name} ${label(1)} (${judged[1].reason}).`;
  const loser = 1 - winnerSeat;
  const profit = bids[winnerSeat] - order.cost;
  if (!judged[loser].valid) return `${seats[winnerSeat].name} wins with ${bids[winnerSeat]} (+${profit} pts): ${seats[loser].name} ${label(loser)} — ${judged[loser].reason}.`;
  if (bids[0] === bids[1]) return `Tie at ${bids[0]}: seat priority gives the order to ${seats[winnerSeat].name} (+${profit} pts).`;
  return `${seats[winnerSeat].name} underbids ${seats[loser].name} ${bids[winnerSeat]} vs ${bids[loser]} and earns +${profit} pts (cost ${order.cost}).`;
}

// Full duel: the sequence twice, seats swapped, totals combined.
export function runDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const leg1 = playLeg(orders, botA, botB, seed, 1);
  const leg2 = playLeg(orders, botB, botA, seed, 2);
  const totalA = leg1.score[0] + leg2.score[1];
  const totalB = leg1.score[1] + leg2.score[0];
  const log = {
    game: 'BotArena', version: 1, seed,
    botA: botA.id, botB: botB.id, orders,
    legs: [leg1.entries, leg2.entries],
    legScores: [leg1.score, leg2.score],
    totals: { [botA.id]: totalA, [botB.id]: totalB },
    winner: totalA === totalB ? 'draw' : totalA > totalB ? botA.id : botB.id,
  };
  log.hash = hashText(JSON.stringify([seed, botA.id, botB.id, log.legs]));
  return log;
}

// Round-robin leaderboard: every pair, both seat orders, fixed seed set.
export function runLeaderboard(bots, seeds = [11, 42, 777]) {
  const table = new Map(bots.map((b) => [b.id, {
    bot: b, played: 0, wins: 0, draws: 0, losses: 0, leaguePoints: 0, scoreSum: 0,
  }]));
  for (let i = 0; i < bots.length; i++) {
    for (let j = 0; j < bots.length; j++) {
      if (i === j) continue;
      for (const seed of seeds) {
        const log = runDuel(bots[i], bots[j], seed);
        const row = table.get(bots[i].id);
        row.played += 1;
        row.scoreSum += log.totals[bots[i].id];
        if (log.winner === bots[i].id) { row.wins += 1; row.leaguePoints += 3; }
        else if (log.winner === 'draw') { row.draws += 1; row.leaguePoints += 1; }
        else row.losses += 1;
      }
    }
  }
  return [...table.values()]
    .map((r) => ({ ...r, avgScore: r.scoreSum / r.played }))
    .sort((a, b) => b.leaguePoints - a.leaguePoints || b.avgScore - a.avgScore);
}

// Version comparison: bot X and bot Y face the same opponents on the same
// seeds; report the score diff and every order whose outcome flipped.
export function compareBotVersions(botX, botY, opponents, seeds = [7, 42, 2026]) {
  const rows = [];
  const changedOrders = [];
  let totalX = 0, totalY = 0;
  for (const opponent of opponents) {
    let scoreX = 0, scoreY = 0;
    for (const seed of seeds) {
      const duelX = runDuel(botX, opponent, seed);
      const duelY = runDuel(botY, opponent, seed);
      scoreX += duelX.totals[botX.id];
      scoreY += duelY.totals[botY.id];
      duelX.legs.forEach((legEntries, legIdx) => {
        legEntries.forEach((entryX, k) => {
          const entryY = duelY.legs[legIdx][k];
          const focalSeat = legIdx === 0 ? 0 : 1; // focal bot is botA in runDuel
          const wonX = entryX.winnerSeat === focalSeat;
          const wonY = entryY.winnerSeat === focalSeat;
          if (wonX !== wonY) {
            changedOrders.push({
              opponent: opponent.name, seed, leg: legIdx + 1, orderIndex: k,
              size: entryX.size, ceiling: entryX.ceiling,
              bidX: entryX.bids[focalSeat], bidY: entryY.bids[focalSeat],
              result: wonY ? `${botY.name} now wins` : `${botX.name} won, ${botY.name} loses`,
            });
          }
        });
      });
    }
    totalX += scoreX; totalY += scoreY;
    rows.push({ opponent, scoreX, scoreY, diff: scoreY - scoreX });
  }
  return { botX, botY, rows, totalX, totalY, diff: totalY - totalX, changedOrders };
}
