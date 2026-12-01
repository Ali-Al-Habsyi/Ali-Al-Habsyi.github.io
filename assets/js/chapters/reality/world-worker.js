// Builds World(WorldSpec.default5(seed)) and world.sample(n, sampleSeed) off the main thread for the
// chapter #reality (assets/js/chapters/reality.js), reporting every lens as it is drawn. The lenses and the
// sample travel back as transferred typed arrays; World.revive() restores the classes on the page.
import { World } from './world.js';

self.onmessage = (e) => {
  const { seed = 7, sample = [8, 99] } = e.data || {};
  try {
    const w = new World({ seed, defer: true });
    for (const step of w.steps) self.postMessage({ type: 'step', step });
    const s = w.sample(sample[0], sample[1]);
    const buffers = new Set(w.transferables());
    for (const part of [s.clean, s.X, s.noise]) for (const a of Object.values(part)) buffers.add(a.buffer);
    self.postMessage({
      type: 'done',
      world: { seed: w.seed, entanglement: w.entanglement, nodeSeeds: w.nodeSeeds, lenses: w.lenses },
      sample: s,
    }, [...buffers]);
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err?.message || err) });
  }
};
