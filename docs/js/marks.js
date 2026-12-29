// Znaczki, nazwy i kolory ocen ruchów w dwóch zestawach: „classic” i „own” (własny, dla motywu Autorski).
// Klucze ocen (brilliant, great...) są wspólne dla silnika i zapisanych analiz, zestaw zmienia tylko wygląd i nazwy.
const SVG = (d, fill) => `<svg viewBox="0 0 16 16" aria-hidden="true" ${fill ? 'fill="#fff"' : 'fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"'}>${d}</svg>`;

const KING = SVG('<path d="M7.2.6h1.6v1.7h1.7v1.6H8.8v1.7H7.2V3.9H5.5V2.3h1.7z"/><path d="M2 7.2c1.5-1.2 3.7-.8 6 1.1 2.3-1.9 4.5-2.3 6-1.1l-1.4 6.2H3.4z"/><path d="M3 14h10v1.4H3z"/>', true);

const classic = {
  kind: {
    brilliant: { mark: "!!", name: "Genialny ruch", short: "Genialne", color: "#1baca6", list: true },
    great: { mark: "!", name: "Świetny ruch", short: "Świetne", color: "#5c8bb0", list: true },
    best: { mark: "★", name: "Najlepszy ruch", short: "Najlepsze", color: "#81b64c", list: true },
    excellent: { mark: "✓✓", name: "Znakomity ruch", short: "Znakomite", color: "#96bc4b", list: true },
    good: { mark: "✓", name: "Dobry ruch", short: "Dobre", color: "#97af8b", list: true },
    book: { mark: "📖", name: "Ruch książkowy", short: "Książkowe", color: "#a88865", list: true },
    inaccuracy: { mark: "?!", name: "Niedokładność", short: "Niedokładności", color: "#e6b800", list: true, err: true },
    mistake: { mark: "?", name: "Błąd", short: "Błędy", color: "#e58f2a", list: true, err: true },
    miss: { mark: "✕", name: "Przeoczenie", short: "Przeoczenia", color: "#ff7769", list: true, err: true },
    blunder: { mark: "??", name: "Poważny błąd", short: "Poważne błędy", color: "#ca3431", list: true, err: true },
    mate: { mark: "♚", name: "Przeoczony mat", short: "Przeoczone maty", color: "#b0003a", list: true, err: true },
  },
  icon: {
    best: SVG('<path d="M8 1.4l1.9 4.1 4.5.5-3.3 3.1.9 4.4L8 11.2 4 13.5l.9-4.4L1.6 6l4.5-.5z"/>', true),
    excellent: SVG('<path d="M2.5 7h2.6v6.5H2.5zM6.2 7l2-4.1c1-.2 1.9.7 1.6 1.7L9.3 7h3.5c.9 0 1.5.8 1.3 1.6l-1.1 3.9c-.2.7-.8 1-1.4 1H6.2z"/>', true),
    good: SVG('<path d="M3 8.5l3.2 3.2L13 4.8"/>'),
    mate: KING,
    miss: SVG('<path d="M4 4l8 8M12 4l-8 8"/>'),
    book: SVG('<path d="M8 4C6.6 3 4.6 2.7 2.5 3v9.5c2.1-.3 4.1 0 5.5 1 1.4-1 3.4-1.3 5.5-1V3C11.4 2.7 9.4 3 8 4zM8 4v9.5"/>'),
  },
};

// Własny zestaw: słupki od kreski równowagi. Nad kreską zysk, pod kreską strata, a ich liczba mówi, jak duże.
// Pusty słupek to zysk, którego nie wzięto. Kształt znaczka (strzałka w górę albo w dół) jest w css/own.css.
const BARS = {
  1: '<path d="M6.4 6.4h3.2V12H6.4z"/>',
  2: '<path d="M4 7.6h3.2V12H4zM8.8 3.6H12V12H8.8z"/>',
  3: '<path d="M2.2 8.6h3V12h-3zM6.5 5.4h3V12h-3zM10.8 2h3v10h-3z"/>',
};
const gain = (n) => SVG(`${BARS[n]}<path d="M1 12.6h14v1.8H1z"/>`, true);
const lost = (n) => SVG(`<g transform="matrix(1 0 0 -1 0 16)">${BARS[n]}<path d="M1 12.6h14v1.8H1z"/></g>`, true);

