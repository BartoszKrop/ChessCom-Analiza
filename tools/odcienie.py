"""Odcienie motywu „Drewno”: python3 tools/odcienie.py (wymaga Pillow i numpy).

Z kolorów i tekstur domyślnego drewna (docs/css/wood.css, docs/css/wood/) robi docs/css/odcienie.css
i przebarwione tekstury. Nowy odcień: dopisz go w ODCIENIE i w LOOKS (docs/js/shell.js).
h, s, l: przesunięcie barwy i mnożniki nasycenia i jasności; blat, orzech: średni kolor tekstur; jasne, ciemne: pola planszy.
"""
import colorsys
import re
from pathlib import Path

import numpy as np
from PIL import Image

CSS = Path(__file__).resolve().parent.parent / "docs/css"
ODCIENIE = {
    "dab": dict(h=0, s=.62, l=1.03, blat="#dcc6a0", orzech="#43342a", jasne="#e9d8b8", ciemne="#96744f"),
    "brzoza": dict(h=2, s=.62, l=1.06, blat="#eadbbd", orzech="#5a3b26", jasne="#f0e3c8", ciemne="#b98a5e"),
    "wisnia": dict(h=-11, s=.95, l=.99, blat="#dba981", orzech="#4a1a14", jasne="#ecc7a2", ciemne="#92482f"),
    "sukno": dict(h=2, s=.85, l=1.02, blat="#e0c08e", orzech="#1f3b2d", jasne="#ead3a4", ciemne="#5f7f56"),
}
# Zmienne, które zostają bez zmian: tekst, wyniki i oznaczenia błędów mają znaczyć to samo w każdym odcieniu.
STALE = {"--text", "--muted", "--win", "--draw", "--loss", "--mistake", "--inacc", "--p1", "--p2", "--lcd", "--na-lcd",
         "--na-mosiadzu", "--na-ciemnym", "--klawisz", "--klawisz-kant", "--na-klawiszu", "--sq-light", "--sq-dark", "--ciemny"}


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def przesun(h, o):
    hue, l, s = colorsys.rgb_to_hls(*(c / 255 for c in rgb(h)))
    out = colorsys.hls_to_rgb((hue + o["h"] / 360) % 1, min(1, l * o["l"]), s * o["s"])
    return "#" + "".join(f"{round(c * 255):02x}" for c in out)


def zabarw(a, kolor):
    """Słoje zostają, zmienia się średni kolor."""
    g = a.mean(axis=2, keepdims=True)
    return np.clip(np.array(rgb(kolor)) + g - g.mean(), 0, 255)


def tekstura(nazwa):
    return np.asarray(Image.open(CSS / f"wood/{nazwa}.webp").convert("RGB")).astype(float)


def zapisz(a, nazwa):
    Image.fromarray(a.astype("uint8")).save(CSS / f"wood/{nazwa}.webp", quality=86, method=6)


blok = (CSS / "wood.css").read_text().split('[data-theme="wood"] {', 1)[1].split("\n}", 1)[0]
kolory = [(n, k) for n, k in re.findall(r"(--[\w-]+): (#[0-9a-f]{6});", blok) if n not in STALE]
out = ["/* Odcienie motywu „Drewno”. Wygenerowane przez tools/odcienie.py: nie edytuj ręcznie. */"]
for nazwa, o in ODCIENIE.items():
    zapisz(zabarw(tekstura("klon"), o["blat"]), f"{nazwa}-blat")
    zapisz(zabarw(tekstura("orzech"), o["orzech"]), f"{nazwa}-rama")
    p = tekstura("plansza").copy()
    h, w = p.shape[:2]
    for r in range(8):
        for c in range(8):
            pole = np.s_[r * h // 8:(r + 1) * h // 8, c * w // 8:(c + 1) * w // 8]
            p[pole] = zabarw(p[pole], o["jasne"] if (r + c) % 2 == 0 else o["ciemne"])
    zapisz(p, f"{nazwa}-plansza")
    zm = "; ".join(f"{n}: {przesun(k, o)}" for n, k in kolory)
    ja = f'[data-theme="wood"][data-wood="{nazwa}"]'
    out.append(f"""
{ja} {{
  {zm};
  --sq-light: {o["jasne"]}; --sq-dark: {o["ciemne"]}; --ciemny: {przesun(o["orzech"], dict(h=0, s=1, l=.85))};
  --blat: url("wood/{nazwa}-blat.webp") 50% 0 / 500px 700px; --orzech: url("wood/{nazwa}-rama.webp") 50% 0 / 400px 450px;
}}
{ja} .bd:not(.hypo) {{ --plansza: url("wood/{nazwa}-plansza.webp"); }}
{ja} :is(.gc-res, .game-card:is(.win, .loss) .gc-res) {{ background-image: url("wood/{nazwa}-plansza.webp"); }}""")
(CSS / "odcienie.css").write_text("\n".join(out) + "\n")
print("Gotowe:", ", ".join(ODCIENIE))
