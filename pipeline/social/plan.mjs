// The rules of the bots, as pure functions on the state (R2 social/state.json):
//   { v: 1, baseline: "<iso>", posts: { "<key>": { t, base?, bluesky?: { at, ref } | { pending } | { tries }, mastodon?: {...} } }, sent: { bluesky: [ms], mastodon: [ms] } }
// NOTHING IS POSTED TWICE: before a post the platform's entry becomes { pending: ms } and is saved; only after that is the post made. A post that is known
// not to have been made (the platform answered with an error) becomes { tries: n } and may be tried again (3 times); a post whose outcome is not known (the
// connection broke) stays pending, which counts as posted. A key recorded by the baseline run (base) is never posted.
// CAPS per platform: PER_HOUR and PER_DAY posts (counted from `sent`, the times of the posts), so a burst (an aftershock series) cannot flood an account.
export const HOUR = 3600e3, DEFAULT_CAPS = { perHour: 2, perDay: 8 }, KEEP_DAYS = 60;

const posted = (r, p) => !!(r && (r.base || (r[p] && (r[p].at || r[p].pending || r[p].skip))));
/** has this key been dealt with on every one of the platforms (used by the collector: a done key is not a candidate) */
export const isDone = (state, key, platforms) => { const r = state.posts[key]; return !!r && (!!r.base || platforms.every((p) => posted(r, p))); };

/** why a candidate is not posted on a platform now, or null when it may be */
export function reasonToSkip(state, p, c, now, caps) {
  if (c.t - now > 10 * 60e3) return "in the future";
  if (now - c.t > c.maxAgeH * HOUR) return "too old (" + c.maxAgeH + " h)";
  const r = state.posts[c.key];
  if (posted(r, p)) return "already posted";
  if (r && r[p] && (r[p].tries || 0) >= 3) return "gave up after 3 tries";
  const sent = state.sent[p] || [];
  if (sent.filter((t) => now - t < HOUR).length >= caps.perHour) return "hour cap " + caps.perHour;
  if (sent.filter((t) => now - t < 24 * HOUR).length >= caps.perDay) return "day cap " + caps.perDay;
  return null;
}

/** the order of the day: the important first, then the newest; one entry per key */
export function sortCandidates(list) {
  const seen = new Set();
  return list.slice().sort((a, b) => a.prio - b.prio || b.t - a.t).filter((c) => (seen.has(c.key) ? false : seen.add(c.key)));
}

export function begin(state, p, c, now) {
  const r = (state.posts[c.key] = state.posts[c.key] || { t: now });
  r[p] = { pending: now, tries: (r[p] && r[p].tries) || 0 };
  (state.sent[p] = state.sent[p] || []).push(now);
  for (const k of c.marks || []) if (!state.posts[k]) state.posts[k] = { t: now, base: 1 };   // a storm told as named and already a hurricane: its category is told too
}
export function success(state, p, c, now, ref) { state.posts[c.key][p] = { at: now, ref: String(ref || "").slice(0, 120) }; }
/** the platform refused: not posted, try again later (and give the cap slot back) */
export function failure(state, p, c, now) {
  const r = state.posts[c.key], tries = ((r[p] && r[p].tries) || 0) + 1;
  r[p] = { tries, last: now };
  const sent = state.sent[p]; const i = sent.lastIndexOf(now); if (i >= 0) sent.splice(i, 1);
}

export function prune(state, now) {
  for (const [k, r] of Object.entries(state.posts)) if (now - r.t > KEEP_DAYS * 864e5) delete state.posts[k];
  for (const p of Object.keys(state.sent)) state.sent[p] = state.sent[p].filter((t) => now - t < 48 * HOUR);
}
export const emptyState = () => ({ v: 1, baseline: null, posts: {}, sent: {} });
