// "Pause motion" (WCAG 2.2.2): the nav button beside the sound toggle. It sets html.motion-paused, and then
//  · base.css ends the CSS loops (as reduced motion does; transitions stay),
//  · the marquees stop (core/motion.js), the hero's star and every createStage loop (core/stage.js) stop and
//    run again only for a moment after the visitor interacts with them,
//  · chapters with loops of their own read utils.js motionPaused() and listen to onMotionChange().
// The choice is kept per visitor (localStorage); with reduced motion the page starts paused.

import { prefersReducedMotion } from './utils.js';

const KEY = 'creation:motion';
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const write = (v) => { try { localStorage.setItem(KEY, v); } catch { /* storage blocked: this visit only */ } };

export function initMotionPause() {
  const root = document.documentElement;
  const buttons = Array.from(document.querySelectorAll('[data-motion-toggle]'));
  const set = (paused, tell) => {
    root.classList.toggle('motion-paused', paused);
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(paused)));
    if (tell) dispatchEvent(new CustomEvent('creation:motion', { detail: { paused } }));
  };
  // before any loop starts: the modules read the state when they start
  set(prefersReducedMotion() || read() === 'paused', false);
  buttons.forEach((b) => b.addEventListener('click', () => {
    const paused = !root.classList.contains('motion-paused');
    set(paused, true);
    write(paused ? 'paused' : 'on');
  }));
}
