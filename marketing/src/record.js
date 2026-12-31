/** Runs inside the Chrome page: draws every frame, makes the sound, encodes both, returns the MP4. */
const FPS = 30;

/** Soft plucks over a quiet chord. All of it is generated here, so there is no music licence. */
async function soundtrack(film) {
  const rate = 48000;
  const ac = new OfflineAudioContext(2, Math.ceil(film.seconds * rate), rate);
  const bus = ac.createGain();
  bus.gain.value = 0.55;
  const squash = ac.createDynamicsCompressor();
  bus.connect(squash).connect(ac.destination);
  for (const n of film.notes) {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = n.low ? 'sine' : 'triangle';
    o.frequency.setValueAtTime(n.low ? n.f * 1.5 : n.f, n.t);
    if (n.low) o.frequency.exponentialRampToValueAtTime(n.f / 2, n.t + 0.25);
    const len = n.low ? 0.7 : 0.55;
    g.gain.setValueAtTime(0.0001, n.t);
    g.gain.exponentialRampToValueAtTime(n.g * 0.5, n.t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, n.t + len);
    o.connect(g).connect(bus);
    o.start(n.t);
    o.stop(n.t + len + 0.05);
  }
  const chords = [[130.81, 196, 329.63], [110, 164.81, 261.63], [87.31, 174.61, 261.63], [98, 196, 293.66]];
  for (let t = 0, i = 0; t < film.seconds; t += 4, i++) {
    for (const f of chords[i % 4]) {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.05, t + 1);
      g.gain.linearRampToValueAtTime(0.0001, Math.min(film.seconds, t + 4.6));
      o.connect(g).connect(bus);
      o.start(t);
      o.stop(Math.min(film.seconds, t + 4.7));
    }
  }
  return ac.startRendering();
}

async function pickCodec(width, height) {
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.42001f']) {
    const config = { codec, width, height, bitrate: 9_000_000, framerate: FPS, latencyMode: 'quality', avc: { format: 'avc' } };
    if ((await VideoEncoder.isConfigSupported(config)).supported) return config;
  }
  throw new Error('This Chrome cannot encode H.264');
}

function canvasFor(film) {
  const c = document.createElement('canvas');
  c.width = film.width;
  c.height = film.height;
  return [c, c.getContext('2d', { alpha: false })];
}

async function ready() {
  await Promise.all([document.fonts.load('600 100px Geist', 'Aa₹0'), document.fonts.load('500 48px Geist', 'Aa')]);
  if (!document.fonts.check('600 100px Geist')) throw new Error('The Geist font did not load. Check the internet connection.');
}

const toBase64 = (bytes) =>
  new Promise((ok) => {
    const r = new FileReader();
    r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1));
    r.readAsDataURL(new Blob([bytes]));
  });

async function still(kind, details, t) {
  await ready();
  const film = FILMS[kind](details);
  const [c, ctx] = canvasFor(film);
  film.draw(ctx, t ?? film.cover);
  return c.toDataURL('image/png').split(',')[1];
}

async function record(kind, details) {
  await ready();
  const film = FILMS[kind](details);
  const [canvas, ctx] = canvasFor(film);
  const total = Math.round(film.seconds * FPS);
  const video = { samples: [], description: null, colorSpace: null };
  let failed = null;
  const config = await pickCodec(film.width, film.height);
  const ve = new VideoEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      if (meta?.decoderConfig?.description) {
        video.description = new Uint8Array(meta.decoderConfig.description.slice(0));
        video.colorSpace = meta.decoderConfig.colorSpace;
      }
      video.samples.push({ data, key: chunk.type === 'key', ts: chunk.timestamp });
    },
    error: (e) => (failed = e),
  });
  ve.configure(config);
  for (let i = 0; i < total; i++) {
    film.draw(ctx, i / FPS);
    const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    ve.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
    frame.close();
    if (failed) throw failed;
    while (ve.encodeQueueSize > 6) await new Promise((ok) => setTimeout(ok, 2));
  }
  await ve.flush();
  if (failed) throw failed;
  if (video.samples.length !== total) throw new Error(`Expected ${total} frames, got ${video.samples.length}`);
  for (let i = 1; i < total; i++) if (video.samples[i].ts <= video.samples[i - 1].ts) throw new Error('Frames came back out of order');

  let audio = null;
  const aConfig = { codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 };
  if ((await AudioEncoder.isConfigSupported(aConfig)).supported) {
    const pcm = await soundtrack(film);
    audio = { samples: [], description: null, sampleRate: 48000, bitrate: 160000 };
    const ae = new AudioEncoder({
      output: (chunk, meta) => {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        if (meta?.decoderConfig?.description) audio.description = new Uint8Array(meta.decoderConfig.description.slice(0));
        audio.samples.push({ data });
      },
      error: (e) => (failed = e),
    });
    ae.configure(aConfig);
    const step = 4800;
    for (let at = 0; at < pcm.length; at += step) {
      const n = Math.min(step, pcm.length - at);
      const buf = new Float32Array(n * 2);
      buf.set(pcm.getChannelData(0).subarray(at, at + n), 0);
      buf.set(pcm.getChannelData(1).subarray(at, at + n), n);
      const a = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((at / 48000) * 1e6), data: buf });
      ae.encode(a);
      a.close();
    }
    await ae.flush();
    if (failed) throw failed;
  }
  const bytes = makeMp4({ width: film.width, height: film.height, fps: FPS, video, audio });
  return { name: film.name, seconds: film.seconds, codec: config.codec, sound: Boolean(audio), size: bytes.length, data: await toBase64(bytes) };
}
