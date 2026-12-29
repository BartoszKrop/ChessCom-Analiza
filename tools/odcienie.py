"""Odcienie motywu „Drewno”: python3 tools/odcienie.py (wymaga Pillow i numpy).

Z kolorów i tekstur miodu (MIOD, docs/css/wood/miod-*.webp) robi docs/css/odcienie.css, przebarwione tekstury
odcieni i tekstury domyślnego karmelu (karmel-*; jego kolory są w wood.css).
Nowy odcień: dopisz go w ODCIENIE i w SHADES (docs/js/shell.js).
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
    "wisnia": dict(h=-6, s=.8, l=.99, blat="#dcae84", orzech="#4a1a14", jasne="#ecc7a2", ciemne="#92482f"),
    "sukno": dict(h=2, s=.85, l=1.02, blat="#e0c08e", orzech="#1f3b2d", jasne="#ead3a4", ciemne="#5f7f56"),
}
KARMEL = dict(blat="#cd9c66", orzech="#7d4b2a", jasne="#e6bf8a", ciemne="#96582f")
MIOD = {
    "--bg": "#e3bd84",
    "--card": "#f7e6c8",
    "--grid": "#d9b586",
    "--border": "#d9b586",
    "--klawisz": "#f6d5a1",
    "--zloto": "#e09b49",
    "--kant": "#9c5d30",
    "--wcisniety": "#c48e56",
    "--pole": "#f0d5a6",
    "--rowek": "#d2a770",
    "--obrys": "#7a5029",
    "--kant-zloto": "#8c4c1b",
    "--jasny": "#fdf2dc",
    "--jasny2": "#fbeed6",
    "--najechany": "#efd5a8",
    "--pasek": "#ecd0a3",
    "--wyrozniony": "#fdf1d8",
    "--tor": "#dcb98a",
}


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


def tekstury(o, blat, rama, plansza):
    zapisz(zabarw(tekstura("miod-blat"), o["blat"]), blat)
    zapisz(zabarw(tekstura("miod-rama"), o["orzech"]), rama)
    p = tekstura("miod-plansza").copy()
    h, w = p.shape[:2]
    for r in range(8):
        for c in range(8):
            pole = np.s_[r * h // 8:(r + 1) * h // 8, c * w // 8:(c + 1) * w // 8]
            p[pole] = zabarw(p[pole], o["jasne"] if (r + c) % 2 == 0 else o["ciemne"])
    zapisz(p, plansza)


tekstury(KARMEL, "karmel-blat", "karmel-rama", "karmel-plansza")
out = ["/* Odcienie motywu „Drewno”. Wygenerowane przez tools/odcienie.py: nie edytuj ręcznie. */"]
for nazwa, o in {"miod": None, **ODCIENIE}.items():
    if o:
        tekstury(o, f"{nazwa}-blat", f"{nazwa}-rama", f"{nazwa}-plansza")
    else:
        o = dict(h=0, s=1, l=1, orzech="#442312", jasne="#e6c28c", ciemne="#a3633a")
    zm = "; ".join(f"{n}: {przesun(k, o)}" for n, k in MIOD.items())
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
