#!/bin/zsh
# Construit la version Chrome à partir du paquet Firefox (release/build.sh) :
#   dist/better-pass-<version>-chrome/      dossier à charger dans chrome://extensions (mode développeur)
#   dist/better-pass-<version>-chrome.zip   paquet pour le Chrome Web Store
set -e
cd "${0:A:h}/.."
V=$(python3 -c "import json;print(json.load(open('manifest.json'))['version'])")
SRC="$PWD/dist/better-pass-$V"
[ -d "$SRC" ] || ./release/build.sh >/dev/null
STAGE="$PWD/dist/better-pass-$V-chrome"
rm -rf "$STAGE" && cp -R "$SRC" "$STAGE"
cp release/chrome/*.js release/chrome/*.html "$STAGE"/
python3 - "$STAGE" <<'PY'
import json, sys, pathlib
st = pathlib.Path(sys.argv[1])
m = json.loads((st / "manifest.json").read_text())
m.pop("browser_specific_settings", None)
m["background"] = {"service_worker": "sw.js"}
m["permissions"] = m["permissions"] + ["offscreen"]
m["icons"] = {"128": "icons/icon-128.png"}
m["action"]["default_icon"] = {"128": "icons/icon-128.png"}
m["minimum_chrome_version"] = "116"
m["description"] = "PASS (IMT Atlantique) en mieux : agenda instantané, cours en cours, alertes, plan du campus, amis, résultats et récap e-mail."
assert len(m["description"]) <= 132, len(m["description"])
for cs in m["content_scripts"]:
    cs["js"] = ["compat.js"] + cs["js"]
(st / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n")
bg = (st / "background.js").read_text()
call = 'B.readPage(new DOMParser().parseFromString(html, "text/html"))'
assert bg.count(call) == 2, bg.count(call)
bg = bg.replace(call, "await bpParse(html)") + pathlib.Path("release/chrome/parse-bridge.txt").read_text()
(st / "background.js").write_text(bg)
for p in st.glob("*.html"):
    s = p.read_text()
    if "compat.js" not in s:
        s = s.replace('<script src="uitheme.js"></script>', '<script src="compat.js"></script><script src="uitheme.js"></script>', 1)
    p.write_text(s)
PY
for f in "$STAGE"/*.js; do node --check "$f"; done
OUT="$PWD/dist/better-pass-$V-chrome.zip"
rm -f "$OUT"
(cd "$STAGE" && zip -qr -X "$OUT" . -x '*.DS_Store')
echo "$OUT"
