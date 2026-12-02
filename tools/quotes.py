#!/usr/bin/env python3
"""Verify every quotation on the site against the per-page text of the source PDFs.

    python3 tools/quotes.py [--txt .tmp/research/txt] [--json out.json] [--all]
                            [--repos ../Claude-CCycleI-2,../Creation-CCycleI-24-PRIME,../Claude-CCycleI-2-Result1]

The per-page text files (one per PDF, each line prefixed with "[page]") are produced from the
source repositories with pdftotext. A quotation is every <blockquote> (minus its <cite>), every
<q>, and every “curly-quoted” run in running text that is followed by a citation such as
"C24 · p. 6". Matching ignores case, whitespace, punctuation and line-break hyphenation;
abridged quotes ("…", "[…]") and quotes interrupted by <tex> are matched fragment by fragment,
in order. Reported: quotes that are not found verbatim, and quotes found on a different page
or in a different document than the citation says. Quotations of the READMEs and of
Claude-CCycleI-2-Result1's REPORT.md are checked against the repositories themselves: pass
their clones with --repos, or keep them next to this repository under their GitHub names.
A quotation whose cited source is not available here (a repository not found, no per-page text
for a PDF) is reported as UNCHECKED, not as a failure. Exit code 1 when any quotation is flagged.
"""
import json
import re
import sys
import unicodedata
from difflib import SequenceMatcher
from pathlib import Path

from bs4 import BeautifulSoup, NavigableString, Tag

SITE = Path(__file__).resolve().parent.parent
args = sys.argv[1:]
TXT = Path(args[args.index('--txt') + 1]) if '--txt' in args else SITE / '.tmp/research/txt'
OUT = Path(args[args.index('--json') + 1]) if '--json' in args else None
SHOW_ALL = '--all' in args

# citation abbreviations used on the site -> PDF base names (file name without copy suffixes such as " (2)")
DOCS = {
    'FINAL_PROPOSAL': ['FINAL_PROPOSAL__PRIME_FILE', 'FINAL_PROPOSAL__C2_newer'], 'FP': ['FINAL_PROPOSAL__PRIME_FILE', 'FINAL_PROPOSAL__C2_newer'],
    'C2P': ['CREATION_CONSTRUCTION_CYCLE_2_PRIME'], 'CC2P': ['CREATION_CONSTRUCTION_CYCLE_2_PRIME'], 'CC2_PRIME': ['CREATION_CONSTRUCTION_CYCLE_2_PRIME'],
    'CREATION_CONSTRUCTION_CYCLE_2_PRIME': ['CREATION_CONSTRUCTION_CYCLE_2_PRIME'],
    'C2': ['CREATION__CONSTRUCTION_CYCLE_2'], 'CC2': ['CREATION__CONSTRUCTION_CYCLE_2'],
    'CREATION_CONSTRUCTION_CYCLE_2': ['CREATION__CONSTRUCTION_CYCLE_2'], 'CREATION__CONSTRUCTION_CYCLE_2': ['CREATION__CONSTRUCTION_CYCLE_2'],
    'WP': ['WORMPROPAGATION_PRIME'], 'WORMPROPAGATION_PRIME': ['WORMPROPAGATION_PRIME'],
    'CROSSDL_DERIVATIVES_II': ['CROSSDL_DERIVATIVES_II'], 'CD2': ['CROSSDL_DERIVATIVES_II'], 'CDII': ['CROSSDL_DERIVATIVES_II'],
    'CROSSDL_DERIVATIVES': ['CROSSDL_DERIVATIVES'], 'CD': ['CROSSDL_DERIVATIVES'],
    'C24': ['Creation-Construction-Cycle-24-PRIME'], 'Creation-Construction-Cycle-24-PRIME': ['Creation-Construction-Cycle-24-PRIME'],
    'C23': ['Creation-Construction-Cycle-23-PRIME'], 'Creation-Construction-Cycle-23-PRIME': ['Creation-Construction-Cycle-23-PRIME'],
    'C22': ['Creation-Construction-Cycle-22-PRIME'], 'Creation-Construction-Cycle-22-PRIME': ['Creation-Construction-Cycle-22-PRIME'],
    'CPRIME': ['Creation-Construction-Cycle-PRIME'], 'C1': ['Creation-Construction-Cycle-PRIME'],
    'Creation-Construction-Cycle-PRIME': ['Creation-Construction-Cycle-PRIME'],
    'CN': ['Creation_Notes_-_Expanded_Proposal_Style'], 'NOTES': ['Creation_Notes_-_Expanded_Proposal_Style'],
    'Creation Notes': ['Creation_Notes_-_Expanded_Proposal_Style'],
}


