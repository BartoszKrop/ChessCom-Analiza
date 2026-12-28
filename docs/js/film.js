// Film z partii jako plik MP4: rysuje klatki na płótnie i koduje je w przeglądarce (WebCodecs). Zawsze w wyglądzie „Drewno”.
import { marksFor } from "./marks.js";
import { winChance } from "./math.js";
import { piecesAt, square, flipped } from "./show-data.js";
import { clockAt, clockText, isKey, pace } from "./replay-data.js";
import { pieces, WOOD } from "./share-card.js";
import { mp4 } from "./mp4.js";

const W = 720, H = 1280, FPS = 30, CODEC = "avc1.42001f";
const S = 656, C = S / 8, X = 56, Y = 190, BX = 12, BW = 36; // plansza i pasek oceny
const { kind: KIND, icon: ICON } = marksFor("wood");
const config = { codec: CODEC, width: W, height: H, bitrate: 2_600_000, framerate: FPS, avc: { format: "avc" } };

export async function filmSupported() {
  try { return typeof VideoEncoder !== "undefined" && (await VideoEncoder.isConfigSupported(config)).supported; } catch { return false; }
}

const clamp = (v) => Math.max(0, Math.min(1, v));
const out = (t) => 1 - (1 - clamp(t)) ** 3;
const inOut = (t) => { const v = clamp(t); return v < 0.5 ? 4 * v ** 3 : 1 - (-2 * v + 2) ** 3 / 2; };
const back = (t) => { const v = clamp(t) - 1; return 1 + 2.7 * v ** 3 + 1.7 * v ** 2; };

// Obrazki malowane raz na małe płótna: rysowanie SVG w każdej klatce byłoby wolne.
const stamp = (w, h, paint) => { const c = Object.assign(document.createElement("canvas"), { width: w, height: h }); paint(c.getContext("2d")); return c; };
const svgImage = (svg) => new Promise((ok, no) => {
  const i = new Image();
  i.onload = () => ok(i); i.onerror = no;
  i.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" '))}`;
});

