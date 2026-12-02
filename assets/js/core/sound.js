// Generative ambient soundtrack (off by default; starts only on a click).
// A slow pad of detuned oscillators through a breathing low-pass filter and a
// synthetic reverb; the chord follows the act on screen and the filter opens
// with scroll velocity. Soft "ticks" accompany presses of interactive controls.

import { prefersReducedMotion } from './utils.js';

const ACT_CHORDS = {
  // MIDI notes (low → high)
  0: [38, 45, 52, 57, 62, 64],      // D: Dsus-ish shimmering opening
  1: [38, 45, 50, 57, 60, 65],      // Dm9
  2: [34, 41, 46, 53, 57, 62],      // Bbmaj9
  3: [31, 38, 43, 50, 53, 58],      // Gm9
  4: [29, 36, 41, 48, 52, 57],      // Fmaj7
  5: [33, 40, 45, 52, 55, 60],      // Am7: Act V, the reconstruction
  6: [38, 45, 50, 57, 62, 66],      // D: the coda resolves the opening
};
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function initSound() {
  const btn = document.querySelector('[data-sound-toggle]');
  if (!btn) return null;
  let ctx = null, master = null, filter = null, voices = [], verbIn = null, on = false, act = 0, raf = 0;

  function impulse(ac, seconds = 4.5, decay = 3.2) {
    const len = Math.floor(ac.sampleRate * seconds);
    const buf = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  function build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -24; comp.ratio.value = 3;
    filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 600; filter.Q.value = 0.7;
    const verb = ctx.createConvolver(); verb.buffer = impulse(ctx);
    const wet = ctx.createGain(); wet.gain.value = 0.55;
    const dry = ctx.createGain(); dry.gain.value = 0.6;
    verbIn = ctx.createGain();
    filter.connect(dry); filter.connect(verb); verb.connect(wet);
    dry.connect(master); wet.connect(master); master.connect(comp); comp.connect(ctx.destination);
    // breathing LFO on the filter
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 260;
    lfo.connect(lfoGain); lfoGain.connect(filter.frequency); lfo.start();
    // six voices, two detuned oscillators each
    for (let i = 0; i < 6; i++) {
      const g = ctx.createGain(); g.gain.value = i === 0 ? 0.16 : 0.07;
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      const oscs = [0, 1].map((k) => {
        const o = ctx.createOscillator();
        o.type = i === 0 ? 'sine' : k ? 'sawtooth' : 'triangle';
        o.detune.value = (k ? 7 : -7) + (Math.random() - 0.5) * 4;
        o.connect(g); o.start();
        return o;
      });
      if (pan) { pan.pan.value = ((i % 3) - 1) * 0.45; g.connect(pan); pan.connect(filter); } else g.connect(filter);
      voices.push({ g, oscs });
    }
    setChord(act, 0.01);
    return true;
  }

  function setChord(a, glide = 3.5) {
    act = a;
    if (!ctx) return;
    const notes = ACT_CHORDS[a] || ACT_CHORDS[0];
    const t = ctx.currentTime;
    voices.forEach((v, i) => v.oscs.forEach((o) => {
      o.frequency.cancelScheduledValues(t);
      o.frequency.setTargetAtTime(mtof(notes[i % notes.length] + (i > 3 ? 12 : 0)), t, glide / 3);
    }));
  }

  // the filter follows the scroll velocity: the loop runs while the page moves and stops at rest
  // (Lenis scroll events start it again), instead of re-scheduling the same value every frame
  let target = -1;
  function tick() {
    raf = 0;
    if (!on || !ctx) return;
    const vel = Math.min(60, Math.abs(window.__site?.lenis?.velocity || 0));
    const next = 520 + vel * 42;
    if (Math.abs(next - target) > 0.5) { target = next; filter.frequency.setTargetAtTime(target, ctx.currentTime, 0.25); }
    if (vel > 0) raf = requestAnimationFrame(tick);
  }
  const wake = () => { if (on && !raf) raf = requestAnimationFrame(tick); };

  function blip() {
    if (!on || !ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(1320, t); o.frequency.exponentialRampToValueAtTime(660, t + 0.12);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.2);
  }

  async function toggle() {
    if (!ctx && !build()) return;
    on = !on;
    btn.setAttribute('aria-pressed', String(on));
    btn.classList.toggle('is-on', on);
    try { localStorage.setItem('creation:sound', on ? '1' : '0'); } catch { /* ignore */ }
    const t = ctx.currentTime;
    if (on) {
      await ctx.resume();
      master.gain.cancelScheduledValues(t);
      master.gain.setTargetAtTime(prefersReducedMotion() ? 0.12 : 0.18, t, 1.2);
      target = -1; cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
    } else {
      master.gain.cancelScheduledValues(t);
      master.gain.setTargetAtTime(0, t, 0.4);
      cancelAnimationFrame(raf); raf = 0;
      setTimeout(() => { if (!on) ctx.suspend(); }, 1600);
    }
  }
  btn.addEventListener('click', toggle);
  window.__site?.lenis?.on?.('scroll', wake);
  document.addEventListener('pointerdown', (e) => { if (e.target.closest('button, .btn, input[type=range]') && !e.target.closest('[data-sound-toggle]')) blip(); });
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else if (on) ctx.resume(); });

  // follow the acts: the i-th interlude (Act I … Act V, the Coda) sets chord i + 1; chapters keep the last one
  const { ScrollTrigger } = window;
  document.querySelectorAll('.interlude').forEach((sec, i) => {
    ScrollTrigger?.create({ trigger: sec, start: 'top 60%', onEnter: () => setChord(i + 1), onLeaveBack: () => setChord(i) });
  });
  return { toggle, setChord };
}
