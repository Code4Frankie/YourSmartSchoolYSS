/** Money is whole kobo everywhere, and is shown and typed in naira. */
const naira = new Intl.NumberFormat('en-NG', { minimumFractionDigits: 0 });
const withKobo = new Intl.NumberFormat('en-NG', { minimumFractionDigits: 2 });

export function showMoney(kobo) {
  const size = Math.abs(kobo);
  return `${kobo < 0 ? '-' : ''}₦${(size % 100 === 0 ? naira : withKobo).format(size / 100)}`;
}

/** "25,000", "₦25 000" or "25000.50" to kobo. Anything unclear is NaN. */
export function readMoney(text) {
  const match = /^(-?)₦?(\d{1,3}(?:[, ]\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) return NaN;
  const kobo = Number(match[2].replace(/[, ]/g, '')) * 100 + Number((match[3] ?? '').padEnd(2, '0'));
  return match[1] ? -kobo : kobo;
}

/** What to put in a box for typing. */
export const typedMoney = (kobo) => (kobo === undefined ? '' : showMoney(kobo).replace('₦', ''));