def base_name(stem):
    return re.sub(r'(__\d+_)+$', '', stem).rstrip('_')  # 'NAME (36) (2).pdf' -> NAME


def squash(s):
    s = unicodedata.normalize('NFKC', s or '').lower()
    s = s.replace('­', '')
    return re.sub(r'[^0-9a-z]+', '', s)


# ---------------------------------------------------------------- corpus
corpus = {}  # stem -> list of (page, squashed text)
if not any(TXT.glob('*.txt')):
    print(f'note: no per-page PDF text in {TXT} (use --txt, or tools/pdftext.sh); quotations of the PDFs are reported as unchecked', file=sys.stderr)
for f in sorted(TXT.glob('*.txt')):
    pages = {}
    for line in f.read_text(errors='ignore').splitlines():
        m = re.match(r'\[(\d+)\]\s?(.*)', line)
        if not m:
            continue
        pages.setdefault(int(m.group(1)), []).append(m.group(2))
    corpus[f.stem] = [(p, squash(' '.join(lines))) for p, lines in sorted(pages.items())]


def find_repos():
    """The three source repositories: --repos a,b,c, else clones next to this repository."""
    if '--repos' in args:
        return [Path(x).expanduser().resolve() for x in args[args.index('--repos') + 1].split(',') if x]
    found = []
    for name in ('Claude-CCycleI-2', 'Creation-CCycleI-24-PRIME', 'Claude-CCycleI-2-Result1'):
        for cand in (SITE.parent / name, SITE.parent / name.lower(), SITE.parent / 'ali-al-habsyi' / name.lower()):
            if cand.is_dir():
                found.append(cand)
                break
        else:
            print(f'note: repository {name} not found next to the site (use --repos); quotations of it are reported as unchecked', file=sys.stderr)
    return found


REPOS = find_repos()
# some sources are missing: a quotation that names none of the available ones cannot be judged here
INCOMPLETE = len(REPOS) < 3 or not corpus
R1 = next((r for r in REPOS if r.name.lower() == 'claude-ccyclei-2-result1'), Path('/nonexistent'))
if (R1 / 'REPORT.md').exists():  # Claude-CCycleI-2-Result1's report, cited as "R1 · E07"
    corpus['R1:REPORT'] = [(0, squash((R1 / 'REPORT.md').read_text(errors='ignore')))]
for r in REPOS:
    readme = r / 'README.md'
    if readme.exists():
        corpus['README:' + r.name] = [(0, squash(readme.read_text(errors='ignore')))]


def locate(fragment):
    """All (doc, page) where the squashed fragment occurs (also across a page break)."""
    hits = []
    for doc, pages in corpus.items():
        for i, (p, t) in enumerate(pages):
            if fragment in t:
                hits.append((doc, p))
            elif i + 1 < len(pages):
                joined = t[-len(fragment):] + pages[i + 1][1][:len(fragment)]
                if fragment in joined:
                    hits.append((doc, p))
    return hits


def locate_words(fragment, gap=3):
    """Fallback for PDF layout noise (e.g. a fraction's numerator printed inside a sentence):
    every word must follow the previous one within `gap` stray characters on the same page.
    A substituted, added or misspelled word still fails."""
    ws = [w for w in (squash(x) for x in re.split(r'\s+', fragment)) if w]
    if len(ws) < 3:
        return []
    hits = []
    for doc, pages in corpus.items():
        for p, t in pages:
            start = t.find(ws[0])
            while start >= 0:
                pos, ok = start + len(ws[0]), True
                for w in ws[1:]:
                    j = t.find(w, pos, pos + gap + len(w))
                    if j < 0:
                        ok = False
                        break
                    pos = j + len(w)
                if ok:
                    hits.append((doc, p))
                    break
                start = t.find(ws[0], start + 1)
    return hits


