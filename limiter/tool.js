(function () {
  'use strict';
  const D = window.BegartDSP, L_ = window.Lab;
  let statsIn = null;

  LabTool.create({
    key: 'limiter', outName: 'limited',
    processLabel: '⚡ Применить лимитер',
    settingsEyebrow: 'Финальная громкость', settingsTitle: 'Лимитер и цель громкости',
    settingsCopy: 'Выбери площадку или свою цель в LUFS. Лимитер с заглядыванием вперёд поднимет громкость и удержит пики под потолком, а режим true peak учтёт межсэмпловые перегрузки.',
    presets: [
      { id: 'stream', label: 'Стриминги −14', note: 'Spotify, YouTube, Яндекс Музыка нормализуют треки примерно к −14 LUFS. Громче делать нет смысла — площадка сама убавит.', values: { target: -14, ceiling: -1, release: 120, tp: true } },
      { id: 'apple', label: 'Apple Music −16', note: 'Apple Music выравнивает к −16 LUFS. Больше динамики, мягче звучание.', values: { target: -16, ceiling: -1, release: 150, tp: true } },
      { id: 'loud', label: 'Громко −11', note: 'Плотный современный мастер для поп- и рок-музыки.', values: { target: -11, ceiling: -1, release: 90, tp: true } },
      { id: 'club', label: 'Клуб −8', note: 'Очень громко: для клубной электроники и битов. Динамика заметно сжимается.', values: { target: -8, ceiling: -0.8, release: 60, tp: true } },
      { id: 'peak', label: 'Только пики', note: 'Громкость не меняется — лимитер просто срезает пики выше потолка.', values: { target: 0, ceiling: -1, release: 100, tp: true } }
    ],
    params: [
      { id: 'target', label: 'Цель громкости', desc: '0 — не менять громкость, только ограничить пики.', min: -20, max: 0, step: 0.5, value: -14, fmt: v => (v === 0 ? 'Не менять' : v.toFixed(1).replace('-', '−') + ' LUFS') },
      { id: 'ceiling', label: 'Потолок', desc: 'Максимальный уровень на выходе.', min: -3, max: -0.1, step: 0.1, value: -1, fmt: v => v.toFixed(1).replace('-', '−') + ' dB' },
      { id: 'release', label: 'Восстановление', desc: 'Быстрее — громче, но больше искажений; медленнее — чище.', min: 20, max: 400, step: 5, value: 120, unit: ' ms' },
      { id: 'tp', label: 'Контроль true peak', desc: 'Проверка с 4-кратной передискретизацией, без межсэмпловых перегрузок.', type: 'toggle', value: true }
    ],
    metrics: [
      { id: 'lufsIn', label: 'Исходник · LUFS-I' }, { id: 'lufsOut', label: 'Результат · LUFS-I' },
      { id: 'shortOut', label: 'Short-term max · LUFS' }, { id: 'lraOut', label: 'Диапазон · LRA' },
      { id: 'tpIn', label: 'True peak исходника' }, { id: 'tpOut', label: 'True peak результата' },
      { id: 'lufsDelta', label: 'Изменение · LU' }, { id: 'peakOut', label: 'Sample peak · dBFS' }
    ],
    onLoad(inp, api) {
      statsIn = { tp: D.truePeakDb([inp.L, inp.R]) };
      api.setMetric('tpIn', L_.fmtDb(statsIn.tp) + ' dBTP');
    },
    async process(inp, v, api) {
      const sr = inp.sampleRate;
      const L = Float32Array.from(inp.L), R = Float32Array.from(inp.R);
      let ceiling = v.ceiling;
      for (let pass = 0; pass < 3; pass++) {
        api.progress(pass / 3, 'Лимитер, проход ' + (pass + 1));
        await D.tick();
        if (v.target < 0) {
          const cur = D.lufs([L, R], sr);
          if (isFinite(cur)) { const k = D.dbToLin(Math.max(-20, Math.min(24, v.target - cur))); for (let i = 0; i < L.length; i++) { L[i] *= k; R[i] *= k; } }
        }
        D.limit(L, R, sr, ceiling, v.release);
        if (!v.tp) break;
        const tp = D.truePeakDb([L, R]);
        if (tp <= v.ceiling + 0.05) break;
        ceiling -= (tp - v.ceiling) + 0.05;
        D.limit(L, R, sr, ceiling, v.release);
        if (v.target === 0) break;
      }
      api.progress(0.95, 'Измерения'); await D.tick();
      const st = D.loudnessStats([L, R], sr), tp = D.truePeakDb([L, R]);
      return {
        L, R,
        metrics: {
          shortOut: L_.fmtDb(st.shortMax), lraOut: st.lra.toFixed(1) + ' LU',
          tpOut: { text: L_.fmtDb(tp) + ' dBTP', cls: tp > v.ceiling + 0.1 ? 'neg' : 'pos' }
        }
      };
    }
  });
})();
