// Pełne okna (analiza, zadania, nauka debiutu) jako osobne kroki historii: „wstecz” zamyka okno zamiast wychodzić z aplikacji.
// openLayer(close) zwraca funkcję, którą wywołuje ✕ i Escape; close() ma tylko posprzątać interfejs.
const stack = [];
let spare = 0; // wpisy historii po zamkniętych oknach, jeszcze nie cofnięte (nowe okno może je przejąć)
let skip = 0;  // tyle zdarzeń popstate wywołaliśmy sami

export function openLayer(close) {
  const layer = { close };
  stack.push(layer);
  if (spare) spare--;
  else history.pushState({ layer: stack.length }, "");
  return () => {
    const i = stack.indexOf(layer);
    if (i < 0) return;
    stack.splice(i, 1);
    close();
    if (!spare++) queueMicrotask(() => {
      if (!spare) return;
      const n = spare;
      spare = 0; skip++;
      history.go(-n);
    });
  };
}

globalThis.addEventListener?.("popstate", () => {
  if (skip) { skip--; return; }
  stack.pop()?.close();
});
