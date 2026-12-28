// Najmniejszy zapis MP4: jedna ścieżka wideo H.264 z gotowych klatek WebCodecs. Bez bibliotek i bez DOM, z testem.
const enc = new TextEncoder();
const u8 = (...n) => Uint8Array.from(n);
const u16 = (n) => u8((n >> 8) & 255, n & 255);
const u32 = (n) => u8((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
const zero = (n) => new Uint8Array(n);
function join(parts) {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
const box = (type, ...parts) => { const body = join(parts); return join([u32(body.length + 8), enc.encode(type), body]); };
const full = (type, flags, ...parts) => box(type, u32(flags), ...parts);
const MATRIX = join([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32));
const SCALE = 90000;

// samples: [{ data: Uint8Array, key: bool, ms: czas trwania }], avcC: decoderConfig.description z kodera.
export function mp4({ width, height, avcC, samples }) {
  const ticks = samples.map((s) => Math.max(1, Math.round((s.ms * SCALE) / 1000)));
  const total = ticks.reduce((a, b) => a + b, 0);
  // Kolejne klatki o tym samym czasie to jeden wpis w tabeli.
  const runs = [];
  for (const t of ticks) { const last = runs.at(-1); if (last && last[1] === t) last[0]++; else runs.push([1, t]); }
  const keys = samples.flatMap((s, i) => (s.key ? [i + 1] : []));
  const avc1 = box("avc1", zero(6), u16(1), zero(16), u16(width), u16(height), u32(0x480000), u32(0x480000), zero(4), u16(1), zero(32), u16(24), u16(0xffff), box("avcC", avcC));
  const moov = (offset) => box("moov",
    full("mvhd", 0, zero(8), u32(SCALE), u32(total), u32(0x10000), u16(0x100), zero(10), MATRIX, zero(24), u32(2)),
    box("trak",
      full("tkhd", 3, zero(8), u32(1), zero(4), u32(total), zero(16), MATRIX, u32(width * 65536), u32(height * 65536)),
      box("mdia",
        full("mdhd", 0, zero(8), u32(SCALE), u32(total), u16(0x55c4), zero(2)),
        full("hdlr", 0, zero(4), enc.encode("vide"), zero(12), enc.encode("Film\0")),
        box("minf",
          full("vmhd", 1, zero(8)),
          box("dinf", full("dref", 0, u32(1), full("url ", 1))),
          box("stbl",
            full("stsd", 0, u32(1), avc1),
            full("stts", 0, u32(runs.length), ...runs.flatMap(([n, t]) => [u32(n), u32(t)])),
            full("stss", 0, u32(keys.length), ...keys.map(u32)),
            full("stsc", 0, u32(1), u32(1), u32(samples.length), u32(1)),
            full("stsz", 0, u32(0), u32(samples.length), ...samples.map((s) => u32(s.data.length))),
            full("stco", 0, u32(1), u32(offset)))))));
  const ftyp = box("ftyp", enc.encode("isom"), u32(512), enc.encode("isomiso2avc1mp41"));
  const head = moov(0).length; // długość nie zależy od przesunięcia
  const size = samples.reduce((s, x) => s + x.data.length, 0);
  return [ftyp, moov(ftyp.length + head + 8), u32(size + 8), enc.encode("mdat"), ...samples.map((s) => s.data)];
}
