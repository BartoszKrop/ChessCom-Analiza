"""Ręczne wgranie plików strony na Cloudflare, gdy repozytorium nie jest z nim połączone (robi to Claude przez konektor).

1. `python3 serwer/wgraj.py lista` wypisuje pliki i rozmiary. Przez konektor: POST workers/scripts/chessstats/assets-upload-session
   z manifestem { "/plik": { hash, size } }, gdzie hash = pierwsze 32 znaki SHA-256 z "COMMIT:/plik" (COMMIT: skrót 7 znaków).
2. `python3 serwer/wgraj.py KONTO COMMIT TOKEN` wysyła pliki z tokenem z kroku 1 i wypisuje token końcowy.
3. Przez konektor: PUT workers/scripts/chessstats z worker.js, ustawieniami z wrangler.jsonc, treścią docs/_headers i tokenem końcowym.
"""
import base64, hashlib, mimetypes, os, subprocess, sys, tempfile, time

TYPES = {".js": "text/javascript", ".wasm": "application/wasm", ".webp": "image/webp", ".woff": "font/woff", ".webmanifest": "application/manifest+json"}
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../docs"))
files = sorted(os.path.relpath(os.path.join(d, f)) for d, _, names in os.walk(".") for f in names if f != "_headers")
if sys.argv[1:] == ["lista"]:
    print("\n".join(f"/{f}:{os.path.getsize(f)}" for f in files))
    sys.exit()
account, commit, token = sys.argv[1:]
for group in (files[i::4] for i in range(4)):
    with tempfile.TemporaryDirectory() as tmp:
        config = [f'header = "Authorization: Bearer {token}"']
        for i, f in enumerate(group):
            with open(f"{tmp}/{i}", "wb") as out, open(f, "rb") as src:
                out.write(base64.b64encode(src.read()))
            kind = TYPES.get(os.path.splitext(f)[1]) or mimetypes.guess_type(f)[0] or "application/null"
            config.append(f'form = "{hashlib.sha256(f"{commit}:/{f}".encode()).hexdigest()[:32]}=@{tmp}/{i};type={kind}"')
        with open(f"{tmp}/c", "w") as out:
            out.write("\n".join(config))
        print(subprocess.run(["curl", "-sS", "-K", f"{tmp}/c", f"https://api.cloudflare.com/client/v4/accounts/{account}/workers/assets/upload?base64=true"], capture_output=True, text=True).stdout)
    time.sleep(8)  # Cloudflare ogranicza tempo wysyłania
