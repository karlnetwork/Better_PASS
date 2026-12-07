#!/bin/zsh
# Construit la version publiée de Better PASS :
#   dist/better-pass-<version>/      dossier prêt à charger dans Firefox (pour vérifier)
#   dist/better-pass-<version>.zip   paquet à envoyer sur addons.mozilla.org
# Retire les commentaires et les crochets réservés aux tests locaux ; le code reste lisible (non minifié).
set -e
cd "${0:A:h}/.."
V=$(python3 -c "import json;print(json.load(open('manifest.json'))['version'])")
STAGE="$PWD/dist/better-pass-$V"
rm -rf "$STAGE" && mkdir -p "$STAGE"
cp manifest.json *.js *.css *.html campus.json "$STAGE"/
cp -R icons fonts "$STAGE"/
python3 - "$STAGE" <<'PY'
import sys, pathlib
for f in pathlib.Path(sys.argv[1]).glob("*.js"):
    s = f.read_text()
    s = s.replace(" && !window.__nvTestAgenda", "")
    s = "\n".join(l for l in s.split("\n") if "__bpFakeFetch" not in l)
    f.write_text(s)
PY
node release/strip.mjs "$STAGE"/*.js "$STAGE"/*.css "$STAGE"/*.html
python3 -c "import re,sys,pathlib; [p.write_text(re.sub(r'<!--[\\s\\S]*?-->\\n?', '', p.read_text())) for p in pathlib.Path(sys.argv[1]).rglob('*.svg')]" "$STAGE"
for f in "$STAGE"/*.js; do node --check "$f"; done
python3 -c "import json,sys; json.load(open(sys.argv[1]))" "$STAGE/manifest.json"
OUT="$PWD/dist/better-pass-$V.zip"
rm -f "$OUT"
(cd "$STAGE" && zip -qr -X "$OUT" . -x '*.DS_Store')
echo "$OUT"
