#!/usr/bin/env bash
# Baixa os e-books de domínio público listados em gutenberg.tsv para site/livros/
# e gera site/livros/index.json com os que deram certo. Usado pelo workflow de publicação.
set -euo pipefail
dest="site/livros"; mkdir -p "$dest"
max=$((25*1024*1024))
echo "{" > "$dest/index.tmp"; first=1
while IFS=$'\t' read -r key id lang; do
  [[ -z "${key}" || "${key}" == \#* ]] && continue
  [[ "$key" =~ ^a[0-9]{2}$ && "$id" =~ ^[0-9]+$ && "$lang" =~ ^[a-z]{2}$ ]] || { echo "::error::Linha inválida: $key $id $lang"; exit 1; }
  f="$dest/$key.epub"
  if [[ ! -s "$f" ]]; then
    ok=0
    # Alguns livros muito procurados às vezes respondem 503 num endereço: tenta os outros formatos oficiais.
    for url in "https://www.gutenberg.org/cache/epub/$id/pg$id-images-3.epub" \
               "https://www.gutenberg.org/ebooks/$id.epub3.images" \
               "https://www.gutenberg.org/cache/epub/$id/pg$id-images.epub" \
               "https://www.gutenberg.org/ebooks/$id.epub.noimages"; do
      if curl -fsSL --retry 2 --retry-delay 3 --max-time 120 -A "diario-de-leitura (GitHub Actions)" -o "$f.part" "$url"; then ok=1; break; fi
      sleep 2
    done
    if (( ! ok )); then echo "::warning::Não consegui baixar $key (Gutenberg $id)"; rm -f "$f.part"; continue; fi
    mv "$f.part" "$f"; sleep 1
  fi
  size=$(stat -c %s "$f")
  if (( size > max )) || [[ "$(unzip -p "$f" mimetype 2>/dev/null)" != "application/epub+zip" ]]; then
    echo "::warning::$key não parece um EPUB válido ou passa de 25 MB; ficou de fora"; rm -f "$f"; continue
  fi
  (( first )) || echo "," >> "$dest/index.tmp"; first=0
  printf '"%s":{"lang":"%s","pg":%s}' "$key" "$lang" "$id" >> "$dest/index.tmp"
done < ebooks/gutenberg.tsv
echo "}" >> "$dest/index.tmp"
tr -d '\n' < "$dest/index.tmp" > "$dest/index.json"; rm "$dest/index.tmp"
python3 -c "import json,sys;d=json.load(open('$dest/index.json'));print(len(d),'e-books prontos')"
