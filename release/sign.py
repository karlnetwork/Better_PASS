#!/usr/bin/env python3
"""Signe Better PASS via l'API addons.mozilla.org (v5), sans dépendance externe.

Usage :
  export AMO_JWT_ISSUER="user:12345:67"      # « Émetteur JWT » de https://addons.mozilla.org/developers/addon/api/key/
  export AMO_JWT_SECRET="…"                   # « Secret JWT » (ne jamais le committer)
  python3 release/sign.py unlisted            # signé pour toi : .xpi installable à vie dans Firefox
  python3 release/sign.py listed              # publié sur la vitrine AMO (passe en revue Mozilla)
"""
import base64, hashlib, hmac, json, os, sys, time, uuid, urllib.request, urllib.error

API = "https://addons.mozilla.org/api/v5"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def jwt():
    iss, secret = os.environ.get("AMO_JWT_ISSUER"), os.environ.get("AMO_JWT_SECRET")
    if not iss or not secret:
        sys.exit("Définis AMO_JWT_ISSUER et AMO_JWT_SECRET (clés API addons.mozilla.org).")
    b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=")
    now = int(time.time())
    head = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    body = b64(json.dumps({"iss": iss, "jti": str(uuid.uuid4()), "iat": now, "exp": now + 240}).encode())
    sig = b64(hmac.new(secret.encode(), head + b"." + body, hashlib.sha256).digest())
    return "JWT " + (head + b"." + body + b"." + sig).decode()


def call(method, url, data=None, files=None):
    headers = {"Authorization": jwt()}
    body = None
    if files:
        boundary = uuid.uuid4().hex
        parts = []
        for k, v in (data or {}).items():
            parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
        for k, path in files.items():
            parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"; filename="{os.path.basename(path)}"\r\nContent-Type: application/zip\r\n\r\n'.encode() + open(path, "rb").read() + b"\r\n")
        body = b"".join(parts) + f"--{boundary}--\r\n".encode()
        headers["Content-Type"] = f"multipart/form-data; boundary={boundary}"
    elif data is not None:
        body = json.dumps(data).encode()
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url if url.startswith("http") else API + url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            raw = r.read()
            return r.status, (json.loads(raw) if raw[:1] in (b"{", b"[") else raw)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode(errors="replace")


def main():
    channel = sys.argv[1] if len(sys.argv) > 1 else "unlisted"
    manifest = json.load(open(os.path.join(ROOT, "manifest.json")))
    guid, version = manifest["browser_specific_settings"]["gecko"]["id"], manifest["version"]
    pkg = os.path.join(ROOT, "dist", f"better-pass-{version}.zip")
    if not os.path.exists(pkg):
        os.system(os.path.join(ROOT, "release", "build.sh"))

    print(f"1/4 Envoi de {os.path.basename(pkg)} ({channel})…")
    st, up = call("POST", "/addons/upload/", {"channel": channel}, {"upload": pkg})
    if st >= 300: sys.exit(f"Échec de l'envoi ({st}) : {up}")
    while not up.get("processed"):
        time.sleep(3)
        st, up = call("GET", f"/addons/upload/{up['uuid']}/")
    if not up.get("valid"):
        msgs = up.get("validation", {}).get("messages", [])
        for m in msgs:
            if m.get("type") == "error": print(" ✗", m.get("message"), m.get("file") or "")
        sys.exit("La validation Mozilla a échoué (voir ci-dessus).")
    print("2/4 Validation Mozilla OK.")

    st, addon = call("GET", f"/addons/addon/{guid}/")
    version_payload = {"upload": up["uuid"], "license": "MIT"}
    if st == 404:
        payload = {"version": version_payload}
        if channel == "listed":
            payload.update(json.load(open(os.path.join(ROOT, "release", "amo.json"))))
        st, res = call("POST", "/addons/addon/", payload)
        ver = res.get("version", {}) if isinstance(res, dict) else res
    else:
        st, ver = call("POST", f"/addons/addon/{guid}/versions/", version_payload)
    if st >= 300:
        sys.exit(f"Échec de création de la version ({st}) : {ver}")
    print(f"3/4 Version {version} créée, signature en cours…")

    if channel == "listed":
        print("4/4 Envoyée en revue sur addons.mozilla.org. Tu recevras un e-mail de Mozilla à la publication.")
        return
    vid = ver["id"]
    for _ in range(100):
        st, v = call("GET", f"/addons/addon/{guid}/versions/{vid}/")
        f = (v or {}).get("file") or {}
        if f.get("status") == "public" and f.get("url"):
            st, data = call("GET", f["url"])
            out = os.path.join(ROOT, "dist", f"better-pass-{version}-signe.xpi")
            open(out, "wb").write(data if isinstance(data, bytes) else json.dumps(data).encode())
            print(f"4/4 Signé : {out}\n    Glisse ce fichier dans Firefox pour l'installer définitivement.")
            return
        time.sleep(6)
    sys.exit("La signature prend plus de temps que prévu : relance la commande plus tard.")


if __name__ == "__main__":
    main()
