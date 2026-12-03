// Command palette (⌘K / Ctrl+K / "/"): jump to any chapter, concept or document.
// Index sources: every section.chapter (data-title, data-preview), elements with
// data-palette="Label|Description" inside chapters, and assets/data/glossary.json
// (optional: [{ "term", "definition", "chapter" }]).
// Also wires J/K (or ]/[) to jump to the next/previous chapter. These single-key shortcuts (J, K, [, ], /) never
// fire in a field, a dialog or the open menu, and the switch in the palette's footer turns them off (kept per
// visitor; WCAG 2.1.4). Ctrl / ⌘ K always works.
// On a page without the chapters (404.html) the chapters come from the menu, and an entry whose target is not on
// the page opens the site at it (/#id).

import { $, $$, el, prefersReducedMotion } from './utils.js';
import { scrollToTarget, openExperiment, focusTarget } from './motion.js';

let entries = [];
let glossary = null;
// the site's root, whatever the page's address (the 404 page is served at any missing path)
const SITE = new URL('../../../', import.meta.url);
const KEYS = 'creation:keys';
const keysOn = () => { try { return localStorage.getItem(KEYS) !== 'off'; } catch { return true; } };
const saveKeys = (on) => { try { localStorage.setItem(KEYS, on ? 'on' : 'off'); } catch { /* this visit only */ } };

function collect() {
  const chapters = $$('section.chapter[id]');
  const out = chapters.map((c, i) => ({
    kind: 'Chapter', label: `${String(i + 1).padStart(2, '0')} · ${c.dataset.title || c.id}`, name: c.dataset.title || c.id, desc: c.dataset.preview || '', target: c, key: `${c.dataset.title} ${c.dataset.preview} ${c.id}`,
  }));
  // no chapters on this page (404): the menu lists them, and they open on the site
  if (!chapters.length) {
    $$('.menu__item a').forEach((a) => {
      const id = (a.getAttribute('href') || '').split('#')[1];
      if (!id) return;
      const n = $('.n', a)?.textContent || '', t = $('.t', a)?.textContent || id, desc = a.dataset.preview || '';
      out.push({ kind: 'Chapter', label: `${n} · ${t}`, name: t, desc, target: null, away: id, key: `${t} ${desc} ${id}` });
    });
  }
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
  return out.concat(concepts());
}

