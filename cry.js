/* GOGO CRYING — a man's sobbing voice, synthesised (glottal pulses through vowel formants).
   Want a real recording instead? Save it as assets/gogo-cry.mp3 and it is used automatically. */

// first three formants of a male voice
const VOWEL = { ah: [730, 1090, 2440], uh: [620, 1190, 2390], oh: [520, 880, 2410], mm: [300, 900, 2200] };

export function renderCry(sr, seconds = 22) {
  const out = new Float32Array(Math.floor(sr * seconds));
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // one voiced sound: pitch glides f0 -> f1, vowel morphs v0 -> v1
  function voice(at, dur, f0, f1, v0, v1, amp, { breath = 0.12, shake = 0.02, atk = 0.05 } = {}) {
    const s = Math.floor(at * sr), n = Math.floor(dur * sr);
    const z = [0, 1, 2].map(() => ({ x1: 0, x2: 0, y1: 0, y2: 0 }));
    let phase = 0, last = 0, jit = 1, shim = 1;
    for (let i = 0; i < n && s + i < out.length; i++) {
      const u = i / n, t = i / sr;
      const hz = (f0 + (f1 - f0) * u) * (1 + shake * Math.sin(2 * Math.PI * 6 * t)) * jit;
      phase += hz / sr;
      if (phase >= 1) { phase -= 1; jit = 1 + (rnd() - 0.5) * 0.035; shim = 1 + (rnd() - 0.5) * 0.25; }
      const g = phase < 0.4 ? 0.5 - 0.5 * Math.cos(Math.PI * phase / 0.4) : phase < 0.56 ? Math.cos(Math.PI / 2 * (phase - 0.4) / 0.16) : 0;
      const src = (g - last) * 8 * shim + (rnd() - 0.5) * breath * (0.4 + g);
      last = g;
      let y = 0;
      for (let k = 0; k < 3; k++) {
        const fc = VOWEL[v0][k] + (VOWEL[v1][k] - VOWEL[v0][k]) * u;
        const w = 2 * Math.PI * fc / sr, al = Math.sin(w) / (2 * fc / [90, 110, 170][k]), m = z[k];
        const o = (al * (src - m.x2) + 2 * Math.cos(w) * m.y1 - (1 - al) * m.y2) / (1 + al);
        m.x2 = m.x1; m.x1 = src; m.y2 = m.y1; m.y1 = o;
        y += o * [1, 0.6, 0.25][k];
      }
      const env = Math.min(1, t / atk) * Math.min(1, (dur - t) / (dur * 0.35));
      out[s + i] += y * env * amp;
    }
  }
  // shaky breath in / wet sniff
  function gasp(at, dur, amp) {
    const s = Math.floor(at * sr), n = Math.floor(dur * sr);
    let lp = 0, lp2 = 0;
    for (let i = 0; i < n && s + i < out.length; i++) {
      const u = i / n, x = rnd() - 0.5;
      lp += (x - lp) * (0.12 + 0.22 * u); lp2 += (lp - lp2) * 0.04;
      out[s + i] += (lp - lp2) * Math.sin(Math.PI * u) * (0.75 + 0.25 * Math.sin(u * 40)) * amp;
    }
  }
  // "huh-huh-huh" — broken sobs, each one falling in pitch
  function sobs(at, count, top) {
    let t = at;
    for (let i = 0; i < count; i++) {
      const d = 0.14 + rnd() * 0.1, p = top - i * 9 + rnd() * 20;
      voice(t, d, p, p * 0.78, 'uh', 'ah', 1 - i * 0.1, { breath: 0.3, atk: 0.02 });
      t += d + 0.07 + rnd() * 0.08;
    }
    return t;
  }
  let t;
  gasp(0.3, 0.55, 0.9);
  t = sobs(1.0, 4, 235);
  gasp(t + 0.15, 0.4, 0.8);
  voice(t + 0.65, 2.3, 250, 150, 'ah', 'oh', 1.0, { shake: 0.04, atk: 0.3 });     // long wail
  gasp(6.2, 0.6, 1.0);
  t = sobs(7.0, 6, 250);
  voice(t + 0.2, 1.4, 170, 125, 'mm', 'mm', 0.8, { shake: 0.05, atk: 0.2 });      // muffled whimper
  gasp(12.0, 0.35, 0.7); gasp(12.5, 0.45, 0.9);
  voice(13.1, 0.7, 200, 285, 'oh', 'ah', 0.9, { shake: 0.035, atk: 0.15 });       // voice cracks upwards
  voice(13.85, 1.9, 270, 140, 'ah', 'uh', 1.0, { shake: 0.05 });
  gasp(16.2, 0.55, 0.9);
  t = sobs(17.0, 3, 205);
  voice(t + 0.3, 1.2, 160, 115, 'uh', 'mm', 0.65, { shake: 0.04, atk: 0.25 });

  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < out.length; i++) out[i] *= 0.9 / peak;
  return out;
}

let nodes = null;
export function updateCry(ctx, dest, vol, pan = 0, muffle = false) {
  if (!ctx) return;
  if (!nodes) {
    const src = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), p = ctx.createStereoPanner(), g = ctx.createGain();
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 22), ctx.sampleRate);
    buf.getChannelData(0).set(renderCry(ctx.sampleRate));
    src.buffer = buf; src.loop = true; src.playbackRate.value = 0.82;   // slower and deeper
    // a second, much lower voice just behind the first: something is wrong with him
    const ghost = ctx.createBufferSource(), gg = ctx.createGain();
    ghost.buffer = buf; ghost.loop = true; ghost.playbackRate.value = 0.55; gg.gain.value = 0.45; ghost.connect(gg); gg.connect(lp); lp.type = 'lowpass'; g.gain.value = 0;
    // a room echo so he sounds like he is somewhere in the house
    const conv = ctx.createConvolver(), wet = ctx.createGain(), len = Math.floor(ctx.sampleRate * 2.2), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    conv.buffer = ir; wet.gain.value = 0.6;
    src.connect(lp); lp.connect(p); p.connect(g); g.connect(dest); g.connect(conv); conv.connect(wet); wet.connect(dest);
    src.start(); ghost.start(ctx.currentTime + 1.3);
    nodes = { lp, p, g };
    const inline = document.getElementById('crydata');   // used by the single-file preview
    (inline ? Promise.resolve(Uint8Array.from(atob(inline.textContent.trim()), (c) => c.charCodeAt(0)).buffer)
      : fetch('assets/gogo-cry.mp3').then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())))
      .then((a) => ctx.decodeAudioData(a))
      .then((real) => {   // the recording is already monster-processed, so play it as it is
        const r = ctx.createBufferSource(); r.buffer = real; r.loop = true; r.connect(lp);
        src.stop(); ghost.stop(); r.start();
      })
      .catch(() => {});   // no recording: keep the synthesised voice
  }
  const t = ctx.currentTime;
  nodes.g.gain.setTargetAtTime(vol, t, 0.25);
  nodes.p.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.1);
  nodes.lp.frequency.setTargetAtTime(muffle ? 750 : 5000, t, 0.2);
}
