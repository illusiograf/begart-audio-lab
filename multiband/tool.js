(function () {
  'use strict';
  const D = window.BegartDSP;
  const BANDS = [['b1', 'Низ'], ['b2', 'Низкая середина'], ['b3', 'Верхняя середина'], ['b4', 'Верх']];
  const dB = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1) + ' dB';
  const thr = v => v.toFixed(0).replace('-', '−') + ' dB';

  const params = [
    { id: 'x1', group: 'Кроссоверы', label: 'Низ | Низкая середина', desc: 'Граница первой и второй полосы.', log: true, min: 40, max: 500, value: 120 },
    { id: 'x2', group: 'Кроссоверы', label: 'Низкая | Верхняя середина', desc: 'Граница второй и третьей полосы.', log: true, min: 300, max: 4000, value: 1000 },
    { id: 'x3', group: 'Кроссоверы', label: 'Середина | Верх', desc: 'Граница третьей и четвёртой полосы.', log: true, min: 2000, max: 14000, value: 6000 }
  ];
  BANDS.forEach(([k, name]) => {
    params.push(
      { id: k + 't', group: name, label: 'Порог', desc: 'Выше этого уровня полоса сжимается.', min: -50, max: 0, step: 1, value: -24, fmt: thr },
      { id: k + 'r', group: name, label: 'Степень', desc: '1:1 — без сжатия.', min: 1, max: 8, step: 0.1, value: 2, fmt: v => v.toFixed(1) + ':1' },
      { id: k + 'g', group: name, label: 'Уровень полосы', desc: 'Подъём или срез полосы после сжатия.', min: -12, max: 12, step: 0.5, value: 0, fmt: dB }
    );
  });
  params.push(
    { id: 'makeup', group: 'Выход', label: 'Авто-компенсация громкости', desc: 'Возвращает громкость к исходной, чтобы сравнение было честным.', type: 'toggle', value: true, alwaysOn: true },
    { id: 'limit', group: 'Выход', label: 'Лимитер на выходе', desc: 'Удерживает пики после обработки.', type: 'toggle', value: true },
    { id: 'ceiling', group: 'Выход', label: 'Потолок', desc: 'Максимальный уровень пиков.', min: -3, max: -0.3, step: 0.1, value: -1, fmt: v => v.toFixed(1).replace('-', '−') + ' dB' }
  );
  const P = (t, r, g) => ({ t, r, g });
  function preset(bands, extra) {
    const v = Object.assign({ x1: 120, x2: 1000, x3: 6000, makeup: true, limit: true, ceiling: -1 }, extra || {});
    BANDS.forEach(([k], i) => { v[k + 't'] = bands[i].t; v[k + 'r'] = bands[i].r; v[k + 'g'] = bands[i].g; });
    return v;
  }

  LabTool.create({
    key: 'multiband', outName: 'multiband',
    settingsEyebrow: 'Четыре полосы', settingsTitle: 'Многополосная динамика',
    settingsCopy: 'Трек делится на четыре полосы с идеальной суммой (без фазовых сдвигов на стыках). Каждая полоса сжимается отдельно: гудящий бас не заставляет «приседать» вокал и тарелки.',
    presets: [
      { id: 'glue', label: 'Склейка', note: 'Мягкое сжатие всех полос: микс становится цельнее, без заметной окраски.', values: preset([P(-22, 1.8, 0), P(-24, 1.6, 0), P(-26, 1.6, 0), P(-28, 1.5, 0)]) },
      { id: 'bass', label: 'Собрать низ', note: 'Плотно держит бас и бочку, остальные полосы почти не трогает.', values: preset([P(-26, 4, 1), P(-22, 2, 0), P(-30, 1.2, 0), P(-30, 1.2, 0)]) },
      { id: 'harsh', label: 'Убрать резкость', note: 'Сдерживает верхнюю середину и верх, где живут резкие гитары, синты и тарелки.', values: preset([P(-30, 1, 0), P(-30, 1.2, 0), P(-28, 3, -1), P(-30, 3, -0.5)]) },
      { id: 'vocal', label: 'Вокал вперёд', note: 'Сжимает низ и чуть поднимает середину — голос выходит на передний план.', values: preset([P(-24, 2.5, -1), P(-24, 1.8, 0.5), P(-26, 1.6, 1.5), P(-30, 1.5, 0)]) },
      { id: 'loud', label: 'Плотно и громко', note: 'Агрессивное сжатие всех полос для максимальной плотности.', values: preset([P(-20, 4, 1), P(-22, 3.5, 0), P(-24, 3.5, 0.5), P(-26, 3, 1)], { ceiling: -0.8 }) }
    ],
    params,
    async process(inp, v, api) {
      const sr = inp.sampleRate;
      const xs = [v.x1, Math.max(v.x2, v.x1 * 1.5), Math.max(v.x3, v.x2 * 1.5)];
      api.progress(0.05, 'Делим на полосы'); await D.tick();
      const bl = D.splitBands(inp.L, sr, xs), br = D.splitBands(inp.R, sr, xs);
      const L = new Float32Array(inp.L.length), R = new Float32Array(inp.R.length);
      const att = [30, 15, 8, 5], rel = [250, 180, 120, 90], grs = [];
      for (let b = 0; b < 4; b++) {
        api.progress(0.2 + b * 0.18, 'Полоса ' + (b + 1)); await D.tick();
        const k = BANDS[b][0];
        grs.push(D.compressor(bl[b], br[b], sr, { threshold: v[k + 't'], ratio: v[k + 'r'], attack: att[b], release: rel[b], knee: 6, makeup: v[k + 'g'] }));
        for (let i = 0; i < L.length; i++) { L[i] += bl[b][i]; R[i] += br[b][i]; }
      }
      if (v.makeup) {
        const a = D.lufs([inp.L, inp.R], sr), b = D.lufs([L, R], sr);
        if (isFinite(a) && isFinite(b)) { const k = D.dbToLin(Math.max(-12, Math.min(12, a - b))); for (let i = 0; i < L.length; i++) { L[i] *= k; R[i] *= k; } }
      }
      if (v.limit) D.limit(L, R, sr, v.ceiling, 100);
      return { L, R, message: 'Макс. сжатие по полосам: ' + grs.map(g => g.toFixed(1)).join(' / ') + ' dB' };
    }
  });
})();
