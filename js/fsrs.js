// FSRS-5 memory model (Free Spaced Repetition Scheduler), the algorithm used by modern Anki.
export const DEFAULT_W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
const DECAY = -0.5, FACTOR = 19 / 81;
const clampD = d => Math.min(10, Math.max(1, d));

export function retrievability(t, s) { return Math.pow(1 + FACTOR * t / s, DECAY); }
export function intervalFor(s, retention, maxIvl = 36500) {
  const ivl = s / FACTOR * (Math.pow(retention, 1 / DECAY) - 1);
  return Math.min(maxIvl, Math.max(1, Math.round(ivl)));
}
export function initS(w, g) { return Math.max(0.1, w[g - 1]); }
export function initD(w, g) { return clampD(w[4] - Math.exp(w[5] * (g - 1)) + 1); }
export function nextD(w, d, g) {
  const delta = -w[6] * (g - 3);
  const dp = d + delta * (10 - d) / 9;               // linear damping
  return clampD(w[7] * initD(w, 4) + (1 - w[7]) * dp); // mean reversion
}
export function recallS(w, d, s, r, g) {
  const hard = g === 2 ? w[15] : 1, easy = g === 4 ? w[16] : 1;
  return s * (1 + Math.exp(w[8]) * (11 - d) * Math.pow(s, -w[9]) * (Math.exp(w[10] * (1 - r)) - 1) * hard * easy);
}
export function forgetS(w, d, s, r) {
  const sf = w[11] * Math.pow(d, -w[12]) * (Math.pow(s + 1, w[13]) - 1) * Math.exp(w[14] * (1 - r));
  return Math.min(sf, s / Math.exp(w[17] * w[18]));
}
export function shortTermS(w, s, g) { return Math.max(0.1, s * Math.exp(w[17] * (g - 3 + w[18]))); }
