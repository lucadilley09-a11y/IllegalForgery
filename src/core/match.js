// Turn-taking for party games: who holds the special role (guard, seeker, host of the round...) in which round.

// Who guards in which round. Everyone guards once; with an uneven count the wrap-around gives a few
// players a second turn. With an AI guard nobody rotates and the host's three rounds are all forger rounds.
export function planMatch(ids, settings, rand = Math.random) {
  const order = [...ids];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (settings.guard === 'ai') return { of: 3, guardsOf: () => [] };  // a game with a computer-run role: nobody rotates
  const per = Math.min(settings.guards, Math.max(1, order.length - 1));
  const of = Math.max(1, Math.ceil(order.length / per));
  return { of, guardsOf: (r) => Array.from({ length: per }, (_, k) => order[(r * per + k) % order.length]) };
}
