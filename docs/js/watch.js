// Odstępy między kolejnymi pytaniami o nową partię: najpierw gęsto, potem co minutę, razem ok. 10 minut.
const WAITS = [4, 5, 6, 8, 10, 15, 20, 30, 45];
const LONG = 60, TRIES = 16;
// Czas do próby nr `tries` (od 0) w ms albo null, gdy już nie pytamy.
export const nextWait = (tries) => (tries >= TRIES ? null : (WAITS[tries] ?? LONG) * 1000);
