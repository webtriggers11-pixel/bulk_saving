/**
 * Runs inside the Chrome page. Puts already encoded H.264 pictures and AAC sound into one
 * ordinary MP4 (index first, so it starts at once when it is uploaded or streamed).
 */
function makeMp4({ width, height, fps, video, audio }) {
  const enc = new TextEncoder();
  const u32 = (...v) => {
    const b = new Uint8Array(v.length * 4);
    const d = new DataView(b.buffer);
    v.forEach((x, i) => d.setUint32(i * 4, x >>> 0));
    return b;
  };
  const u16 = (...v) => {
    const b = new Uint8Array(v.length * 2);
    const d = new DataView(b.buffer);
    v.forEach((x, i) => d.setUint16(i * 2, x & 0xffff));
    return b;
  };
  const u8 = (...v) => new Uint8Array(v);
  const zero = (n) => new Uint8Array(n);
  const join = (parts) => {
    const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  };
  const box = (type, ...parts) => {
    const body = join(parts);
    return join([u32(body.length + 8), enc.encode(type), body]);
  };
  const full = (type, version, flags, ...parts) => box(type, u32((version << 24) | flags), ...parts);
  const matrix = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

  const MOVIE = 1000;
  const vScale = fps * 512;
  const vDur = video.samples.length * 512;
  const aScale = audio ? audio.sampleRate : 0;
  const aDur = audio ? audio.samples.length * 1024 : 0;
  const movieDur = Math.round((vDur / vScale) * MOVIE);

  // Half-second chunks, picture then sound, so a player never has to jump far.
  const chunksOf = (samples, per) => {
    const c = [];
    for (let i = 0; i < samples.length; i += per) c.push(samples.slice(i, i + per));
    return c;
  };
  const vChunks = chunksOf(video.samples, Math.round(fps / 2));
  const aChunks = audio ? chunksOf(audio.samples, Math.round(aScale / 2 / 1024)) : [];
  const order = [];
  for (let i = 0; i < Math.max(vChunks.length, aChunks.length); i++) {
    if (vChunks[i]) order.push(['v', i, vChunks[i]]);
    if (aChunks[i]) order.push(['a', i, aChunks[i]]);
  }

  const stsc = (chunks) => {
    const rows = [];
    chunks.forEach((c, i) => {
      if (!rows.length || rows[rows.length - 1][1] !== c.length) rows.push([i + 1, c.length, 1]);
    });
    return full('stsc', 0, 0, u32(rows.length), ...rows.map((r) => u32(...r)));
  };
  const stsz = (samples) => full('stsz', 0, 0, u32(0, samples.length), u32(...samples.map((s) => s.data.length)));
  const dinf = box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1)));
  const hdlr = (kind, name) => full('hdlr', 0, 0, u32(0), enc.encode(kind), zero(12), enc.encode(`${name}\0`));
  const mdhd = (scale, dur) => full('mdhd', 0, 0, u32(0, 0, scale, dur), u16(0x55c4, 0));
  const tkhd = (id, vol, w, h) => full('tkhd', 0, 3, u32(0, 0, id, 0, movieDur), zero(8), u16(0, 0, vol, 0), matrix, u32(w << 16, h << 16));

  const cs = video.colorSpace ?? {};
  const prim = { bt709: 1, bt470bg: 5, smpte170m: 6 }[cs.primaries] ?? 1;
  const tran = { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 }[cs.transfer] ?? 1;
  const matr = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 }[cs.matrix] ?? 1;
  const colr = box('colr', enc.encode('nclx'), u16(prim, tran, matr), u8(cs.fullRange ? 0x80 : 0));
  const avc1 = box(
    'avc1', zero(6), u16(1), zero(16), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), zero(32), u16(0x18, 0xffff),
    box('avcC', video.description), colr,
  );

  const desc = (tag, body) => join([u8(tag, 0x80, 0x80, 0x80, body.length), body]);
  const esds = () => {
    const asc = desc(5, audio.description);
    const dec = desc(4, join([u8(0x40, 0x15, 0, 0, 0), u32(audio.bitrate, audio.bitrate), asc]));
    return full('esds', 0, 0, desc(3, join([u16(2), u8(0), dec, desc(6, u8(2))])));
  };

  const build = (vOff, aOff) => {
    const keys = video.samples.map((s, i) => (s.key ? i + 1 : 0)).filter(Boolean);
    const vTrak = box('trak', tkhd(1, 0, width, height),
      box('mdia', mdhd(vScale, vDur), hdlr('vide', 'Video'),
        box('minf', full('vmhd', 0, 1, zero(8)), dinf,
          box('stbl', full('stsd', 0, 0, u32(1), avc1), full('stts', 0, 0, u32(1, video.samples.length, 512)),
            full('stss', 0, 0, u32(keys.length), u32(...keys)), stsc(vChunks), stsz(video.samples),
            full('stco', 0, 0, u32(vOff.length), u32(...vOff))))));
    const traks = [vTrak];
    if (audio) {
      const mp4a = box('mp4a', zero(6), u16(1), zero(8), u16(2, 16, 0, 0), u32(aScale << 16), esds());
      traks.push(box('trak', tkhd(2, 0x0100, 0, 0),
        box('mdia', mdhd(aScale, aDur), hdlr('soun', 'Sound'),
          box('minf', full('smhd', 0, 0, zero(4)), dinf,
            box('stbl', full('stsd', 0, 0, u32(1), mp4a), full('stts', 0, 0, u32(1, audio.samples.length, 1024)),
              stsc(aChunks), stsz(audio.samples), full('stco', 0, 0, u32(aOff.length), u32(...aOff)))))));
    }
    return box('moov', full('mvhd', 0, 0, u32(0, 0, MOVIE, movieDur, 0x10000), u16(0x0100), zero(10), matrix, zero(24), u32(traks.length + 1)), ...traks);
  };

  const ftyp = box('ftyp', enc.encode('isom'), u32(0x200), enc.encode('isomiso2avc1mp41'));
  const blank = build(vChunks.map(() => 0), aChunks.map(() => 0));
  let at = ftyp.length + blank.length + 8;
  const vOff = [];
  const aOff = [];
  const media = [];
  for (const [kind, , samples] of order) {
    (kind === 'v' ? vOff : aOff).push(at);
    for (const s of samples) {
      media.push(s.data);
      at += s.data.length;
    }
  }
  return join([ftyp, build(vOff, aOff), box('mdat', ...media)]);
}
