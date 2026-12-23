// Built-in deterministic reference bots. A bot is an object with
// { id, name, blurb, bid(state) } where bid returns an integer bid in
// points, or null to pass. State holds only what the bot may see:
// the order (size, ceiling, cost), its own capacity and score, how many
// orders are left, and a seeded rng for reproducible randomness.

const clampBid = (state, want) => {
  if (state.capacityLeft < state.size) return null;
  const bid = Math.min(state.ceiling, Math.max(state.cost + 1, Math.round(want)));
  return bid > state.cost ? bid : null;
};

export const BOTS = [
  {
    id: 'sprint', name: 'Sprint', blurb: 'Bids just above cost to win volume.',
    bid: (s) => clampBid(s, s.cost + 1 + (s.size >= 4 ? 1 : 0)),
  },
  {
    id: 'marge', name: 'Marge', blurb: 'Bids for margin: near the ceiling, passes thin orders.',
    bid: (s) => (s.ceiling - s.cost < 5 ? null : clampBid(s, s.cost + (s.ceiling - s.cost) * 0.72)),
  },
  {
    id: 'taktik', name: 'Taktik', blurb: 'Adapts margin to remaining capacity and orders left.',
    bid: (s) => {
      const pressure = s.capacityLeft / Math.max(1, s.ordersLeft); // capacity per order left
      const share = pressure > 1.4 ? 0.18 : pressure > 0.8 ? 0.38 : 0.6;
      if (s.ceiling - s.cost < 2 && pressure < 0.8) return null;
      return clampBid(s, s.cost + (s.ceiling - s.cost) * share);
    },
  },
  {
    id: 'zufall-fix', name: 'Zufall-fix', blurb: 'Seeded pseudo-random bids — same seed, same bids.',
    bid: (s) => {
      if (s.rng() < 0.15) return null;
      return clampBid(s, s.cost + 1 + s.rng() * Math.max(1, s.ceiling - s.cost - 1));
    },
  },
  {
    id: 'sparfuchs', name: 'Sparfuchs', blurb: 'Hoards capacity for small, rich orders; snipes late.',
    bid: (s) => {
      const richness = (s.ceiling - s.cost) / s.size;
      if (s.ordersLeft > 6 && richness < 2.2) return null;
      return clampBid(s, s.cost + (s.ceiling - s.cost) * (s.ordersLeft <= 6 ? 0.25 : 0.45));
    },
  },
];

// Two versions of one bot family, for the version-comparison screen.
export const VERSIONS = [
  {
    id: 'taktik-v1', name: 'Taktik v1', blurb: 'First cut: fixed 40% margin share.',
    bid: (s) => clampBid(s, s.cost + (s.ceiling - s.cost) * 0.4),
  },
  {
    id: 'taktik-v2', name: 'Taktik v2', blurb: 'Capacity-aware margin share (current Taktik).',
    bid: BOTS.find((b) => b.id === 'taktik').bid,
  },
  {
    id: 'marge-v1', name: 'Marge v1', blurb: 'Greedy: 85% of the ceiling headroom.',
    bid: (s) => clampBid(s, s.cost + (s.ceiling - s.cost) * 0.85),
  },
  {
    id: 'marge-v2', name: 'Marge v2', blurb: 'Passes thin orders, bids 72% headroom.',
    bid: BOTS.find((b) => b.id === 'marge').bid,
  },
];

export const botById = (id) => [...BOTS, ...VERSIONS].find((b) => b.id === id) ?? BOTS[0];