def best_ratio(fragment, docs):
    best = (0.0, None, None)
    for doc in docs or corpus:
        for p, t in corpus.get(doc, []):
            if not t:
                continue
            sm = SequenceMatcher(None, fragment, t, autojunk=False)
            m = sm.find_longest_match(0, len(fragment), 0, len(t))
            r = m.size / max(1, len(fragment))
            if r > best[0]:
                best = (r, doc, p)
    return best


# ---------------------------------------------------------------- citations
CITE_RE = re.compile(r'([A-Z][A-Za-z0-9_\-]*(?: [A-Z][A-Za-z0-9_\-]*)?)(?:\s*\([^)]{1,30}\))?\s*(?:·\s*(?:(?:(?!pp?\.\s*\d)[^·\n]){1,60}?\s*·\s*)?)?pp?\.\s*(\d+)(?:\s*[–,-]\s*(\d+))?')


def _docs_for(key):
    for k in sorted(DOCS, key=len, reverse=True):
        if key == k or key.endswith(k) or key.replace(' ', '_').upper().startswith(k.upper()):
            return [stem for stem in corpus if base_name(stem) in DOCS[k]]
    return None


def parse_cite(text):
    """All (docs, pages) entries named in a citation text, e.g. 'WP · p. 6 · C2 · p. 16'."""
    text = (text or '').strip()
    entries = []
    if 'README' in text:
        entries.append({'key': 'README', 'docs': [k for k in corpus if k.startswith('README:')], 'pages': (0, 0)})
    if re.search(r'\bR1\b', text):
        entries.append({'key': 'R1', 'docs': [k for k in corpus if k == 'R1:REPORT' or k.lower().endswith('claude-ccyclei-2-result1')], 'pages': (0, 0)})
    for m in CITE_RE.finditer(text):
        key = m.group(1).strip()
        lo = int(m.group(2))
        hi = int(m.group(3)) if m.group(3) else lo
        entries.append({'key': key, 'docs': _docs_for(key), 'pages': (min(lo, hi), max(lo, hi))})
    if not entries:
        return None
    return {'entries': entries, 'key': entries[0]['key'], 'docs': entries[0]['docs'], 'text': text}


# ---------------------------------------------------------------- quotes
def fragments(node):
    """Text fragments of a quote node, split at <tex>, ellipses and [..] insertions."""
    parts, cur = [], []
    for c in node.descendants:
        if isinstance(c, Tag) and c.name == 'tex':
            parts.append(''.join(cur)); cur = []
        elif isinstance(c, NavigableString):
            if any(isinstance(a, Tag) and a.name in ('tex', 'cite', 'script', 'style') for a in c.parents):
                continue
            cur.append(str(c))
    parts.append(''.join(cur))
    out = []
    for p in parts:
        for q in re.split(r'…|\.\.\.|\[[^\]]*\]|∂[^\s/]+/∂[^\s.,;)]+', p):
            q = q.strip().strip('“”"‘’\'').strip()
            if len(squash(q)) >= 12:
                out.append(q)
    return out


def check(chapter, kind, frags, cite):
    res = {'chapter': chapter, 'kind': kind, 'quote': ' … '.join(frags)[:300], 'cite': cite['text'] if cite else None, 'status': 'ok', 'detail': ''}
    found_pages = None
    for fr in frags:
        hits = locate(squash(fr)) or locate_words(fr)
        if not hits:
            # every source the citation names is missing here (a repository not found, a PDF without text)
            if cite and cite['entries'] and all(e['docs'] == [] for e in cite['entries']):
                res['status'] = 'UNCHECKED'
                res['detail'] = f'source not available here: {", ".join(e["key"] for e in cite["entries"])}'
                return res
            if INCOMPLETE and not (cite and any(e['docs'] for e in cite['entries'])):
                res['status'] = 'UNCHECKED'
                res['detail'] = 'not found in the sources available here, and some sources are missing'
                return res
            r, doc, p = best_ratio(squash(fr), cite['docs'] if cite and cite['docs'] else None)
            res['status'] = 'NOT FOUND'
            res['detail'] = f'fragment not verbatim: “{fr[:120]}” (best partial match {r:.0%} in {doc} p. {p})'
            return res
        found_pages = hits if found_pages is None else found_pages + hits
    if cite and any(e['docs'] for e in cite['entries']):
        ok_doc, ok_page = False, False
        for e in cite['entries']:
            if not e['docs']:
                continue
            in_doc = [h for h in found_pages if h[0] in e['docs']]
            if in_doc:
                ok_doc = True
                lo, hi = e['pages']
                if any(lo <= p <= hi for _, p in in_doc):
                    ok_page = True
        if not ok_doc:
            res['status'] = 'OTHER DOC'
            res['detail'] = f'found in {sorted(set(found_pages))[:4]}, cited {cite["text"][:80]}'
        elif not ok_page:
            res['status'] = 'PAGE'
            res['detail'] = f'cited {cite["text"][:80]}, found on {sorted(set(found_pages))[:6]}'
    elif cite is None:
        res['status'] = 'NO CITE' if kind == 'blockquote' else 'ok'
        res['detail'] = f'found in {sorted(set(found_pages))[:3]}'
    return res


