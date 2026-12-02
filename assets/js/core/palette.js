// Command palette (⌘K / Ctrl+K / "/"): jump to any chapter, concept or document.
// Index sources: every section.chapter (data-title, data-preview), elements with
// data-palette="Label|Description" inside chapters, and assets/data/glossary.json
// (optional: [{ "term", "definition", "chapter" }]).
// Also wires J/K (or ]/[) to jump to the next/previous chapter.

import { $, $$, el, prefersReducedMotion } from './utils.js';
import { scrollToTarget, openExperiment } from './motion.js';

let entries = [];
let glossaryLoaded = false;

function collect() {
  const chapters = $$('section.chapter[id]');
  const out = chapters.map((c, i) => ({
    kind: 'Chapter', label: `${String(i + 1).padStart(2, '0')} · ${c.dataset.title || c.id}`, name: c.dataset.title || c.id, desc: c.dataset.preview || '', target: c, key: `${c.dataset.title} ${c.dataset.preview} ${c.id}`,
  }));
  $$('[data-palette]').forEach((n) => {
    const [label, desc = ''] = n.dataset.palette.split('|');
    const chapter = n.closest('section.chapter');
    out.push({ kind: n.dataset.paletteKind || 'Section', label, desc: desc || (chapter ? `in ${chapter.dataset.title}` : ''), target: n, key: `${label} ${desc}` });
  });
  // one entry per experiment of chapter 15; choosing it opens that page (core/motion.js openExperiment)
  $$('#experiments .xp-row[data-id]').forEach((row) => {
    const id = row.dataset.id, short = row.dataset.short || '';
    const text = (sel) => (row.querySelector(sel)?.textContent || '').replace(/\s+/g, ' ').trim();
    const title = text('.xp-row__title');
    out.push({ kind: 'Experiment', label: short ? `${id} · ${short}` : id, desc: title, target: row, exp: id, key: `${id} ${short} ${title} ${text('.xp-row__concept')}` });
  });
  return out;
}

async function loadGlossary() {
  if (glossaryLoaded) return;
  glossaryLoaded = true;
  try {
    const res = await fetch('assets/data/glossary.json', { cache: 'force-cache' });
    if (!res.ok) return;
    const terms = await res.json();
    for (const t of terms) {
      const target = (t.chapter && document.getElementById(t.chapter)) || null;
      entries.push({ kind: 'Concept', label: t.term, desc: t.definition, target, key: `${t.term} ${t.definition}` });
    }
  } catch { /* glossary is optional */ }
}

function score(q, text) {
  if (!q) return 1;
  text = text.toLowerCase();
  const idx = text.indexOf(q);
  if (idx >= 0) return 100 - Math.min(idx, 60) + (idx === 0 ? 40 : 0);
  // subsequence match
  let ti = 0, s = 0, run = 0;
  for (const ch of q) {
    const f = text.indexOf(ch, ti);
    if (f < 0) return 0;
    run = f === ti ? run + 1 : 0;
    s += 1 + run * 2;
    ti = f + 1;
  }
  return s;
}
// a match in an entry's name outranks a match in its description only, and a chapter's title outranks other
// names: "reality" finds 14 · The synthetic reality before a chapter whose preview mentions reality (and
// before E01 · Reality and data nodes), "E07" the experiment before the documents that cite it
const rank = (q, e) => {
  const s = score(q, e.key);
  if (!q || !s || !(e.name || e.label).toLowerCase().includes(q)) return s;
  return s + (e.kind === 'Chapter' ? 100 : 60);
};

