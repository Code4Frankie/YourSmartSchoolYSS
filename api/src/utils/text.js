/** A pattern that finds the typed text as it is, ignoring capitals. */
export const containing = (text) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
