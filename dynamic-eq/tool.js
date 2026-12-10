(function () {
  'use strict';
  const D = window.BegartDSP;
  const thr = v => v.toFixed(0).replace('-', '−') + ' dB';
  const rng = v => v.toFixed(1) + ' dB';
  const band = (k, name, f, on) => [
    { id: k + 'On', group: name, label: 'Включить полосу', type: 'toggle', value: on },
    { id: k + 'F', group: name, label: 'Частота', desc: 'Центр полосы, за которой следим.', log: true, min: 40, max: 16000, value: f },
    { id: k + 'Q', group: name, label: 'Ширина (Q)', desc: 'Больше — уже полоса.', min: 0.5, max: 8, step: 0.1, value: 1.5, fmt: v => v.toFixed(1) },
    { id: k + 'T', group: name, label: 'Порог', desc: 'Срез включается только выше этого уровня.', min: -60, max: 0, value: -30, fmt: thr },
    { id: k + 'R', group: name, label: 'Глубина среза', desc: 'Максимальное ослабление полосы.', min: 0, max: 18, step: 0.5, value: 6, fmt: rng }
  ];

  LabTool.create({
    key: 'dyneq', outName: 'dyneq',
    settingsEyebrow: 'Срез по требованию', settingsTitle: 'Динамический эквалайзер и де-эссер',
    settingsCopy: 'Обычный эквалайзер режет частоту всегда. Динамический — только в те моменты, когда она выпирает: резкая «с», звон тарелки или гул на отдельной ноте.',
    presets: [
      { id: 'deess', label: 'Де-эссер', note: 'Только де-эссер: приглушает шипящие «с», «ш», «ч» в вокале.', values: { dsOn: true, dsF: 6500, dsT: -32, dsR: 8, aOn: false, bOn: false } },
      { id: 'harsh', label: 'Резкость', note: 'Де-эссер плюс полоса около 3 кГц — смягчает пронзительные гитары и вокал на пиках.', values: { dsOn: true, dsF: 7000, dsT: -34, dsR: 6, aOn: false, bOn: true, bF: 3000, bQ: 1.4, bT: -30, bR: 6 } },
      { id: 'boom', label: 'Гул баса', note: 'Подрезает низ-середину около 200 Гц на громких нотах — бас перестаёт гудеть.', values: { dsOn: false, aOn: true, aF: 200, aQ: 1.2, aT: -26, aR: 6, bOn: false } },
      { id: 'cymbals', label: 'Тарелки', note: 'Сдерживает звенящий верх 9–10 кГц на ударах тарелок.', values: { dsOn: false, aOn: false, bOn: true, bF: 9500, bQ: 1, bT: -38, bR: 8 } },
      { id: 'full', label: 'Всё сразу', note: 'Де-эссер, гул и резкость одновременно — универсальная страховка для AI-вокала.', values: { dsOn: true, dsF: 6500, dsT: -32, dsR: 6, aOn: true, aF: 220, aQ: 1.2, aT: -26, aR: 4, bOn: true, bF: 3200, bQ: 1.4, bT: -30, bR: 4 } }
    ],
    params: [
      { id: 'dsOn', group: 'Де-эссер', label: 'Включить де-эссер', type: 'toggle', value: true },
      { id: 'dsF', group: 'Де-эссер', label: 'Частота шипящих', desc: 'Обычно 5–8 кГц у женского вокала, 4–7 кГц у мужского.', log: true, min: 3000, max: 12000, value: 6500 },
      { id: 'dsT', group: 'Де-эссер', label: 'Порог', desc: 'Чем ниже, тем чаще срабатывает.', min: -60, max: 0, value: -32, fmt: thr },
      { id: 'dsR', group: 'Де-эссер', label: 'Глубина', desc: 'Максимальное ослабление шипящих.', min: 0, max: 18, step: 0.5, value: 8, fmt: rng },
      ...band('a', 'Полоса A — низ и середина', 220, false),
      ...band('b', 'Полоса B — резкость и верх', 3000, false)
    ],
    metrics: [
      { id: 'lufsIn', label: 'Исходник · LUFS-I' }, { id: 'lufsOut', label: 'Результат · LUFS-I' },
      { id: 'grDs', label: 'Де-эссер · макс. срез' }, { id: 'grAB', label: 'Полосы A / B · макс.' }
    ],
    async process(inp, v, api) {
      const sr = inp.sampleRate, L = Float32Array.from(inp.L), R = Float32Array.from(inp.R);
      let ds = 0, a = 0, b = 0;
      if (v.dsOn) { api.progress(0.1, 'Де-эссер'); await D.tick(); ds = D.dynamicBand(L, R, sr, { freq: v.dsF, q: 1.8, threshold: v.dsT, ratio: 6, range: v.dsR, attack: 1, release: 60 }).maxGr; }
      if (v.aOn) { api.progress(0.4, 'Полоса A'); await D.tick(); a = D.dynamicBand(L, R, sr, { freq: v.aF, q: v.aQ, threshold: v.aT, ratio: 4, range: v.aR, attack: 8, release: 120 }).maxGr; }
      if (v.bOn) { api.progress(0.7, 'Полоса B'); await D.tick(); b = D.dynamicBand(L, R, sr, { freq: v.bF, q: v.bQ, threshold: v.bT, ratio: 4, range: v.bR, attack: 3, release: 90 }).maxGr; }
      return {
        L, R,
        metrics: { grDs: v.dsOn ? '−' + ds.toFixed(1) + ' dB' : 'выкл', grAB: (v.aOn ? '−' + a.toFixed(1) : '—') + ' / ' + (v.bOn ? '−' + b.toFixed(1) : '—') },
        message: (!v.dsOn && !v.aOn && !v.bOn) ? 'Все полосы выключены — звук не изменён' : ''
      };
    }
  });
})();
