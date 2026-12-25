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
    blunder: { mark: "??", name: "Błąd rażący", short: "Błędy rażące", color: "#ca3431", list: true, err: true },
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

// Własny zestaw. Strzałki w górę: im więcej, tym lepszy ruch; w dół: im więcej, tym większa strata.
// Najlepszy ruch to trafiony środek tarczy, zmarnowana szansa to strzał obok niej.
const own = {
  kind: {
    brilliant: { mark: "◆", name: "Perełka", short: "Perełki", color: "#c9971c", list: true },
    great: { mark: "⚿", name: "Kluczowy ruch", short: "Kluczowe", color: "#5568d8", list: true },
    best: { mark: "◉", name: "W punkt", short: "W punkt", color: "#2f86d1", list: true },
    excellent: { mark: "↑↑", name: "Mocny ruch", short: "Mocne", color: "#3f9bb5", list: true },
    good: { mark: "↑", name: "Solidny ruch", short: "Solidne", color: "#6d94a6", list: true },
    book: { mark: "§", name: "Teoria", short: "Teoria", color: "#7f8596", list: true },
    inaccuracy: { mark: "↓", name: "Niedokładność", short: "Niedokładności", color: "#c98468", list: true, err: true },
    mistake: { mark: "↓↓", name: "Błąd", short: "Błędy", color: "#dc6547", list: true, err: true },
    miss: { mark: "◎", name: "Zmarnowana szansa", short: "Zmarnowane szanse", color: "#b9608f", list: true, err: true },
    blunder: { mark: "↓↓↓", name: "Błąd rażący", short: "Błędy rażące", color: "#c22f4e", list: true, err: true },
    mate: { mark: "♚", name: "Przeoczony mat", short: "Przeoczone maty", color: "#8c1d45", list: true, err: true },
  },
  icon: {
    brilliant: SVG('<path d="M4.6 2.6h6.8L14.4 6.4 8 14 1.6 6.4z"/><path d="M1.6 6.4h12.8" stroke-width="1.6"/>'),
    great: SVG('<circle cx="5" cy="8" r="3"/><path d="M8 8h6.4v3M11.4 8v2.4"/>'),
    best: SVG('<circle cx="8" cy="8" r="5.8" stroke-width="2"/><circle cx="8" cy="8" r="1.5" fill="#fff"/>'),
    excellent: SVG('<path d="M3.4 7.8L8 3.4l4.6 4.4M3.4 12.8L8 8.4l4.6 4.4"/>'),
    good: SVG('<path d="M3 10.4L8 5.6l5 4.8"/>'),
    book: SVG('<path d="M4.2 2.4h7.6v11.2L8 10.4l-3.8 3.2z"/>'),
    inaccuracy: SVG('<path d="M3 5.6l5 4.8 5-4.8"/>'),
    mistake: SVG('<path d="M3.4 3.2L8 7.6l4.6-4.4M3.4 8.2L8 12.6l4.6-4.4"/>'),
    miss: SVG('<circle cx="6.6" cy="9.4" r="4.6" stroke-width="2"/><circle cx="13.2" cy="2.8" r="1.2" fill="#fff" stroke-width="1.4"/>'),
    blunder: SVG('<path d="M3.4 1.6L8 5.6l4.6-4M3.4 6L8 10l4.6-4M3.4 10.4l4.6 4 4.6-4" stroke-width="2"/>'),
    mate: KING,
  },
};

export const MARK_SETS = { classic, own };
export const marksFor = (theme) => (theme === "own" ? own : classic);