const own = {
  kind: {
    brilliant: { mark: "✺", name: "Poświęcenie", short: "Poświęcenia", color: "#8f5600", list: true },
    great: { mark: "⚿", name: "Kluczowy ruch", short: "Kluczowe", color: "#0a6c74", list: true },
    best: { mark: "▲▲▲", name: "Najlepszy ruch", short: "Najlepsze", color: "#1d3bbd", list: true },
    excellent: { mark: "▲▲", name: "Dobry ruch", short: "Dobre", color: "#2b67a8", list: true },
    good: { mark: "▲", name: "Poprawny ruch", short: "Poprawne", color: "#4f6590", list: true },
    book: { mark: "§", name: "Ruch z teorii", short: "Z teorii", color: "#625c80", list: true },
    inaccuracy: { mark: "▼", name: "Słaby ruch", short: "Słabe", color: "#9c3d69", list: true, err: true },
    mistake: { mark: "▼▼", name: "Błąd", short: "Błędy", color: "#bc1a48", list: true, err: true },
    miss: { mark: "△", name: "Zmarnowana szansa", short: "Zmarnowane szanse", color: "#a8450a", list: true, err: true },
    blunder: { mark: "▼▼▼", name: "Poważny błąd", short: "Poważne błędy", color: "#8a0c38", list: true, err: true },
    mate: { mark: "♚", name: "Przegapiony mat", short: "Przegapione maty", color: "#4a0a28", list: true, err: true },
  },
  icon: {
    brilliant: SVG('<path d="M8 1.4v3.4M8 11.2v3.4M1.4 8h3.4M11.2 8h3.4M3.3 3.3l2.4 2.4M10.3 10.3l2.4 2.4M12.7 3.3l-2.4 2.4M5.7 10.3l-2.4 2.4" stroke-width="2"/>'),
    great: SVG('<circle cx="5" cy="8" r="3.1"/><path d="M8.2 8h6.2v3.2M11.6 8v2.4"/>'),
    best: gain(3),
    excellent: gain(2),
    good: gain(1),
    book: SVG('<path d="M4 2.2h8v11.4L8 10.4l-4 3.2z"/>'),
    inaccuracy: lost(1),
    mistake: lost(2),
    miss: SVG('<path d="M5.2 2.8h5.6v7.4H5.2zM2 13.6h12" stroke-width="2" stroke-linecap="butt" stroke-linejoin="miter"/>'),
    blunder: lost(3),
    mate: KING,
  },
};

// Motyw Drewno: nazwy i słupki z własnego zestawu, kolory jak bejce i kamionka. Skrajne oceny też są ze słupków:
// kluczowy ruch ma gwiazdkę, poświęcenie złote słupki i koronę, a puste słupki to zysk (albo mat), którego nie wzięto.
const GOLD = "#ffcf5c";
const LINE = '<path d="M1 12.6h14v1.8H1z"/>';
const extra = (d, fill) => `<path class="extra" d="${d}" fill="${fill}"/>`;
const CROWN = "M0 1.500 1.900 3 3.500.2 5.100 3 7 1.500 6.250 5.600H.75z";
const EMPTY = `<path d="M2.600 12.600V9.200h2.200v3.400M6.900 12.600V6h2.200v6.600M11.200 12.600V2.600h2.200v10" fill="none" stroke="#fff" stroke-width="1.100" stroke-linejoin="round"/>${LINE}`;
const woodIcon = {
  brilliant: SVG(`<g fill="${GOLD}">${BARS[3]}${LINE}</g>${extra(CROWN, "#fff")}`, true),
  great: SVG(`${BARS[3]}${LINE}${extra("M3.700.1l1.100 2.420 2.580.29-1.930 1.760.53 2.580L3.700 5.840 1.420 7.150l.53-2.580L.02 2.810l2.580-.29z", GOLD)}`, true),
  miss: SVG(EMPTY, true),
  mate: SVG(EMPTY + extra(CROWN, "#ff9d7a"), true),
};
const WOOD = { brilliant: "#7a4a00", great: "#1f5f66", best: "#2a5c2f", excellent: "#446b2c", good: "#5f6a3a", book: "#6b4a2e", inaccuracy: "#9a5b00", mistake: "#b0471a", miss: "#8a4a5a", blunder: "#9c2314", mate: "#4d1010" };
const wood = { kind: Object.fromEntries(Object.entries(own.kind).map(([k, v]) => [k, { ...v, color: WOOD[k] }])), icon: { ...own.icon, ...woodIcon } };

export const MARK_SETS = { classic, own, wood };
export const marksFor = (theme) => (theme === "own" ? own : theme === "wood" ? wood : classic);
