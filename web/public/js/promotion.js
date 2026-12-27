/**
 * Suggests where a class goes at the end of a year. The admin always sees
 * the suggestion and can change it. No sure match means no suggestion.
 */
const NEXT_LEVEL = { nursery: 'primary', primary: 'jss', jss: 'ss' };
const LAST_STEP = { nursery: 1, primary: 5, jss: 3, ss: 3 };
// Leaving school is suggested later than moving on, because it matters more.
const LEAVING_STEP = { nursery: 3, primary: 6, jss: 3, ss: 3 };

const split = (cls) => {
  const match = /^(.*?)\s*(\d+)$/.exec(cls.name.trim());
  return match ? { stem: match[1].toLowerCase(), step: Number(match[2]) } : null;
};

/** The same section if there is one, or the only class there is. */
function pick(cls, candidates) {
  const same = candidates.find((c) => (c.section || '').toLowerCase() === (cls.section || '').toLowerCase());
  return same ?? (candidates.length === 1 ? candidates[0] : null);
}

export function suggestNext(cls, classes) {
  const here = split(cls);
  if (!here) return '';
  const at = (test) => classes.filter((c) => { const s = split(c); return s && test(c, s); });

  const up = at((c, s) => c.level === cls.level && s.stem === here.stem && s.step === here.step + 1);
  if (up.length > 0) return pick(cls, up)?.id ?? '';
  if (here.step < LAST_STEP[cls.level]) return '';

  const level = NEXT_LEVEL[cls.level];
  if (!level || !classes.some((c) => c.level === level)) {
    return here.step >= LEAVING_STEP[cls.level] ? 'graduate' : '';
  }
  return pick(cls, at((c, s) => c.level === level && s.step === 1))?.id ?? '';
}
