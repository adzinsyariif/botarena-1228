// Duel-log export and import: a finished duel as portable JSON.
// exportDuelLogJSON(log)  -> string you can save, share, or paste back in
// importDuelLogJSON(text) -> validated log object, or throws with a reason
// The log carries seed, both bot ids, all 30 orders, every bid of both
// legs, running capacity/score, totals, winner and the short log hash, so
// anyone can replay the exact duel order by order.

import { hashText } from './engine.js';

export function exportDuelLogJSON(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJSON(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch {
    throw new Error('Import failed: that is not valid JSON.');
  }
  if (!log || log.game !== 'BotArena') throw new Error('Import failed: not a BotArena duel log.');
  if (!Number.isInteger(log.seed) || !log.botA || !log.botB) {
    throw new Error('Import failed: log is missing seed or bot ids.');
  }
  if (!Array.isArray(log.orders) || log.orders.length !== 30) {
    throw new Error('Import failed: log must contain exactly 30 orders.');
  }
  if (!Array.isArray(log.legs) || log.legs.length !== 2
      || log.legs.some((leg) => !Array.isArray(leg) || leg.length !== 30)) {
    throw new Error('Import failed: log must contain two legs of 30 orders.');
  }
  const expectedHash = hashText(JSON.stringify([log.seed, log.botA, log.botB, log.legs]));
  if (log.hash !== expectedHash) {
    throw new Error(`Import failed: hash mismatch (log says ${log.hash}, bids hash to ${expectedHash}).`);
  }
  return log;
}

// One-line human summary of a duel log, used in lists and the replay header.
export function summarizeDuelLog(log, nameOf) {
  const a = nameOf(log.botA), b = nameOf(log.botB);
  const result = log.winner === 'draw'
    ? 'draw'
    : `${nameOf(log.winner)} wins`;
  return `Seed ${log.seed} · ${a} ${log.totals[log.botA]} — ${log.totals[log.botB]} ${b} · ${result} · #${log.hash}`;
}
