(function () {
  'use strict';
  const D = window.BegartDSP;

  // Target tonal balance (spectral density, dB) relative to 1 kHz.
  const GENRES = {
    pop: { name: 'Поп', tilt: -4.2, bass: 1.5, air: 0.8, ratio: 2.5, target: -10 },
    hiphop: { name: 'Хип-хоп / трэп', tilt: -4.6, bass: 3.5, air: 0.5, ratio: 3, target: -9 },
    edm: { name: 'Электроника / EDM', tilt: -4.3, bass: 2.5, air: 1.5, ratio: 3, target: -8.5 },
    rock: { name: 'Рок', tilt: -3.9, bass: 1, air: 0.5, ratio: 2.5, target: -10 },
    metal: { name: 'Метал / металкор', tilt: -3.7, bass: 0.5, air: 0, ratio: 2.8, target: -9 },
    acoustic: { name: 'Акустика / фолк', tilt: -4.2, bass: -0.5, air: 1, ratio: 1.8, target: -13 },
    lofi: { name: 'Lo-fi / чилл', tilt: -5, bass: 1.5, air: -2, ratio: 2, target: -12 },
    rnb: { name: 'R&B / соул', tilt: -4.5, bass: 2, air: 1, ratio: 2.2, target: -11 }
  };
  const sm = (f, a, b) => { const t = Math.min(1, Math.max(0, (f - a) / (b - a))); return t * t * (3 - 2 * t); };
  function targetCurve(g, f) {
    return g.tilt * Math.log2(f / 1000) + g.bass * (sm(f, 25, 45) * (1 - sm(f, 90, 220))) + g.air * sm(f, 7000, 14000);
  }

  LabTool.create({
    key: 'auto', outName: 'automaster',
    processLabel: '⚡ Сделать мастер',
    dockHint: 'Загрузи трек, выбери жанр — остальное сделает цепочка',
    settingsEyebrow: 'Один клик', settingsTitle: 'Жанр и характер мастера',
    settingsCopy: 'Жанр задаёт целевой тональный баланс, плотность компрессии и громкость. Остальные регуляторы — по желанию.',
    params: [
      { id: 'genre', label: 'Жанр', desc: 'Целевой тембр, плотность и громкость.', type: 'select', value: 'pop', options: Object.entries(GENRES).map(([k, g]) => [k, g.name]) },
      { id: 'clean', label: 'Очистка', desc: 'Перед мастерингом можно убрать цифровой песок.', type: 'select', value: 'gentle', options: [['off', 'Без очистки'], ['gentle', 'Бережная'], ['normal', 'Обычная']] },
      { id: 'tone', label: 'Коррекция тембра', desc: 'Насколько сильно подтягивать баланс к жанровому.', min: 0, max: 100, value: 60, unit: '%' },
      { id: 'loud', label: 'Громкость', desc: 'Цель в LUFS. «По жанру» — типичное значение для стиля.', type: 'select', value: 'genre', options: [['genre', 'По жанру'], ['-14', '−14 LUFS · стриминги'], ['-11', '−11 LUFS · громко'], ['-9', '−9 LUFS · очень громко']] },
      { id: 'ceiling', label: 'Потолок', desc: 'Максимальный уровень пиков.', min: -3, max: -0.3, step: 0.1, value: -1, fmt: v => v.toFixed(1).replace('-', '−') + ' dB' }
    ],
    metrics: [
      { id: 'lufsIn', label: 'Исходник · LUFS-I' }, { id: 'lufsOut', label: 'Мастер · LUFS-I' },
      { id: 'lufsDelta', label: 'Изменение · LU' }, { id: 'peakOut', label: 'Пик мастера · dBFS' }
    ],
    async process(inp, v, api) {
      const sr = inp.sampleRate, g = GENRES[v.genre] || GENRES.pop;
      let L = Float32Array.from(inp.L), R = Float32Array.from(inp.R);
      if (v.clean !== 'off') {
        const opt = { N: 2048, strength: v.clean === 'gentle' ? 0.25 : 0.45, weight: D.profiles.balanced, transient: 0.85, maxReductionDb: 14 };
        L = await D.spectralDenoise(L, sr, opt, p => api.progress(p * 0.2, 'Очистка'));
        R = await D.spectralDenoise(R, sr, opt, p => api.progress(0.2 + p * 0.2, 'Очистка'));
      }
      D.declick(L, true); D.declick(R, true);
      api.progress(0.4, 'Анализ тембра'); await D.tick();
      const measured = D.averageSpectrum(L, R, sr), B = D.SPEC_BANDS;
      let off = 0, n = 0;
      B.forEach((f, i) => { if (f >= 150 && f <= 6000) { off += measured[i] - targetCurve(g, f); n++; } });
      off /= n;
      const raw = B.map((f, i) => {
        let c = targetCurve(g, f) - (measured[i] - off);
        c = Math.max(-5, Math.min(4, c));
        if ((f < 30 || f > 16000) && c > 0) c = 0;
        return c;
      });
      const corr = D.smoothBands(D.smoothBands(raw, 4), 2).map(c => c * v.tone / 100);
      const gain = f => D.interpBands(corr, f);
      L = await D.applyCurve(L, sr, gain, p => api.progress(0.4 + p * 0.15, 'Тональный баланс'));
      R = await D.applyCurve(R, sr, gain, p => api.progress(0.55 + p * 0.15, 'Тональный баланс'));
      const hp = D.design('highpass', 25, sr, 0.7);
      D.biquadInPlace(L, hp); D.biquadInPlace(R, hp);

      api.progress(0.72, 'Де-эссер и низ'); await D.tick();
      const bp = D.design('bandpass', 6500, sr, 2);
      const bl = D.biquad(L, bp.b, bp.a);
      let s = 0; for (let i = 0; i < bl.length; i++) s += bl[i] * bl[i];
      const bandRms = D.linToDb(Math.sqrt(s / bl.length));
      D.dynamicBand(L, R, sr, { freq: 6500, q: 2, threshold: bandRms + 8, ratio: 4, range: 6 });
      D.bassMono(L, R, sr, 120);

      api.progress(0.8, 'Компрессия'); await D.tick();
      let sum = 0; for (let i = 0; i < L.length; i++) sum += (L[i] * L[i] + R[i] * R[i]) * 0.5;
      const rms = D.linToDb(Math.sqrt(sum / L.length));
      D.compressor(L, R, sr, { threshold: rms + 3, ratio: g.ratio, attack: 25, release: 220, knee: 8 });

      api.progress(0.9, 'Громкость и лимитер'); await D.tick();
      const target = v.loud === 'genre' ? g.target : +v.loud;
      for (let pass = 0; pass < 2; pass++) {
        const cur = D.lufs([L, R], sr);
        if (isFinite(cur)) { const k = D.dbToLin(Math.max(-12, Math.min(18, target - cur))); for (let i = 0; i < L.length; i++) { L[i] *= k; R[i] *= k; } }
        D.limit(L, R, sr, v.ceiling, 80);
      }
      const maxB = Math.max(...corr), maxC = Math.min(...corr);
      return { L, R, message: `${g.name}: тембр ${maxB >= 0.5 ? '+' + maxB.toFixed(1) : '0'} / ${maxC <= -0.5 ? maxC.toFixed(1).replace('-', '−') : '0'} dB, цель ${String(target).replace('-', '−')} LUFS` };
    }
  });
})();
