(function () {
  'use strict';
  const D = window.BegartDSP;

  LabTool.create({
    key: 'expander', outName: 'expanded',
    settingsEyebrow: 'Спектральный экспандер', settingsTitle: 'Тишина там, где ей место',
    settingsCopy: 'Анализ разбивает звук на тысячу частотных полос. Тихие полосы ниже порога опускаются ещё ниже: шипение, гул и шумовые хвосты уходят, а громкая музыка над порогом остаётся нетронутой.',
    presets: [
      { id: 'hiss', label: 'Шипение', note: 'Работает только выше 3 кГц — убирает шипение и «песок» между нотами.', values: { thr: -66, ratio: 2.5, range: 14, fLow: 3000, fHigh: 20000, attack: 4, release: 140 } },
      { id: 'gentle', label: 'Деликатно', note: 'Лёгкая чистка всего диапазона, почти незаметная на слух.', values: { thr: -72, ratio: 1.6, range: 8, fLow: 40, fHigh: 20000, attack: 5, release: 180 } },
      { id: 'broad', label: 'Широкополосный шум', note: 'Глушит равномерный фон по всему спектру — для шумных записей.', values: { thr: -60, ratio: 3, range: 18, fLow: 60, fHigh: 20000, attack: 5, release: 150 } },
      { id: 'tails', label: 'Хвосты и реверб', note: 'Медленное восстановление укорачивает размытые хвосты и лишнюю реверберацию.', values: { thr: -56, ratio: 2, range: 12, fLow: 150, fHigh: 20000, attack: 8, release: 320 } },
      { id: 'hum', label: 'Гул на низах', note: 'Только низ до 300 Гц — снижает гул и рокот в паузах.', values: { thr: -58, ratio: 3, range: 16, fLow: 20, fHigh: 300, attack: 10, release: 220 } }
    ],
    params: [
      { id: 'thr', label: 'Порог', desc: 'Уровень полосы, ниже которого начинается подавление.', min: -96, max: -30, value: -66, fmt: v => v.toFixed(0).replace('-', '−') + ' dB' },
      { id: 'ratio', label: 'Степень', desc: 'Насколько быстро растёт подавление ниже порога.', min: 1, max: 6, step: 0.1, value: 2.5, fmt: v => '1:' + v.toFixed(1) },
      { id: 'range', label: 'Предел', desc: 'Максимальное ослабление — защищает от «дырявого» звука.', min: 0, max: 36, step: 0.5, value: 14, fmt: v => v.toFixed(1) + ' dB' },
      { id: 'fLow', label: 'Нижняя частота', desc: 'Ниже неё обработки нет.', log: true, min: 20, max: 20000, value: 3000 },
      { id: 'fHigh', label: 'Верхняя частота', desc: 'Выше неё обработки нет.', log: true, min: 20, max: 20000, value: 20000 },
      { id: 'attack', label: 'Атака', desc: 'Как быстро полоса открывается на новом звуке.', min: 1, max: 50, value: 4, unit: ' ms' },
      { id: 'release', label: 'Восстановление', desc: 'Как плавно полоса закрывается. Больше — меньше «бульканья».', min: 20, max: 600, step: 5, value: 140, unit: ' ms' }
    ],
    metrics: [
      { id: 'lufsIn', label: 'Исходник · LUFS-I' }, { id: 'lufsOut', label: 'Результат · LUFS-I' },
      { id: 'grAvg', label: 'Среднее подавление' }, { id: 'peakOut', label: 'Пик результата · dBFS' }
    ],
    async process(inp, v, api) {
      const sr = inp.sampleRate;
      const o = { threshold: v.thr, ratio: v.ratio, range: v.range, fLow: Math.min(v.fLow, v.fHigh), fHigh: Math.max(v.fLow, v.fHigh), attack: v.attack, release: v.release };
      const a = await D.spectralExpand(inp.L, sr, o, p => api.progress(p * 0.5, 'Левый канал'));
      const b = await D.spectralExpand(inp.R, sr, o, p => api.progress(0.5 + p * 0.5, 'Правый канал'));
      return { L: a.out, R: b.out, metrics: { grAvg: '−' + ((a.avgGr + b.avgGr) / 2).toFixed(1) + ' dB' } };
    }
  });
})();
