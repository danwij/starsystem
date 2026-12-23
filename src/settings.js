// What the player can choose on the settings screen. No graphics here, so it can be tested in Node.
/** id: [title, [value, button text], ...]. The first choice is the default. */
export const OPTIONS = {
  scale: ['Scale of new games', ['fun', 'Fun'], ['real', 'Realistic']],
  style: ['Picture style', ['cartoon', 'Cartoon'], ['real', 'Realistic']],
  music: ['Music', [true, 'On'], [false, 'Off']],
  full: ['Screen', [false, 'Window'], [true, 'Full screen']],
  lines: ['Resolution', [0, 'Auto'], [480, '480p'], [600, '600p'], [720, '720p'], [768, '768p'], [900, '900p'],
    [1080, '1080p'], [1200, '1200p'], [1440, '1440p'], [1600, '1600p'], [2160, '4K'], [2880, '5K']],
  fps: ['Frame rate limit', [0, 'No limit'], [30, '30'], [60, '60'], [120, '120'], [144, '144']],
};

/** Saved settings, with anything missing or unknown put back to the default. */
export function clean(saved) {
  return Object.fromEntries(Object.entries(OPTIONS).map(([id, [, ...choices]]) =>
    [id, (choices.find(([v]) => v === saved?.[id]) || choices[0])[0]]));
}

/** The resolution closest to a screen that is `height` pixels high. */
export function bestLines(height) {
  return OPTIONS.lines.slice(2).map(([v]) => v).reduce((a, b) => (Math.abs(b - height) < Math.abs(a - height) ? b : a));
}

/** Returns a function that says whether it is time to draw again, keeping the average at or below `fps` (0 = always). */
export function limiter() {
  let next = 0;
  return (now, fps) => {
    if (!fps) return true;
    if (now < next - 1) return false; // screens tick slightly unevenly
    next = Math.max(next + 1000 / fps, now);
    return true;
  };
}

/** Returns a function that says how much stronger the mouse wheel should zoom: 1 for a slow notch, up to 6 for a fast spin. One notch is 100. */
export function wheelBoost() {
  let spin = 0, last = 0;
  return (now, delta) => {
    if (delta * spin < 0) spin = 0; // turning back starts gently again
    spin = spin * Math.exp((last - now) / 250) + delta / 100; last = now;
    return Math.min(6, Math.max(1, Math.abs(spin)));
  };
}

/** Whether release `tag` ("v1.0.10") is newer than `version` ("1.0.9"). */
export const newer = (tag, version) => /^v\d/.test(tag) && tag.slice(1).localeCompare(version, 'en', { numeric: true }) > 0;
