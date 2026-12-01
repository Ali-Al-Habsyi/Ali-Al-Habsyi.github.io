#!/usr/bin/env bash
# Extract the per-page text of every source PDF for tools/quotes.py:
#   tools/pdftext.sh <repo-dir>...   (writes .tmp/research/txt/<name>.txt, each line prefixed with [page])
set -euo pipefail
out="$(dirname "$0")/../.tmp/research/txt"
mkdir -p "$out"
for repo in "$@"; do
  find "$repo" -maxdepth 2 -name '*.pdf' -print0 | while IFS= read -r -d '' pdf; do
    name="$(basename "$pdf" .pdf | sed 's/[^A-Za-z0-9_-]/_/g')"
    pages="$(pdfinfo "$pdf" | awk '/^Pages:/ {print $2}')"
    : > "$out/$name.txt"
    for ((p = 1; p <= pages; p++)); do
      pdftotext -layout -f "$p" -l "$p" "$pdf" - | sed "s/^/[$p] /" >> "$out/$name.txt"
    done
    echo "$name: $pages pages"
  done
done