results = []
for f in sorted((SITE / 'src/partials').rglob('*.html')):
    chapter = f.stem
    soup = BeautifulSoup(f.read_text(), 'html.parser')
    for bq in soup.find_all('blockquote'):
        cite_el = bq.find('cite')
        cite = parse_cite(cite_el.get_text(' ')) if cite_el else None
        if not cite:  # citation may sit in a label just before or right after the blockquote
            near = list(bq.find_previous_siblings())[:1] + list(bq.find_next_siblings())[:2]
            for sib in near:
                t = sib.get_text(' ') if isinstance(sib, Tag) else str(sib)
                if CITE_RE.search(t) and len(t) < 240:
                    cite = parse_cite(t)
                    break
        if not cite:  # or in the label right above the enclosing quote block
            box = bq.find_parent(['article', 'figure', 'aside', 'div'])
            lab = box.find(string=CITE_RE) if box else None
            if lab is not None and len(str(lab)) < 240:
                cite = parse_cite(str(lab))
        frs = fragments(bq)
        if frs:
            results.append(check(chapter, 'blockquote', frs, cite))
    for q in soup.find_all('q'):
        frs = fragments(q)
        if not frs:
            continue
        # the first citation after the quote inside the same block
        blk = q.find_parent(['p', 'li', 'figcaption', 'dd', 'td', 'div']) or q.parent
        btxt = blk.get_text('')
        qtxt = q.get_text('')
        pos = btxt.find(qtxt)
        cm = CITE_RE.search(btxt[pos + len(qtxt):pos + len(qtxt) + 200]) if pos >= 0 else None
        results.append(check(chapter, 'q', frs, parse_cite(cm.group(0)) if cm else None))
    # curly quotes in running text followed by a citation within the same block
    for blk in soup.find_all(['p', 'li', 'figcaption', 'dd', 'td']):
        if blk.find_parent('blockquote'):
            continue
        text = blk.get_text('')
        for m in re.finditer(r'“([^”]{18,600})”', text):
            tail = text[m.end():m.end() + 160]
            cm = CITE_RE.search(tail)
            if not cm or cm.start() > 120:
                continue
            frs = [x.strip() for x in re.split(r'…|\.\.\.|\[[^\]]*\]|∂[^\s/]+/∂[^\s.,;)]+', m.group(1)) if len(squash(x)) >= 12]
            if frs:
                results.append(check(chapter, 'inline', frs, parse_cite(tail[cm.start():cm.start() + 140])))

bad = [r for r in results if r['status'] not in ('ok', 'UNCHECKED')]
unchecked = [r for r in results if r['status'] == 'UNCHECKED']
by_ch = {}
for r in results:
    by_ch.setdefault(r['chapter'], [0, 0])
    by_ch[r['chapter']][0] += 1
    by_ch[r['chapter']][1] += r in bad
print(f'{len(results) - len(unchecked)} quotations checked, {len(bad)} flagged'
      + (f', {len(unchecked)} unchecked (their sources are not available here)' if unchecked else ''))
print('  ' + '  '.join(f'{c}:{n}/{b}' for c, (n, b) in sorted(by_ch.items())))
for r in (results if SHOW_ALL else bad + unchecked):
    print(f"[{r['status']}] {r['chapter']} ({r['kind']}) {r['cite'] or '-'}\n    {r['quote'][:160]}\n    {r['detail']}")
if OUT:
    OUT.write_text(json.dumps(results, ensure_ascii=False, indent=1))
sys.exit(1 if bad else 0)