// the glossary sits next to this module's folder (assets/data), so it loads from any page address
async function loadGlossary() {
  if (glossary) return;
  glossary = [];
  try {
    const res = await fetch(new URL('../../data/glossary.json', import.meta.url), { cache: 'force-cache' });
    if (res.ok) glossary = await res.json();
  } catch { /* glossary is optional */ }
}
function concepts() {
  return (glossary || []).map((t) => {
    const target = (t.chapter && document.getElementById(t.chapter)) || null;
    return { kind: 'Concept', label: t.term, desc: t.definition, target, away: target ? null : t.chapter || null, key: `${t.term} ${t.definition}` };
  });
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
  const hasChapters = $$('section.chapter[id]').length > 0;
  const keysBtn = el('button', { class: 'palette__keys', type: 'button', 'aria-pressed': String(keysOn()) }, [
    'Single-key shortcuts', el('span', { class: 'palette__state', 'aria-hidden': 'true' }),
  ]);
  const dialog = el('div', { class: 'palette', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Search chapters and concepts', hidden: true }, [
    el('div', { class: 'palette__backdrop', 'data-close': '' }),
    el('div', { class: 'palette__box' }, [
      el('div', { class: 'palette__head' }, [
        el('span', { class: 'palette__icon', 'aria-hidden': 'true', html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="11" cy="11" r="7"/><path d="m20 20-4.2-4.2"/></svg>' }),
        el('input', { class: 'palette__input', type: 'text', placeholder: 'Jump to a chapter, concept or document…', 'aria-label': 'Search', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'palette-list', 'aria-autocomplete': 'list', autocomplete: 'off', spellcheck: 'false' }),
        el('kbd', { class: 'palette__esc' }, 'esc'),
      ]),
      el('ul', { class: 'palette__list', id: 'palette-list', role: 'listbox', 'aria-label': 'Results' }),
      el('p', { class: 'sr-only', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' }),
      el('div', { class: 'palette__foot t-micro' }, [
        el('span', {}, '↑↓ to move · ↵ to jump'),
        el('span', { class: 'palette__keyset' }, [hasChapters ? el('span', { class: 'palette__hint' }, 'J / K: next / previous chapter · / search') : null, keysBtn]),
      ]),
    ]),
  ]);
  document.body.append(dialog);
  const input = $('.palette__input', dialog);
  const list = $('.palette__list', dialog);
  const status = $('[role="status"]', dialog);
  let results = [], active = 0, lastFocus = null, open = false, said = 0;

  const showKeys = () => {
    const on = keysOn();
    keysBtn.setAttribute('aria-pressed', String(on));
    $('.palette__state', keysBtn).textContent = on ? 'on' : 'off';
  };
  showKeys();
  keysBtn.addEventListener('click', () => { saveKeys(!keysOn()); showKeys(); });

  const render = () => {
    const q = input.value.trim().toLowerCase();
    results = entries.map((e) => ({ e, s: rank(q, e) })).filter((r) => r.s > 0).sort((a, b) => b.s - a.s).slice(0, 40).map((r) => r.e);
    active = Math.min(active, Math.max(0, results.length - 1));
    list.replaceChildren(...results.map((r, i) => el('li', {
      class: `palette__item${i === active ? ' is-active' : ''}`, role: 'option', id: `pal-${i}`, 'aria-selected': String(i === active),
      onclick: () => go(i), onmousemove: () => setActive(i),
    }, [el('span', { class: 'palette__kind' }, r.kind), el('span', { class: 'palette__label' }, r.label), el('span', { class: 'palette__desc' }, r.desc)])));
    if (!results.length) list.append(el('li', { class: 'palette__empty', role: 'presentation' }, q ? 'No match. Try “cosmos”, “worm” or “interlink”.' : 'Loading…'));
    if (results.length) input.setAttribute('aria-activedescendant', `pal-${active}`); else input.removeAttribute('aria-activedescendant');
    // the count is said once typing pauses
    clearTimeout(said);
    said = setTimeout(() => { status.textContent = results.length ? `${results.length} result${results.length === 1 ? '' : 's'}` : q ? 'No match' : ''; }, 450);
  };
  const setActive = (i) => {
    if (i === active) return;
    active = i;
    $$('.palette__item', list).forEach((n, k) => { n.classList.toggle('is-active', k === i); n.setAttribute('aria-selected', String(k === i)); });
    input.setAttribute('aria-activedescendant', `pal-${i}`);
    $(`#pal-${i}`, list)?.scrollIntoView({ block: 'nearest' });
  };
  // the page goes to the choice and the focus with it (the next Tab continues from there, not from where the
  // palette was opened)
  const go = (i) => {
    const r = results[i];
    if (!r) return;
    if (r.exp && document.getElementById('experiments')) { close(false); openExperiment(r.exp, { focus: true }); return; }
    if (r.target) {
      close(false);
      scrollToTarget(r.target, { offset: -90 });
      focusTarget(r.target);
      r.target.classList.remove('is-flash');
      void r.target.offsetWidth;
      r.target.classList.add('is-flash');
      return;
    }
    if (r.away) { close(false); location.href = new URL(`#${r.away}`, SITE).href; }
  };
  function show() {
    if (open) return;
    open = true;
    entries = collect();
    loadGlossary().then(() => { if (!open) return; entries = collect(); render(); });
    lastFocus = document.activeElement;
    dialog.hidden = false;
    input.value = '';
    active = 0;
    showKeys();
    render();
    window.__site?.lenis?.stop();
    if (!reduced && gsap) {
      gsap.fromTo('.palette__box', { y: 24, opacity: 0, scale: 0.98 }, { y: 0, opacity: 1, scale: 1, duration: 0.5, ease: 'creation' });
      gsap.fromTo('.palette__backdrop', { opacity: 0 }, { opacity: 1, duration: 0.3 });
    }
    requestAnimationFrame(() => input.focus());
  }
  function close(restore = true) {
    if (!open) return;
    open = false;
    dialog.hidden = true;
    status.textContent = '';
    window.__site?.lenis?.start();
    if (restore) lastFocus?.focus?.({ preventScroll: true });
  }
  input.addEventListener('input', () => { active = 0; render(); });
  dialog.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && e.target === input) { e.preventDefault(); setActive(Math.min(results.length - 1, active + 1)); }
    else if (e.key === 'ArrowUp' && e.target === input) { e.preventDefault(); setActive(Math.max(0, active - 1)); }
    else if (e.key === 'Enter' && e.target === input) { e.preventDefault(); go(active); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    // the focus stays in the palette: Tab goes between the search field and the shortcut switch
    else if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === input ? keysBtn : input).focus(); }
  });

  const typing = (t) => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.closest?.('[role="textbox"], [role="combobox"], [contenteditable="true"]'));
  const busy = () => document.body.classList.contains('menu-open') || !!document.querySelector('dialog[open]');
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); open ? close() : show(); return; }
    if (open || typing(e.target) || e.metaKey || e.ctrlKey || e.altKey || !keysOn() || busy()) return;
    if (e.key === '/') { e.preventDefault(); show(); return; }
    if (['j', 'k', ']', '['].includes(e.key)) {
      const stops = $$('.hero, section.chapter[id]');
      if (!stops.length) return;
      const tops = stops.map((c) => c.getBoundingClientRect().top + window.scrollY);
      const y = window.scrollY + 48;
      let current = 0;
      tops.forEach((t, i) => { if (t <= y) current = i; });
      const forward = e.key === 'j' || e.key === ']';
      const target = stops[Math.max(0, Math.min(stops.length - 1, current + (forward ? 1 : -1)))];
      if (target) { e.preventDefault(); scrollToTarget(target); focusTarget(target); }
    }
  });
  $$('[data-palette-open]').forEach((b) => b.addEventListener('click', show));
  return { open: show, close };
}
