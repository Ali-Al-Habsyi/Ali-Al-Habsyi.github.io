// Preloader: counts 0 → 100 while fonts and the hero scene come up, cycles
// through status lines, then opens like a shutter.

import { prefersReducedMotion } from './utils.js';

const STATUS = [
  'Initialising data nodes',
  'Lacing interlinks D_i → D_j',
  'Solving the DLCosmos fixed point',
  'Releasing the worms',
  'Calibrating the lenses',
  'Star system online',
];

export function runPreloader(readyPromise) {
  const root = document.querySelector('.preloader');
  const { gsap } = window;
  if (!root) return readyPromise;
  const count = root.querySelector('.preloader__num');
  const bar = root.querySelector('.preloader__bar i');
  const status = root.querySelector('.preloader__status');
  const reduced = prefersReducedMotion();
  const seen = sessionStorageGet('creation:visited');
  const minTime = reduced ? 0 : seen ? 0.9 : 2.1;

  const state = { p: 0 };
  let statusIdx = -1;
  const render = () => {
    const v = Math.round(state.p);
    count.textContent = String(v).padStart(3, '0');
    bar.style.transform = `scaleX(${state.p / 100})`;
    const idx = Math.min(STATUS.length - 1, Math.floor((state.p / 100) * STATUS.length));
    if (idx !== statusIdx) { statusIdx = idx; status.textContent = STATUS[idx]; }
  };
  // fake progress up to 86% over minTime, then finish when ready
  const t1 = gsap.to(state, { p: 86, duration: Math.max(0.6, minTime), ease: 'power2.inOut', onUpdate: render });

  return Promise.all([readyPromise, new Promise((r) => setTimeout(r, minTime * 1000))]).then(() => new Promise((resolve) => {
    t1.kill();
    sessionStorageSet('creation:visited', '1');
    const tl = gsap.timeline({ onComplete: () => { root.remove(); document.body.classList.remove('is-loading'); } });
    tl.to(state, { p: 100, duration: reduced ? 0.01 : 0.5, ease: 'power2.out', onUpdate: render })
      .to(root.querySelector('.preloader__inner'), { opacity: 0, y: -30, duration: reduced ? 0.01 : 0.5, ease: 'power2.in' }, '+=0.12')
      .call(resolve)
      .to(root, { clipPath: 'inset(0 0 100% 0)', duration: reduced ? 0.01 : 1.1, ease: 'creationInOut' }, '-=0.1');
  }));
}

function sessionStorageGet(k) { try { return sessionStorage.getItem(k); } catch { return null; } }
function sessionStorageSet(k, v) { try { sessionStorage.setItem(k, v); } catch { /* ignore */ } }