export function initPalette() {
  const { gsap } = window;
  const reduced = prefersReducedMotion();
  const dialog = el('div', { class: 'palette', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Search chapters and concepts', hidden: true }, [
    el('div', { class: 'palette__backdrop', 'data-close': '' }),
    el('div', { class: 'palette__box' }, [
      el('div', { class: 'palette__head' }, [
        el('span', { class: 'palette__icon', 'aria-hidden': 'true', html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="11" cy="11" r="7"/><path d="m20 20-4.2-4.2"/></svg>' }),
        el('input', { class: 'palette__input', type: 'text', placeholder: 'Jump to a chapter, concept or document…', 'aria-label': 'Search', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'palette-list', autocomplete: 'off', spellcheck: 'false' }),
        el('kbd', { class: 'palette__esc' }, 'esc'),
      ]),
      el('ul', { class: 'palette__list', id: 'palette-list', role: 'listbox' }),
      el('div', { class: 'palette__foot t-micro' }, [
        el('span', {}, '↑↓ to move · ↵ to jump'), el('span', {}, 'J / K: next / previous chapter'),
      ]),
    ]),
  ]);
  document.body.append(dialog);
  const input = $('.palette__input', dialog);
  const list = $('.palette__list', dialog);
  let results = [], active = 0, lastFocus = null, open = false;

  const render = () => {
    const q = input.value.trim().toLowerCase();
    results = entries.map((e) => ({ e, s: rank(q, e) })).filter((r) => r.s > 0).sort((a, b) => b.s - a.s).slice(0, 40).map((r) => r.e);
    active = Math.min(active, Math.max(0, results.length - 1));
    list.replaceChildren(...results.map((r, i) => el('li', {
      class: `palette__item${i === active ? ' is-active' : ''}`, role: 'option', id: `pal-${i}`, 'aria-selected': String(i === active),
      onclick: () => go(i), onmousemove: () => setActive(i),
    }, [el('span', { class: 'palette__kind' }, r.kind), el('span', { class: 'palette__label' }, r.label), el('span', { class: 'palette__desc' }, r.desc)])));
    if (!results.length) list.append(el('li', { class: 'palette__empty' }, 'No match. Try “cosmos”, “worm” or “interlink”.'));
    input.setAttribute('aria-activedescendant', results.length ? `pal-${active}` : '');
  };
  const setActive = (i) => {
    if (i === active) return;
    active = i;
    $$('.palette__item', list).forEach((n, k) => { n.classList.toggle('is-active', k === i); n.setAttribute('aria-selected', String(k === i)); });
    input.setAttribute('aria-activedescendant', `pal-${i}`);
    $(`#pal-${i}`, list)?.scrollIntoView({ block: 'nearest' });
  };
  const go = (i) => {
    const r = results[i];
    if (!r) return;
    close();
    if (r.exp) { openExperiment(r.exp); return; }
    if (r.target) {
      scrollToTarget(r.target, { offset: -90 });
      r.target.classList.remove('is-flash');
      void r.target.offsetWidth;
      r.target.classList.add('is-flash');
    }
  };
  function show() {
    if (open) return;
    open = true;
    entries = collect();
    loadGlossary().then(() => open && render());
    lastFocus = document.activeElement;
    dialog.hidden = false;
    input.value = '';
    active = 0;
    render();
    window.__site?.lenis?.stop();
    if (!reduced && gsap) {
      gsap.fromTo('.palette__box', { y: 24, opacity: 0, scale: 0.98 }, { y: 0, opacity: 1, scale: 1, duration: 0.5, ease: 'creation' });
      gsap.fromTo('.palette__backdrop', { opacity: 0 }, { opacity: 1, duration: 0.3 });
    }
    requestAnimationFrame(() => input.focus());
  }
  function close() {
    if (!open) return;
    open = false;
    dialog.hidden = true;
    window.__site?.lenis?.start();
    lastFocus?.focus?.({ preventScroll: true });
  }
  input.addEventListener('input', () => { active = 0; render(); });
  dialog.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(Math.min(results.length - 1, active + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(Math.max(0, active - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); go(active); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab') { e.preventDefault(); input.focus(); }
  });

  const typing = (t) => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); open ? close() : show(); return; }
    if (open || typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === '/') { e.preventDefault(); show(); return; }
    if (['j', 'k', ']', '['].includes(e.key)) {
      const stops = $$('.hero, section.chapter[id]');
      const tops = stops.map((c) => c.getBoundingClientRect().top + window.scrollY);
      const y = window.scrollY + 48;
      let current = 0;
      tops.forEach((t, i) => { if (t <= y) current = i; });
      const forward = e.key === 'j' || e.key === ']';
      const target = stops[Math.max(0, Math.min(stops.length - 1, current + (forward ? 1 : -1)))];
      if (target) { e.preventDefault(); scrollToTarget(target); }
    }
  });
  $$('[data-palette-open]').forEach((b) => b.addEventListener('click', show));
  return { open: show, close };
}
