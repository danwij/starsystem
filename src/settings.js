// What the player can choose on the settings screen. No graphics here, so it can be tested in Node.
/** id: [title, [value, button text], ...]. The first choice is the default. */
export const OPTIONS = {
  style: ['Picture style', ['cartoon', 'Cartoon'], ['real', 'Realistic']],
  full: ['Screen', [false, 'Window'], [true, 'Full screen']],
  lines: ['Resolution', [0, 'Auto'], [720, '720p'], [1080, '1080p'], [1440, '1440p'], [2160, '4K']],
  fps: ['Frame rate limit', [0, 'No limit'], [30, '30'], [60, '60'], [120, '120'], [144, '144']],
};

/** Saved settings, with anything missing or unknown put back to the default. */
export function clean(saved) {
  return Object.fromEntries(Object.entries(OPTIONS).map(([id, [, ...choices]]) =>
    [id, (choices.find(([v]) => v === saved?.[id]) || choices[0])[0]]));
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
