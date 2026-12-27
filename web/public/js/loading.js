import { h } from './ui.js';

/**
 * The turning logo, shown while something is on its way. A quick page never
 * shows it. Once shown, it stays long enough not to flicker.
 */
const SHORTEST = 450;
let box = null;
let timer = null;
let until = 0;

const face = (side) => h('img', { src: '/icons/icon.svg', alt: '', class: side, width: '72', height: '72' });

export function startLoading(text = 'Loading…', { after = 0, atLeast = SHORTEST } = {}) {
  clearTimeout(timer);
  const open = () => {
    until = Math.max(until, Date.now() + atLeast);
    if (box) {
      box.lastChild.textContent = text;
      return;
    }
    box = h('div', { class: 'loader', role: 'status' }, h('div', { class: 'coin' }, face('front'), face('back')), h('p', {}, text));
    document.body.append(box);
  };
  if (after === 0) open();
  else if (!box) timer = setTimeout(open, after); // one that is there already keeps its words
}

/** Waits until the logo has been there long enough. */
export const shownLongEnough = () => new Promise((done) => { setTimeout(done, box ? Math.max(0, until - Date.now()) : 0); });

export function stopLoading() {
  clearTimeout(timer);
  box?.remove();
  box = null;
  until = 0;
}