async function painter(clip, { me, opp, title, result, sub }) {
  const kinds = [...new Set(clip.kinds)];
  const codes = ["P", "N", "B", "R", "Q", "K"].flatMap((k) => [`w${k}`, `b${k}`]);
  const [orzech, plansza, pc, icons] = await Promise.all([WOOD("orzech"), WOOD("plansza"), pieces(codes), Promise.all(kinds.map((k) => svgImage(ICON[k]))), document.fonts.load('40px "Zegar"', "0123456789:,+").catch(() => {})]);
  const men = new Map([...pc].map(([k, img]) => [k, stamp(C * 1.5, C * 1.5, (x) => x.drawImage(img, 0, 0, C * 1.5, C * 1.5))]));
  const marks = new Map(kinds.map((k, i) => [k, stamp(120, 120, (x) => {
    x.beginPath(); x.arc(60, 60, 58, 0, 7); x.fillStyle = k === "brilliant" ? "#ffcf5c" : "#fff3d9"; x.fill();
    x.beginPath(); x.arc(60, 60, 52, 0, 7); x.fillStyle = KIND[k].color; x.fill();
    x.drawImage(icons[i], 22, 22, 76, 76);
  })]));
  const probe = document.body.appendChild(Object.assign(document.createElement("div"), { hidden: true }));
  probe.dataset.theme = "wood";
  const druk = getComputedStyle(probe).getPropertyValue("--druk") || "sans-serif";
  probe.remove();
  const len = clip.moves.length, flip = flipped(clip), GY = 944, GH = 160;
  const at = (f, r) => [X + (flip ? 7 - f : f) * C + C / 2, Y + (flip ? r : 7 - r) * C + C / 2];
  const chance = (cp) => (flip ? 100 - winChance(cp) : winChance(cp));
  const text = (x, t, a, b, font, color, align = "left", max = 640) => {
    x.font = font; x.fillStyle = color; x.textAlign = align;
    let s = String(t);
    if (x.measureText(s).width > max) { while (s.length > 1 && x.measureText(`${s}…`).width > max) s = s.slice(0, -1); s += "…"; }
    x.fillText(s, a, b);
  };
  const round = (x, a, b, w, h, r, color) => { x.beginPath(); x.roundRect(a, b, w, h, r); x.fillStyle = color; x.fill(); };
  const gx = (i) => 24 + (i / len) * 672, gy = (i) => GY + 6 + (1 - chance(clip.evals[i]) / 100) * (GH - 12);
  // Tło, które się nie zmienia: orzech, plansza, nicki i wykres.
  const base = stamp(W, H, (x) => {
    x.fillStyle = "#3a1e0f"; x.fillRect(0, 0, W, H);
    x.fillStyle = x.createPattern(orzech, "repeat"); x.fillRect(0, 0, W, H);
    text(x, title, 24, 62, `700 34px ${druk}`, "#f1d3a0", "left", 480);
    text(x, "ChessStats", 696, 62, `700 30px ${druk}`, "#f5d88f", "right", 200);
    [[opp, Y - 66], [me, Y + S + 14]].forEach(([p, y], i) => {
      x.beginPath(); x.arc(X + 11, y + 26, 9, 0, 7); x.fillStyle = (i ? flip : !flip) ? "#160a04" : "#fbecca"; x.fill(); x.strokeStyle = "#f1d3a0"; x.lineWidth = 2; x.stroke();
      text(x, p.name, X + 30, y + 37, `700 32px ${druk}`, "#f1d3a0", "left", 330);
      const w = x.measureText(p.name).width;
      if (p.elo) text(x, p.elo, X + 42 + Math.min(330, w), y + 37, "400 24px system-ui, sans-serif", "#d9b67c");
    });
    x.fillStyle = "#160a04"; x.fillRect(X - 2, Y - 2, S + 4, S + 4);
    x.drawImage(plansza, X, Y, S, S);
    round(x, 24, GY, 672, GH, 8, "#f4deb4");
    x.save(); x.beginPath(); x.roundRect(24, GY, 672, GH, 8); x.clip();
    x.beginPath(); x.moveTo(24, GY + GH); clip.evals.forEach((_, i) => x.lineTo(gx(i), gy(i))); x.lineTo(696, GY + GH); x.closePath(); x.fillStyle = "rgba(116,50,15,.25)"; x.fill();
    x.beginPath(); clip.evals.forEach((_, i) => x.lineTo(gx(i), gy(i))); x.strokeStyle = "#74320f"; x.lineWidth = 3; x.stroke();
    x.beginPath(); x.moveTo(24, GY + GH / 2); x.lineTo(696, GY + GH / 2); x.strokeStyle = "rgba(90,56,28,.45)"; x.lineWidth = 1; x.stroke();
    x.restore();
    clip.kinds.forEach((k, i) => { if (!isKey(k)) return; x.beginPath(); x.arc(gx(i + 1), gy(i + 1), 7, 0, 7); x.fillStyle = "#fff"; x.fill(); x.beginPath(); x.arc(gx(i + 1), gy(i + 1), 5, 0, 7); x.fillStyle = KIND[k].color; x.fill(); });
  });

  const man = (x, kind, [a, b], scale = 1, turn = 0, alpha = 1) => {
    x.save(); x.globalAlpha = alpha; x.translate(a, b); x.rotate(turn); x.scale(scale, scale);
    x.drawImage(men.get(kind), -C / 2, -C / 2, C, C); x.restore();
  };
  // Znaczek po t ms od pojawienia się.
  const mark = (x, n, t, alpha = 1) => {
    const k = clip.kinds[n - 1], [a, b] = at(...square(clip.moves[n - 1].slice(2)));
    if (k === "brilliant" && t < 900) {
      const u = out(t / 900);
      x.save(); x.globalAlpha = 1 - u; x.beginPath(); x.arc(a, b, C * (0.3 + 1.3 * u), 0, 7); x.strokeStyle = "#ffd257"; x.lineWidth = 9; x.stroke();
      for (let i = 0; i < 12; i++) { x.save(); x.translate(a, b); x.rotate((i * Math.PI) / 6); x.fillStyle = i % 2 ? "#fff3d9" : "#ffd257"; x.fillRect(-4, -C * (0.4 + (i % 2 ? 1.5 : 1) * u) - 18, 8, 22); x.restore(); }
      x.restore();
    } else if (isKey(k) && t < 600) {
      x.save(); x.globalAlpha = 0.5 * (1 - out(t / 600)); x.beginPath(); x.arc(a, b, C * (0.4 + 0.6 * out(t / 600)), 0, 7); x.fillStyle = KIND[k].color; x.fill(); x.restore();
    }
    const s = 50 * (alpha < 1 ? 0.6 + 0.4 * alpha : back(t / 420)), dy = KIND[k].err ? -40 * (1 - out(t / 300)) : 30 * (1 - out(t / 300));
    x.save(); x.globalAlpha = Math.min(alpha, clamp(t / 120)); x.drawImage(marks.get(k), Math.min(a + C * 0.42, W - 30) - s / 2, b - C * 0.42 + dy - s / 2, s, s); x.restore();
  };

  // n: ostatni zagrany ruch, u: ile ms temu; wait: ile trwa ten ruch; end: ms od pokazania wyniku albo -1.
  return (x, n, u, wait, end) => {
    x.drawImage(base, 0, 0);
    const now = piecesAt(clip, n), was = n ? piecesAt(clip, n - 1) : now, glide = Math.min(400, wait * 0.6), delay = Math.min(330, wait * 0.4);
    const mv = clip.moves[n - 1], k = clip.kinds[n - 1], check = mv && /[+#]$/.test(clip.sans[n - 1]), side = (n + clip.from) % 2 ? "bK" : "wK";
    let zoom = 1, shake = 0;
    if (k === "brilliant") zoom = 1 + 0.035 * Math.sin(Math.PI * clamp((u - delay) / 700));
    if (["blunder", "miss", "mate"].includes(k)) { const t = clamp((u - delay - 120) / 340); shake = Math.sin(t * Math.PI * 4) * 6 * (1 - t); }
    x.save();
    x.beginPath(); x.rect(0, Y - 34, W, S + 60); x.clip();
    x.translate(X + S / 2 + shake, Y + S / 2); x.scale(zoom, zoom); x.translate(-X - S / 2, -Y - S / 2);
    if (zoom !== 1 || shake) x.drawImage(plansza, X, Y, S, S);
    if (mv) [mv, mv.slice(2)].forEach((s) => { const [a, b] = at(...square(s)); x.globalAlpha = 0.5 * clamp(u / 260); x.fillStyle = KIND[k].color; x.fillRect(a - C / 2, b - C / 2, C, C); });
    x.globalAlpha = 1;
    if (check) {
      const [a, b] = at(...((p) => [p.f, p.r])(now.find((p) => p.on && p.kind === side))), g = x.createRadialGradient(a, b, C * 0.08, a, b, C * 0.6);
      g.addColorStop(0, "rgba(224,32,20,.95)"); g.addColorStop(0.65, "rgba(224,32,20,.5)"); g.addColorStop(1, "rgba(224,32,20,0)");
      x.globalAlpha = u < 2100 ? 0.62 - 0.38 * Math.cos((u / 700) * Math.PI) : 1; x.fillStyle = g; x.fillRect(a - C / 2, b - C / 2, C, C); x.globalAlpha = 1;
    }
    const lifted = [];
    now.forEach((p, i) => {
      const w = was[i], moved = p.f !== w.f || p.r !== w.r;
      if (!p.on && !w.on) return;
      if (!p.on) { // zbita figura
        const t = clamp((u - glide * 0.42) / 300);
        if (t < 1) man(x, w.kind, at(w.f, w.r), 1 - 0.9 * t, (w.f % 2 ? 1 : -1) * 0.9 * t, 1 - t * t);
        const c = (u - glide * 0.55) / 520;
        if (c > 0 && c < 1) for (let j = 0; j < 7; j++) {
          const a = (j / 7) * 2 * Math.PI + w.r, d = C * (0.55 + (j % 3) * 0.28) * out(c), [px, py] = at(w.f, w.r), q = C * 0.2 * (1 - c * 0.7);
          lifted.push(() => { x.globalAlpha = 1 - c; x.fillStyle = w.kind[0] === "w" ? "#f4e8cf" : "#2b1a10"; x.strokeStyle = w.kind[0] === "w" ? "rgba(30,14,5,.55)" : "rgba(255,240,210,.5)"; x.lineWidth = 1.5; x.fillRect(px + Math.cos(a) * d - q / 2, py + Math.sin(a) * d + 20 * c * c - q / 2, q, q); x.strokeRect(px + Math.cos(a) * d - q / 2, py + Math.sin(a) * d + 20 * c * c - q / 2, q, q); x.globalAlpha = 1; });
        }
        return;
      }
      if (moved && u < glide) {
        const t = inOut(u / glide), a = at(w.f, w.r), b = at(p.f, p.r), up = p.kind[1] === "N" ? 0.34 : 0.16;
        lifted.push(() => man(x, w.kind, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], 1 + up * Math.sin(Math.PI * t)));
        return;
      }
      if (clip.mate && n === len && p.kind === side) { const t = clamp((u - 330) / 560); man(x, p.kind, at(p.f, p.r), 1 - 0.06 * t, 1.47 * (t < 1 ? t * t * 1.1 : 1)); return; }
      man(x, p.kind, at(p.f, p.r)); // figury są od pierwszej klatki, bo to z niej czat robi miniaturkę
    });
    lifted.forEach((f) => f());
    if (n > 1 && u < 160) mark(x, n - 1, 9999, 1 - u / 160);
    if (n && u > delay) mark(x, n, u - delay);
    x.restore();

    // Pasek oceny, zegary i kreska na wykresie.
    const e0 = winChance(clip.evals[Math.max(0, n - 1)]), e = e0 + (winChance(clip.evals[n]) - e0) * out(u / 600), cp = clip.evals[n];
    round(x, BX, Y, BW, S, 4, "#160a04");
    const h = (S * e) / 100;
    x.save(); x.beginPath(); x.roundRect(BX, Y, BW, S, 4); x.clip(); x.fillStyle = "#fbecca"; x.fillRect(BX, flip ? Y : Y + S - h, BW, h); x.restore();
    const far = Math.abs(cp) > 9900, low = (cp < 0) === flip; // liczba stoi po stronie tego, kto ma przewagę
    text(x, far ? (Math.abs(cp) < 10000 ? `${cp < 0 ? "−" : ""}M${(10000 - Math.abs(cp)) / 10}` : cp < 0 ? "0-1" : "1-0") : `${cp < 0 ? "−" : "+"}${Math.abs(cp / 100).toFixed(1)}`, BX + BW / 2, low ? Y + S - 12 : Y + 24, `700 17px ${druk}`, cp < 0 ? "#fff3d9" : "#1a1008", "center", BW);
    [[Y - 66, flip ? 0 : 1], [Y + S + 14, flip ? 1 : 0]].forEach(([y, s]) => {
      const c = clockText(clockAt(clip, n, s));
      if (!c) return;
      x.globalAlpha = n < len && n % 2 === s ? 1 : 0.65; round(x, X + S - 116, y + 2, 116, 48, 6, "#bcc7a9"); x.globalAlpha = 1;
      text(x, c, X + S - 58, y + 39, '36px "Zegar", monospace', "#182015", "center");
    });
    x.fillStyle = "#1d0e06"; x.fillRect(24 + ((n - 1 + out(u / 300)) / len) * 672 * (n ? 1 : 0) - 1.5, GY, 3, GH);
    if (end >= 0) {
      const t = back(end / 450);
      x.save(); x.globalAlpha = clamp(end / 200); x.translate(0, 60 * (1 - t));
      x.shadowColor = "rgba(0,0,0,.5)"; x.shadowBlur = 30; round(x, 24, 1126, 672, 132, 14, "#f4deb4"); x.shadowColor = "transparent";
      text(x, result, W / 2, 1182, `700 46px ${druk}`, "#2a160c", "center", 620); text(x, sub, W / 2, 1230, "500 27px system-ui, sans-serif", "#5a381c", "center", 620);
      x.restore();
    }
  };
}

