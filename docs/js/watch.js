// Odstępy między kolejnymi pytaniami o nową partię: najpierw gęsto, potem co minutę, a po 10 minutach co dwie.
// Razem ok. godziny: Chess.com zwykle publikuje partię w kilka minut, ale zdarza się i ponad 10.
const WAITS = [5, 5, 6, 8, 10, 15, 20, 30, 45];
const MINUTE = 60, LATER = 120, LATER_FROM = 16, TRIES = 41;
// Czas do próby nr `tries` (od 0) w ms albo null, gdy już nie pytamy.
export const nextWait = (tries) => (tries >= TRIES ? null : (WAITS[tries] ?? (tries < LATER_FROM ? MINUTE : LATER)) * 1000);
