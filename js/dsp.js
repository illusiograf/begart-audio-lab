/* Begart Audio Lab — DSP engine (all processing runs locally in the browser) */
(function (global) {
  'use strict';

  const tick = () => new Promise(r => setTimeout(r, 0));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const dbToLin = db => Math.pow(10, db / 20);
  const linToDb = v => 20 * Math.log10(Math.max(v, 1e-12));

  /* ---------- FFT (iterative radix-2) ---------- */
  const fftCache = new Map();
  function getFFT(n) {
    if (fftCache.has(n)) return fftCache.get(n);
    const levels = Math.log2(n) | 0;
    const rev = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      let r = 0, x = i;
      for (let j = 0; j < levels; j++) { r = (r << 1) | (x & 1); x >>= 1; }
      rev[i] = r;
    }
    const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
    function transform(re, im, inverse) {
      for (let i = 0; i < n; i++) {
        const j = rev[i];
        if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
      }
      const sgn = inverse ? 1 : -1;
      for (let size = 2; size <= n; size <<= 1) {
        const half = size >> 1, step = n / size;
        for (let i = 0; i < n; i += size) {
          for (let j = 0, k = 0; j < half; j++, k += step) {
            const c = cos[k], s = sgn * sin[k];
            const a = i + j, b = a + half;
            const tr = re[b] * c - im[b] * s;
            const ti = re[b] * s + im[b] * c;
            re[b] = re[a] - tr; im[b] = im[a] - ti;
            re[a] += tr; im[a] += ti;
          }
        }
      }
      if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
    }
    const f = { forward: (re, im) => transform(re, im, false), inverse: (re, im) => transform(re, im, true) };
    fftCache.set(n, f);
    return f;
  }

  function hann(n) {
    const w = new Float64Array(n);
    for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n);
    return w;
  }

  const smooth = (f, a, b) => { const t = clamp((f - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  /* ---------- Spectral denoise (STFT, minimum-tracking noise floor) ---------- */
  async function spectralDenoise(x, sr, opts, onProgress) {
    const N = opts.N || 2048, H = N / 4;
    const win = hann(N), fft = getFFT(N), bins = N / 2 + 1, len = x.length;
    const out = new Float32Array(len);
    const re = new Float64Array(N), im = new Float64Array(N);
    const noise = new Float64Array(bins).fill(-1);
    const prevGain = new Float64Array(bins).fill(1);
    const gains = new Float64Array(bins);
    const weight = new Float64Array(bins);
    for (let k = 0; k < bins; k++) weight[k] = opts.weight(k * sr / N);
    const strength = clamp(opts.strength, 0, 1);
    const maxReduction = opts.maxReductionDb || 18;
    const transient = clamp(opts.transient || 0, 0, 1);
    const rise = Math.pow(dbToLin(1.2), H / sr); // noise floor may rise ~1.2 dB/s
    let avgEnergy = 0;
    const frames = Math.ceil((len + N) / H);

    for (let f = 0; f < frames; f++) {
      const start = f * H - N;
      for (let i = 0; i < N; i++) {
        const idx = start + i;
        re[i] = (idx >= 0 && idx < len ? x[idx] : 0) * win[i];
        im[i] = 0;
      }
      fft.forward(re, im);

      let energy = 0;
      for (let k = 0; k < bins; k++) energy += re[k] * re[k] + im[k] * im[k];
      let tf = 0;
      if (transient > 0 && avgEnergy > 0) {
        const jump = 10 * Math.log10((energy + 1e-20) / (avgEnergy + 1e-20));
        tf = clamp((jump - 3) / 9, 0, 1) * transient;
      }
      avgEnergy = avgEnergy === 0 ? energy : avgEnergy * 0.8 + energy * 0.2;

      for (let k = 0; k < bins; k++) {
        const mag = Math.hypot(re[k], im[k]);
        if (noise[k] < 0) noise[k] = mag;
        else if (mag < noise[k]) noise[k] = noise[k] * 0.85 + mag * 0.15;
        else noise[k] *= rise;
        const w = weight[k] * strength;
        const floor = dbToLin(-maxReduction * w);
        let g = 1 - 2.2 * w * noise[k] / (mag + 1e-12);
        if (g < floor) g = floor;
        g += (1 - g) * tf;
        const p = prevGain[k];
        g = g > p ? p * 0.35 + g * 0.65 : p * 0.6 + g * 0.4;
        prevGain[k] = g;
        gains[k] = g;
      }
      for (let k = 0; k < bins; k++) {
        const a = gains[k > 0 ? k - 1 : k], b = gains[k], c = gains[k < bins - 1 ? k + 1 : k];
        const g = 0.25 * a + 0.5 * b + 0.25 * c;
        re[k] *= g; im[k] *= g;
        if (k > 0 && k < N / 2) { re[N - k] *= g; im[N - k] *= g; }
      }
      fft.inverse(re, im);
      for (let i = 0; i < N; i++) {
        const idx = start + i;
        if (idx >= 0 && idx < len) out[idx] += re[i] * win[i] / 1.5;
      }
      if ((f & 255) === 0) { onProgress && onProgress(f / frames); await tick(); }
    }
    return out;
  }

  /* ---------- Declick: prediction-error impulse detection + interpolation ---------- */
  function declick(x, careful) {
    const n = x.length, k = careful ? 9 : 12, maxLen = careful ? 24 : 12;
    let ema = 1e-6, count = 0;
    const alpha = 0.002;
    for (let i = 2; i < n - maxLen - 2; i++) {
      const pred = 2 * x[i - 1] - x[i - 2];
      const e = x[i] - pred;
      const thr = k * Math.sqrt(ema);
      if (Math.abs(e) > thr && Math.abs(e) > 0.015) {
        let j = i;
        while (j < i + maxLen && Math.abs(x[j + 1] - (2 * x[j] - x[j - 1])) > thr * 0.5) j++;
        const a = x[i - 1], b = x[j + 1], span = j - i + 2;
        if (careful) {
          // cubic Hermite using neighbouring slopes
          const ma = x[i - 1] - x[i - 2], mb = x[j + 2] - x[j + 1];
          for (let t = i; t <= j; t++) {
            const u = (t - i + 1) / span, u2 = u * u, u3 = u2 * u;
            x[t] = (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * ma * span + (-2 * u3 + 3 * u2) * b + (u3 - u2) * mb * span;
          }
        } else {
          for (let t = i; t <= j; t++) x[t] = a + (b - a) * (t - i + 1) / span;
        }
        count++;
        i = j + 1;
        continue;
      }
      ema += alpha * (e * e - ema);
    }
    return count;
  }

  /* ---------- Biquad helpers ---------- */
  function biquad(x, b, a) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    const y = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) {
      const v = x[i];
      const o = b[0] * v + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2;
      x2 = x1; x1 = v; y2 = y1; y1 = o; y[i] = o;
    }
    return y;
  }
  function lowpassCoefs(fc, sr, q = Math.SQRT1_2) {
    const w = 2 * Math.PI * fc / sr, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al;
    return { b: [(1 - c) / 2 / a0, (1 - c) / a0, (1 - c) / 2 / a0], a: [1, -2 * c / a0, (1 - al) / a0] };
  }
  function filtfilt(x, co) {
    const f = biquad(x, co.b, co.a);
    f.reverse();
    const r = biquad(f, co.b, co.a);
    r.reverse();
    return r;
  }

  /* ---------- Bass to centre (mono below fc) ---------- */
  function bassMono(L, R, sr, fc) {
    const S = new Float32Array(L.length);
    for (let i = 0; i < L.length; i++) S[i] = (L[i] - R[i]) * 0.5;
    const low = filtfilt(S, lowpassCoefs(fc, sr));
    for (let i = 0; i < L.length; i++) {
      const d = low[i] * 0.92;
      L[i] -= d; R[i] += d;
    }
  }

  /* ---------- Saturation ---------- */
  function saturate(ch, amount) {
    const drive = 1 + amount * 5, mix = clamp(amount * 1.6, 0, 1), norm = Math.tanh(drive);
    for (let i = 0; i < ch.length; i++) {
      const v = ch[i];
      ch[i] = v * (1 - mix) + (Math.tanh(v * drive) / norm) * mix;
    }
  }

  /* ---------- Compressor (stereo-linked, soft knee) ---------- */
  function compress(L, R, sr, amount) {
    let sum = 0;
    for (let i = 0; i < L.length; i++) sum += (L[i] * L[i] + R[i] * R[i]) * 0.5;
    const rmsDb = linToDb(Math.sqrt(sum / L.length));
    const thr = rmsDb + 5 - amount * 9;
    const ratio = 1 + amount * 3, knee = 6;
    const att = Math.exp(-1 / (0.012 * sr)), rel = Math.exp(-1 / (0.16 * sr));
    let env = 0;
    for (let i = 0; i < L.length; i++) {
      const lvl = Math.max(Math.abs(L[i]), Math.abs(R[i]));
      env = lvl > env ? att * env + (1 - att) * lvl : rel * env + (1 - rel) * lvl;
      const over = linToDb(env) - thr;
      let gr = 0;
      if (over > knee / 2) gr = over * (1 - 1 / ratio);
      else if (over > -knee / 2) gr = (1 - 1 / ratio) * Math.pow(over + knee / 2, 2) / (2 * knee);
      const g = dbToLin(-gr);
      L[i] *= g; R[i] *= g;
    }
  }

  /* ---------- Look-ahead brickwall limiter (offline, zero latency) ---------- */
  function slidingMinCentered(arr, r) {
    const n = arr.length, out = new Float32Array(n), dq = new Int32Array(n + 2 * r + 1);
    let head = 0, tail = 0;
    for (let j = 0; j < n + r; j++) {
      if (j < n) {
        while (tail > head && arr[dq[tail - 1]] >= arr[j]) tail--;
        dq[tail++] = j;
      }
      const i = j - r;
      if (i >= 0) {
        while (dq[head] < i - r) head++;
        out[i] = arr[dq[head]];
      }
    }
    return out;
  }
  function limit(L, R, sr, ceilingDb, releaseMs) {
    const c = dbToLin(ceilingDb), n = L.length, r = Math.max(1, Math.round(0.004 * sr));
    const need = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p = Math.max(Math.abs(L[i]), Math.abs(R[i]));
      need[i] = p > c ? c / p : 1;
    }
    const h = slidingMinCentered(need, r);
    // centred box average (guarantees gain <= need)
    const avg = new Float32Array(n);
    const w = 2 * r + 1;
    const at = j => (j >= 0 && j < n ? h[j] : 1);
    let acc = 0;
    for (let j = -r; j < r; j++) acc += at(j);
    for (let i = 0; i < n; i++) {
      acc += at(i + r);
      avg[i] = acc / w;
      acc -= at(i - r);
    }
    const rel = Math.exp(-1 / ((releaseMs || 70) / 1000 * sr));
    let g = 1;
    for (let i = 0; i < n; i++) {
      const t = avg[i];
      g = t < g ? t : rel * g + (1 - rel) * t;
      L[i] = clamp(L[i] * g, -c, c);
      R[i] = clamp(R[i] * g, -c, c);
    }
  }

  /* ---------- Loudness (ITU-R BS.1770 integrated) ---------- */
  function kWeight(x, sr) {
    let K = Math.tan(Math.PI * 1681.974450955533 / sr);
    const Q = 0.7071752369554196, Vh = Math.pow(10, 3.999843853973347 / 20), Vb = Math.pow(Vh, 0.4996667741545416);
    let a0 = 1 + K / Q + K * K;
    const s1 = biquad(x, [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0],
      [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]);
    K = Math.tan(Math.PI * 38.13547087602444 / sr);
    const Q2 = 0.5003270373238773;
    a0 = 1 + K / Q2 + K * K;
    return biquad(s1, [1, -2, 1], [1, 2 * (K * K - 1) / a0, (1 - K / Q2 + K * K) / a0]);
  }
  function lufs(channels, sr) {
    const kw = channels.map(c => kWeight(c, sr));
    const block = Math.round(0.4 * sr), step = Math.round(0.1 * sr), n = channels[0].length;
    const z = [];
    for (let s = 0; s + block <= n; s += step) {
      let sum = 0;
      for (const c of kw) for (let i = s; i < s + block; i++) sum += c[i] * c[i];
      z.push(sum / block);
    }
    if (!z.length) return -Infinity;
    const L = v => -0.691 + 10 * Math.log10(v + 1e-20);
    let g = z.filter(v => L(v) > -70);
    if (!g.length) return -Infinity;
    const rel = L(g.reduce((a, b) => a + b, 0) / g.length) - 10;
    g = g.filter(v => L(v) > rel);
    return g.length ? L(g.reduce((a, b) => a + b, 0) / g.length) : -Infinity;
  }
  function peakDb(channels) {
    let p = 0;
    for (const c of channels) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > p) p = a; }
    return linToDb(p);
  }

  /* ---------- Weight profiles ---------- */
  const profiles = {
    legacy: f => 0.08 + 0.92 * smooth(f, 2500, 9000),
    balanced: f => 0.3 + 0.7 * smooth(f, 1000, 6000),
    high: f => smooth(f, 4000, 10000),
    wide: f => 0.75 + 0.25 * smooth(f, 500, 3000)
  };

  /* ---------- Full processing chain ---------- */
  async function processTrack(input, cfg, onProgress) {
    const sr = input.sampleRate;
    const src = [input.L, input.R];
    let L = Float32Array.from(input.L), R = Float32Array.from(input.R);
    const stages = [];
    const useAdaptive = cfg.mode !== 'legacy';
    const useLegacy = cfg.mode !== 'adaptive';
    const s = cfg.settings;
    if (useAdaptive) stages.push('adaptive');
    if (useLegacy) { if (s.declick) stages.push('declick'); if (s.clean > 0) stages.push('clean'); stages.push('dyn'); }
    let done = 0;
    const report = (p, label) => onProgress && onProgress((done + p) / stages.length, label);

    if (useAdaptive) {
      const a = cfg.adaptive, st = a.strength / 100;
      const opt = { N: 2048, strength: st, weight: profiles[a.profile] || profiles.balanced, transient: a.transients / 100, maxReductionDb: 20 };
      const opt2 = { N: 512, strength: st * 0.45, weight: f => profiles.high(f) * 0.9, transient: a.transients / 100, maxReductionDb: 8 };
      L = await spectralDenoise(L, sr, opt, p => report(p * 0.35, 'Adaptive: крупный масштаб'));
      R = await spectralDenoise(R, sr, opt, p => report(0.35 + p * 0.35, 'Adaptive: крупный масштаб'));
      L = await spectralDenoise(L, sr, opt2, p => report(0.7 + p * 0.15, 'Adaptive: мелкий масштаб'));
      R = await spectralDenoise(R, sr, opt2, p => report(0.85 + p * 0.15, 'Adaptive: мелкий масштаб'));
      done++;
    }
    let clicks = 0;
    if (useLegacy) {
      if (s.declick) {
        report(0, 'Ищем щелчки');
        await tick();
        clicks = declick(L, s.careful) + declick(R, s.careful);
        done++;
      }
      if (s.clean > 0) {
        const opt = { N: 2048, strength: s.clean / 100 * 0.85, weight: profiles.legacy, transient: s.careful ? 0.8 : 0.4, maxReductionDb: s.careful ? 12 : 15 };
        L = await spectralDenoise(L, sr, opt, p => report(p * 0.5, 'Очищаем песок'));
        R = await spectralDenoise(R, sr, opt, p => report(0.5 + p * 0.5, 'Очищаем песок'));
        done++;
      }
      report(0, 'Бас, сатурация, компрессия');
      await tick();
      if (s.bass > 0) bassMono(L, R, sr, s.bass);
      if (s.sat > 0) { saturate(L, s.sat / 100); saturate(R, s.sat / 100); }
      report(0.3, 'Компрессия');
      await tick();
      if (s.comp > 0) compress(L, R, sr, s.comp / 100);
      report(0.6, 'Громкость и лимитер');
      await tick();
      const cur = lufs([L, R], sr);
      if (isFinite(cur)) {
        const gain = clamp(s.target - cur, 0, 12);
        if (gain > 0) { const g = dbToLin(gain); for (let i = 0; i < L.length; i++) { L[i] *= g; R[i] *= g; } }
      }
      limit(L, R, sr, s.ceiling);
      done++;
    } else {
      const pk = peakDb([L, R]);
      if (pk > -0.1) { const g = dbToLin(-0.1 - pk); for (let i = 0; i < L.length; i++) { L[i] *= g; R[i] *= g; } }
    }
    onProgress && onProgress(1, 'Измеряем результат');
    await tick();
    const dL = new Float32Array(L.length), dR = new Float32Array(L.length);
    for (let i = 0; i < L.length; i++) { dL[i] = src[0][i] - L[i]; dR[i] = src[1][i] - R[i]; }
    return { L, R, dL, dR, clicks, lufsOut: lufs([L, R], sr), peakOut: peakDb([L, R]) };
  }

  /* ---------- Spectrogram (log frequency, purple colormap) ---------- */
  const stops = [[0, [7, 5, 14]], [0.22, [26, 10, 56]], [0.45, [76, 29, 149]], [0.65, [147, 51, 234]], [0.82, [217, 70, 239]], [0.93, [244, 194, 255]], [1, [255, 250, 255]]];
  const lut = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let j = 0;
    while (j < stops.length - 2 && t > stops[j + 1][0]) j++;
    const [t0, c0] = stops[j], [t1, c1] = stops[j + 1], u = clamp((t - t0) / (t1 - t0), 0, 1);
    for (let k = 0; k < 3; k++) lut[i * 3 + k] = c0[k] + (c1[k] - c0[k]) * u;
  }
  function drawSpectrogram(canvas, mono, sr) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.max(200, Math.round(canvas.clientWidth * dpr)), Hh = Math.round((canvas.clientHeight || 156) * dpr);
    canvas.width = W; canvas.height = Hh;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(W, Hh);
    const N = 2048, fft = getFFT(N), win = hann(N), re = new Float64Array(N), im = new Float64Array(N);
    const rowBin = new Float64Array(Hh);
    const fmin = 20, fmax = Math.min(20000, sr / 2);
    for (let y = 0; y < Hh; y++) {
      const f = fmin * Math.pow(fmax / fmin, 1 - y / (Hh - 1));
      rowBin[y] = f * N / sr;
    }
    const norm = 2 / (N * 0.5);
    for (let x = 0; x < W; x++) {
      const c = Math.floor((x + 0.5) / W * mono.length) - N / 2;
      for (let i = 0; i < N; i++) { const idx = c + i; re[i] = (idx >= 0 && idx < mono.length ? mono[idx] : 0) * win[i]; im[i] = 0; }
      fft.forward(re, im);
      for (let y = 0; y < Hh; y++) {
        const b = rowBin[y], k = Math.floor(b), fr = b - k;
        const m0 = Math.hypot(re[k], im[k]), m1 = Math.hypot(re[k + 1] || 0, im[k + 1] || 0);
        const db = linToDb((m0 + (m1 - m0) * fr) * norm);
        const v = clamp(Math.round((db + 110) / 95 * 255), 0, 255);
        const o = (y * W + x) * 4;
        img.data[o] = lut[v * 3]; img.data[o + 1] = lut[v * 3 + 1]; img.data[o + 2] = lut[v * 3 + 2]; img.data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  /* ---------- WAV 24-bit export with TPDF dither ---------- */
  function encodeWav24(channels, sr) {
    const nCh = channels.length, n = channels[0].length, bytes = n * nCh * 3;
    const buf = new ArrayBuffer(44 + bytes), v = new DataView(buf);
    const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); str(8, 'WAVE'); str(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nCh, true); v.setUint32(24, sr, true);
    v.setUint32(28, sr * nCh * 3, true); v.setUint16(32, nCh * 3, true); v.setUint16(34, 24, true);
    str(36, 'data'); v.setUint32(40, bytes, true);
    let o = 44;
    const max = 8388607;
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < nCh; c++) {
        const d = (Math.random() - Math.random());
        let s = Math.round(clamp(channels[c][i], -1, 1) * max + d);
        s = clamp(s, -8388608, max);
        v.setUint8(o, s & 255); v.setUint8(o + 1, (s >> 8) & 255); v.setUint8(o + 2, (s >> 16) & 255);
        o += 3;
      }
    }
    return new Blob([buf], { type: 'audio/wav' });
  }

  /* =====================================================================
     Building blocks for the other tools
     ===================================================================== */

  /* RBJ biquad design. Returns normalized {b, a}. */
  function design(type, f, sr, q, gainDb) {
    q = q || Math.SQRT1_2; gainDb = gainDb || 0;
    f = clamp(f, 10, sr * 0.49);
    const A = Math.pow(10, gainDb / 40), w = 2 * Math.PI * f / sr, cs = Math.cos(w), sn = Math.sin(w), al = sn / (2 * q);
    let b0, b1, b2, a0, a1, a2;
    const sq = 2 * Math.sqrt(A) * al;
    switch (type) {
      case 'lowshelf':
        b0 = A * ((A + 1) - (A - 1) * cs + sq); b1 = 2 * A * ((A - 1) - (A + 1) * cs); b2 = A * ((A + 1) - (A - 1) * cs - sq);
        a0 = (A + 1) + (A - 1) * cs + sq; a1 = -2 * ((A - 1) + (A + 1) * cs); a2 = (A + 1) + (A - 1) * cs - sq; break;
      case 'highshelf':
        b0 = A * ((A + 1) + (A - 1) * cs + sq); b1 = -2 * A * ((A - 1) + (A + 1) * cs); b2 = A * ((A + 1) + (A - 1) * cs - sq);
        a0 = (A + 1) - (A - 1) * cs + sq; a1 = 2 * ((A - 1) - (A + 1) * cs); a2 = (A + 1) - (A - 1) * cs - sq; break;
      case 'lowpass':
        b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = (1 - cs) / 2; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; break;
      case 'highpass':
        b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = (1 + cs) / 2; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; break;
      case 'bandpass':
        b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; break;
      default: // peak
        b0 = 1 + al * A; b1 = -2 * cs; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cs; a2 = 1 - al / A;
    }
    return { b: [b0 / a0, b1 / a0, b2 / a0], a: [1, a1 / a0, a2 / a0] };
  }
  function responseDb(co, f, sr) {
    const w = 2 * Math.PI * f / sr, c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
    const nr = co.b[0] + co.b[1] * c1 + co.b[2] * c2, ni = -(co.b[1] * s1 + co.b[2] * s2);
    const dr = 1 + co.a[1] * c1 + co.a[2] * c2, di = -(co.a[1] * s1 + co.a[2] * s2);
    return 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di) + 1e-30);
  }
  function biquadInPlace(x, co) {
    const [b0, b1, b2] = co.b, a1 = co.a[1], a2 = co.a[2];
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) {
      const v = x[i], o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = v; y2 = y1; y1 = o; x[i] = o;
    }
  }

  /* Zero-phase band split: returns arrays that sum exactly back to x. */
  function splitBands(x, sr, freqs) {
    const bands = [];
    let rest = Float32Array.from(x);
    for (const f of freqs) {
      const low = filtfilt(rest, lowpassCoefs(f, sr));
      for (let i = 0; i < rest.length; i++) rest[i] -= low[i];
      bands.push(low);
    }
    bands.push(rest);
    return bands;
  }

  /* Generic stereo-linked compressor with absolute threshold (dBFS). */
  function compressor(L, R, sr, o) {
    const ratio = Math.max(1, o.ratio || 2), knee = o.knee != null ? o.knee : 6, thr = o.threshold;
    const att = Math.exp(-1 / ((o.attack || 10) / 1000 * sr)), rel = Math.exp(-1 / ((o.release || 150) / 1000 * sr));
    const makeup = dbToLin(o.makeup || 0);
    let env = 0, maxGr = 0;
    for (let i = 0; i < L.length; i++) {
      const lvl = Math.max(Math.abs(L[i]), Math.abs(R[i]));
      env = lvl > env ? att * env + (1 - att) * lvl : rel * env + (1 - rel) * lvl;
      const over = linToDb(env) - thr;
      let gr = 0;
      if (over > knee / 2) gr = over * (1 - 1 / ratio);
      else if (knee > 0 && over > -knee / 2) gr = (1 - 1 / ratio) * Math.pow(over + knee / 2, 2) / (2 * knee);
      if (gr > maxGr) maxGr = gr;
      const g = dbToLin(-gr) * makeup;
      L[i] *= g; R[i] *= g;
    }
    return maxGr;
  }

  /* Dynamic band cut (de-esser / dynamic EQ). Cuts a band only while it exceeds the threshold. */
  function dynamicBand(L, R, sr, o) {
    const co = design('bandpass', o.freq, sr, o.q || 2);
    const bl = biquad(L, co.b, co.a), br = biquad(R, co.b, co.a);
    const ratio = Math.max(1, o.ratio || 4), range = o.range || 12;
    const att = Math.exp(-1 / ((o.attack || 2) / 1000 * sr)), rel = Math.exp(-1 / ((o.release || 80) / 1000 * sr));
    let env = 0, maxGr = 0, sumGr = 0;
    for (let i = 0; i < L.length; i++) {
      const lvl = Math.max(Math.abs(bl[i]), Math.abs(br[i]));
      env = lvl > env ? att * env + (1 - att) * lvl : rel * env + (1 - rel) * lvl;
      const over = linToDb(env) - o.threshold;
      const gr = over > 0 ? Math.min(range, over * (1 - 1 / ratio)) : 0;
      if (gr > maxGr) maxGr = gr;
      sumGr += gr;
      const k = dbToLin(-gr) - 1;
      L[i] += bl[i] * k; R[i] += br[i] * k;
    }
    return { maxGr, avgGr: sumGr / Math.max(1, L.length) };
  }

  /* Spectral downward expander: pushes quiet bins (noise, hiss, tails) further down. */
  async function spectralExpand(x, sr, o, onProgress) {
    const N = 2048, H = N / 4, win = hann(N), fft = getFFT(N), bins = N / 2 + 1, len = x.length;
    const out = new Float32Array(len), re = new Float64Array(N), im = new Float64Array(N);
    const env = new Float64Array(bins).fill(-120), prevG = new Float64Array(bins).fill(1), g = new Float64Array(bins);
    const framesPerSec = sr / H;
    const att = Math.exp(-1 / Math.max(0.5, (o.attack || 5) / 1000 * framesPerSec));
    const rel = Math.exp(-1 / Math.max(0.5, (o.release || 120) / 1000 * framesPerSec));
    const norm = 2 / (N * 0.5), frames = Math.ceil((len + N) / H);
    const kLo = Math.floor(o.fLow * N / sr), kHi = Math.ceil(o.fHigh * N / sr);
    let totalGr = 0, count = 0;
    for (let f = 0; f < frames; f++) {
      const start = f * H - N;
      for (let i = 0; i < N; i++) { const idx = start + i; re[i] = (idx >= 0 && idx < len ? x[idx] : 0) * win[i]; im[i] = 0; }
      fft.forward(re, im);
      for (let k = 0; k < bins; k++) {
        const db = linToDb(Math.hypot(re[k], im[k]) * norm);
        env[k] = db > env[k] ? att * env[k] + (1 - att) * db : rel * env[k] + (1 - rel) * db;
        let gain = 1;
        if (k >= kLo && k <= kHi) {
          const under = o.threshold - env[k];
          if (under > 0) {
            const gr = Math.min(o.range, under * (o.ratio - 1));
            gain = dbToLin(-gr);
            totalGr += gr; count++;
          } else count++;
        }
        const p = prevG[k];
        gain = gain > p ? p * 0.4 + gain * 0.6 : p * 0.55 + gain * 0.45;
        prevG[k] = gain; g[k] = gain;
      }
      for (let k = 0; k < bins; k++) {
        const v = 0.25 * g[k > 0 ? k - 1 : k] + 0.5 * g[k] + 0.25 * g[k < bins - 1 ? k + 1 : k];
        re[k] *= v; im[k] *= v;
        if (k > 0 && k < N / 2) { re[N - k] *= v; im[N - k] *= v; }
      }
      fft.inverse(re, im);
      for (let i = 0; i < N; i++) { const idx = start + i; if (idx >= 0 && idx < len) out[idx] += re[i] * win[i] / 1.5; }
      if ((f & 255) === 0) { onProgress && onProgress(f / frames); await tick(); }
    }
    return { out, avgGr: count ? totalGr / count : 0 };
  }

  /* Static spectral curve (zero-phase FIR through STFT). gainDbAt(freq) -> dB */
  async function applyCurve(x, sr, gainDbAt, onProgress) {
    const N = 4096, H = N / 4, win = hann(N), fft = getFFT(N), bins = N / 2 + 1, len = x.length;
    const out = new Float32Array(len), re = new Float64Array(N), im = new Float64Array(N), g = new Float64Array(bins);
    for (let k = 0; k < bins; k++) g[k] = dbToLin(gainDbAt(Math.max(1, k * sr / N)));
    const frames = Math.ceil((len + N) / H);
    for (let f = 0; f < frames; f++) {
      const start = f * H - N;
      for (let i = 0; i < N; i++) { const idx = start + i; re[i] = (idx >= 0 && idx < len ? x[idx] : 0) * win[i]; im[i] = 0; }
      fft.forward(re, im);
      for (let k = 0; k < bins; k++) {
        re[k] *= g[k]; im[k] *= g[k];
        if (k > 0 && k < N / 2) { re[N - k] *= g[k]; im[N - k] *= g[k]; }
      }
      fft.inverse(re, im);
      for (let i = 0; i < N; i++) { const idx = start + i; if (idx >= 0 && idx < len) out[idx] += re[i] * win[i] / 1.5; }
      if ((f & 127) === 0) { onProgress && onProgress(f / frames); await tick(); }
    }
    return out;
  }

  /* Average spectrum on 1/6-octave bands (dB), ignoring near-silent frames. */
  const SPEC_BANDS = (() => { const a = []; for (let f = 20; f <= 20000; f *= Math.pow(2, 1 / 6)) a.push(f); return a; })();
  function averageSpectrum(L, R, sr) {
    const N = 4096, fft = getFFT(N), win = hann(N), re = new Float64Array(N), im = new Float64Array(N), bins = N / 2 + 1;
    const acc = new Float64Array(bins);
    let frames = 0;
    const hop = Math.max(N, Math.floor(L.length / 600));
    for (let s = 0; s + N <= L.length; s += hop) {
      let e = 0;
      for (let i = 0; i < N; i++) { const v = (L[s + i] + R[s + i]) * 0.5; re[i] = v * win[i]; im[i] = 0; e += v * v; }
      if (e / N < 1e-7) continue;
      fft.forward(re, im);
      for (let k = 0; k < bins; k++) acc[k] += re[k] * re[k] + im[k] * im[k];
      frames++;
    }
    const out = new Float64Array(SPEC_BANDS.length);
    for (let b = 0; b < SPEC_BANDS.length; b++) {
      const f = SPEC_BANDS[b], lo = f / Math.pow(2, 1 / 12), hi = f * Math.pow(2, 1 / 12);
      let k0 = Math.max(1, Math.floor(lo * N / sr)), k1 = Math.min(bins - 1, Math.ceil(hi * N / sr));
      if (k1 < k0) k1 = k0;
      let sum = 0;
      for (let k = k0; k <= k1; k++) sum += acc[k];
      out[b] = 10 * Math.log10(sum / (k1 - k0 + 1) / Math.max(1, frames) + 1e-20);
    }
    return out;
  }
  function smoothBands(arr, radius) {
    const out = new Float64Array(arr.length);
    for (let i = 0; i < arr.length; i++) {
      let s = 0, n = 0;
      for (let j = i - radius; j <= i + radius; j++) if (j >= 0 && j < arr.length) { s += arr[j]; n++; }
      out[i] = s / n;
    }
    return out;
  }
  function interpBands(values, f) {
    const B = SPEC_BANDS;
    if (f <= B[0]) return values[0];
    if (f >= B[B.length - 1]) return values[values.length - 1];
    const x = Math.log2(f / B[0]) * 6, i = Math.floor(x), t = x - i;
    return values[i] + ((values[i + 1] != null ? values[i + 1] : values[i]) - values[i]) * t;
  }

  /* True peak, 4x oversampling with a windowed-sinc interpolator. */
  function truePeakDb(channels) {
    const taps = 12, os = 4, kern = [];
    for (let p = 1; p < os; p++) {
      const k = [];
      for (let t = -taps + 1; t <= taps; t++) {
        const x = t - p / os;
        const s = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
        const w = 0.5 + 0.5 * Math.cos(Math.PI * x / taps);
        k.push(s * w);
      }
      kern.push(k);
    }
    let peak = 0;
    for (const c of channels) {
      const n = c.length;
      for (let i = 0; i < n; i++) {
        const a = Math.abs(c[i]);
        if (a > peak) peak = a;
        if (a < peak * 0.5) continue; // only near-peak regions can produce inter-sample overs
        for (const k of kern) {
          let s = 0;
          for (let t = 0; t < k.length; t++) { const idx = i - taps + 1 + t; if (idx >= 0 && idx < n) s += c[idx] * k[t]; }
          // k[t] corresponds to sample offset (t - taps + 1) from i, evaluated at i + p/os
          const as = Math.abs(s);
          if (as > peak) peak = as;
        }
      }
    }
    return linToDb(peak);
  }

  /* Loudness statistics: integrated, short-term max, momentary max, LRA */
  function loudnessStats(channels, sr) {
    const kw = channels.map(c => kWeight(c, sr)), n = channels[0].length;
    const L = v => -0.691 + 10 * Math.log10(v + 1e-20);
    const step = Math.round(0.1 * sr);
    // prefix energy over 100 ms steps
    const steps = Math.floor(n / step), e = new Float64Array(steps);
    for (let s = 0; s < steps; s++) {
      let sum = 0;
      for (const c of kw) for (let i = s * step; i < (s + 1) * step; i++) sum += c[i] * c[i];
      e[s] = sum;
    }
    const win = (len) => { const r = []; for (let s = 0; s + len <= steps; s++) { let sum = 0; for (let j = s; j < s + len; j++) sum += e[j]; r.push(sum / (len * step)); } return r; };
    const mom = win(4), st = win(30);
    const momMax = mom.length ? Math.max(...mom.map(L)) : -Infinity;
    const stL = st.map(L), stMax = stL.length ? Math.max(...stL) : -Infinity;
    let lra = 0;
    const abs = st.filter(v => L(v) > -70);
    if (abs.length > 2) {
      const rel = L(abs.reduce((a, b) => a + b, 0) / abs.length) - 20;
      const g = abs.map(L).filter(v => v > rel).sort((a, b) => a - b);
      if (g.length > 2) lra = g[Math.floor(g.length * 0.95) - 1] - g[Math.floor(g.length * 0.1)];
    }
    return { integrated: lufs(channels, sr), shortMax: stMax, momMax, lra: Math.max(0, lra) };
  }

  global.BegartDSP = {
    processTrack, lufs, peakDb, drawSpectrogram, encodeWav24,
    getFFT, hann, design, responseDb, biquad, biquadInPlace, filtfilt, lowpassCoefs, splitBands,
    declick, spectralDenoise, profiles, bassMono, saturate, compress, compressor, dynamicBand, limit,
    spectralExpand, applyCurve, averageSpectrum, smoothBands, interpBands, SPEC_BANDS, truePeakDb, loudnessStats,
    dbToLin, linToDb, clamp, tick
  };
})(window);