// Zwraca plik MP4. onProgress(0–1); signal przerywa. Gdy nic się nie rusza, klatki są rzadsze, więc plik jest mniejszy.
export async function makeFilm(clip, info, { onProgress = () => {}, signal } = {}) {
  const draw = await painter(clip, info), len = clip.moves.length;
  const steps = [];
  for (let n = 0; n <= len; n++) {
    const wait = n === len ? (clip.mate ? 1700 : 1200) : pace(clip, n), busy = Math.min(wait, n ? (isKey(clip.kinds[n - 1]) || /[+#]/.test(clip.sans[n - 1]) ? 1500 : 850) : 500);
    for (let u = 0; u < wait;) { const ms = u < busy ? 1000 / FPS : 100; steps.push([n, u, wait, -1, Math.min(ms, wait - u)]); u += ms; }
  }
  const last = steps.at(-1);
  for (let e = 0; e < 3600;) { const ms = e < 600 ? 1000 / FPS : 200; steps.push([len, last[1] + e, last[2], e, ms]); e += ms; }

  const cv = Object.assign(document.createElement("canvas"), { width: W, height: H }), x = cv.getContext("2d", { alpha: false });
  const samples = [];
  let avcC = null, failed = null, time = 0;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (meta?.decoderConfig?.description) { const d = meta.decoderConfig.description; avcC = new Uint8Array(d instanceof ArrayBuffer ? d.slice(0) : d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)); }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, key: chunk.type === "key", ms: steps[samples.length][4] });
    },
    error: (e) => { failed = e; },
  });
  try {
    encoder.configure(config);
    let keyAt = -1e9;
    for (let i = 0; i < steps.length; i++) {
      if (signal?.aborted) throw new DOMException("Przerwano", "AbortError");
      if (failed) throw failed;
      const [n, u, wait, end, ms] = steps[i];
      draw(x, n, u, wait, end);
      const frame = new VideoFrame(cv, { timestamp: Math.round(time * 1000), duration: Math.round(ms * 1000) }), key = time - keyAt >= 3000;
      encoder.encode(frame, { keyFrame: key });
      frame.close();
      if (key) keyAt = time;
      time += ms;
      while (encoder.encodeQueueSize > 8) await new Promise((ok) => setTimeout(ok, 4));
      if (i % 12 === 0) { onProgress(i / steps.length); await new Promise((ok) => setTimeout(ok)); }
    }
    await encoder.flush();
    if (failed || !avcC) throw failed || new Error("Koder nie podał opisu wideo.");
  } finally { if (encoder.state !== "closed") encoder.close(); }
  onProgress(1);
  return new File(mp4({ width: W, height: H, avcC, samples }), "partia-ChessStats.mp4", { type: "video/mp4" });
}
