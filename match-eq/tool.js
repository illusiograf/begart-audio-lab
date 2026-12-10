(function () {
  'use strict';
  const D = window.BegartDSP, Lab = window.Lab;
  let ref = null, refSpec = null, trackSpec = null, corr = null, canvas, refInfo;

  function align(spec, base) {
    let off = 0, n = 0;
    D.SPEC_BANDS.forEach((f, i) => { if (f >= 100 && f <= 8000) { off += spec[i] - base[i]; n++; } });
    off /= n;
    return Array.from(spec, v => v - off);
  }
  function computeCorrection(v) {
    if (!refSpec || !trackSpec) return null;
    const r = align(refSpec, trackSpec);
    const raw = D.SPEC_BANDS.map((f, i) => {
      let c = r[i] - trackSpec[i];
      c = Math.max(-v.maxCut, Math.min(v.maxBoost, c));
      if ((f < 25 || f > 18000) && c > 0) c = 0;
      return c;
    });
    return Array.from(D.smoothBands(D.smoothBands(raw, v.smooth), 2), c => c * v.amount / 100);
  }

  function draw() {
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), W = canvas.clientWidth, H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    const c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    const xOf = f => Math.log(f / 20) / Math.log(1000) * W;
    c.font = '11px Inter, system-ui, sans-serif';
    [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].forEach(f => {
      const x = xOf(f); c.strokeStyle = 'rgba(255,255,255,.06)'; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.35)'; c.fillText(f >= 1000 ? f / 1000 + 'k' : f, x + 3, H - 5);
    });
    if (!trackSpec && !refSpec) {
      c.fillStyle = 'rgba(255,255,255,.4)'; c.textAlign = 'center';
      c.fillText('Загрузи свой трек и референс — здесь появятся их спектры', W / 2, H / 2); c.textAlign = 'start';
      return;
    }
    const all = [trackSpec, refSpec && trackSpec ? align(refSpec, trackSpec) : refSpec].filter(Boolean);
    const mx = Math.max(...all.map(a => Math.max(...a)));
    const ySpec = v => 16 + (mx - v) / 70 * (H * 0.62);
    const line = (arr, color, width, yf) => {
      c.beginPath();
      D.SPEC_BANDS.forEach((f, i) => { const y = yf(arr[i]); i ? c.lineTo(xOf(f), y) : c.moveTo(xOf(f), y); });
      c.strokeStyle = color; c.lineWidth = width; c.stroke();
    };
    if (trackSpec) line(trackSpec, '#a855f7', 2, ySpec);
    if (refSpec) line(trackSpec ? align(refSpec, trackSpec) : refSpec, '#f0abfc', 2, ySpec);
    if (corr) {
      const y0 = H * 0.82, sc = H * 0.12 / 12;
      c.strokeStyle = 'rgba(255,255,255,.15)'; c.beginPath(); c.moveTo(0, y0); c.lineTo(W, y0); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.45)'; c.fillText('Коррекция ±12 dB', 6, y0 - H * 0.12 - 2);
      line(corr, '#ffffff', 2, v => y0 - v * sc);
    }
  }

  LabTool.create({
    key: 'match', outName: 'matched',
    processLabel: '⚡ Подогнать под референс',
    dockHint: 'Загрузи свой трек и трек-образец, затем запусти подгонку',
    settingsEyebrow: 'Референс', settingsTitle: 'Подгонка тембра под образец',
    settingsCopy: 'Средние спектры двух треков сравниваются по полосам в 1/6 октавы. Разница сглаживается, ограничивается и применяется как фильтр без фазовых искажений.',
    params: [
      { id: 'amount', label: 'Сила', desc: 'Насколько полно переносить разницу в тембре.', min: 0, max: 100, value: 70, unit: '%' },
      { id: 'smooth', label: 'Сглаживание', desc: 'Плавная кривая звучит естественнее.', type: 'select', value: 4, options: [[2, 'Детально'], [4, 'Средне'], [7, 'Плавно']] },
      { id: 'maxBoost', label: 'Максимальный подъём', desc: 'Защищает от чрезмерных подъёмов.', min: 0, max: 12, step: 0.5, value: 6, unit: ' dB' },
      { id: 'maxCut', label: 'Максимальный срез', desc: 'Ограничивает глубину провалов.', min: 0, max: 12, step: 0.5, value: 8, unit: ' dB' },
      { id: 'matchLoud', label: 'Громкость как у референса', desc: 'Выравнивает LUFS и ограничивает пики.', type: 'toggle', value: false },
      { id: 'ceiling', label: 'Потолок', desc: 'Максимальный уровень пиков на выходе.', min: -3, max: -0.3, step: 0.1, value: -1, fmt: v => v.toFixed(1).replace('-', '−') + ' dB' }
    ],
    metrics: [
      { id: 'lufsIn', label: 'Твой трек · LUFS-I' }, { id: 'lufsRef', label: 'Референс · LUFS-I' },
      { id: 'lufsOut', label: 'Результат · LUFS-I' }, { id: 'peakOut', label: 'Пик результата · dBFS' }
    ],
    extra(api) {
      const slot = api.slot('before');
      slot.innerHTML = `
        <div class="ref-drop upload-panel" tabindex="0">
          <input type="file" accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac" hidden>
          <div class="upload-art" aria-hidden="true">★</div>
          <div class="upload-copy"><span class="eyebrow">Шаг 02 / референс</span><h2>Трек-образец</h2><p class="ref-info">Перетащи сюда трек, на звучание которого хочешь быть похожим.</p></div>
          <button class="secondary" type="button">Выбрать референс</button>
        </div>
        <div class="canvas-card"><canvas aria-label="Спектры трека и референса"></canvas>
          <div class="legend"><span><i style="background:#a855f7"></i>Твой трек</span><span><i style="background:#f0abfc"></i>Референс</span><span><i style="background:#fff"></i>Коррекция</span></div></div>`;
      canvas = slot.querySelector('canvas'); refInfo = slot.querySelector('.ref-info');
      const zone = slot.querySelector('.ref-drop');
      Lab.bindDrop(zone, zone.querySelector('input'), async files => {
        refInfo.textContent = 'Анализируем «' + files[0].name + '»…';
        try {
          ref = await Lab.decodeFile(files[0]);
          refSpec = D.averageSpectrum(ref.L, ref.R, ref.sampleRate);
          ref.lufs = D.lufs([ref.L, ref.R], ref.sampleRate);
          refInfo.textContent = `${ref.name} · ${Lab.metaLine(ref)}`;
          zone.classList.add('is-loaded');
          api.setMetric('lufsRef', Lab.fmtDb(ref.lufs));
          corr = computeCorrection(api.values());
          draw();
          if (api.state.input) api.setStatus('Референс загружен. Нажми «Подогнать под референс».');
        } catch (e) { refInfo.textContent = 'Не удалось прочитать файл референса.'; }
      }, zone.querySelector('button'));
      requestAnimationFrame(draw);
    },
    onChange(v) { corr = computeCorrection(v); draw(); },
    onLoad(inp, api) {
      trackSpec = D.averageSpectrum(inp.L, inp.R, inp.sampleRate);
      corr = computeCorrection(api.values());
      if (ref) api.setMetric('lufsRef', Lab.fmtDb(ref.lufs));
      draw();
      if (!ref) api.setStatus('Трек загружен. Теперь загрузи референс в блоке настроек.');
    },
    onResize: () => draw(),
    async process(inp, v, api) {
      if (!refSpec) throw new Error('сначала загрузи референс');
      corr = computeCorrection(v); draw();
      const g = f => D.interpBands(corr, f);
      let L = await D.applyCurve(inp.L, inp.sampleRate, g, p => api.progress(p * 0.5, 'Левый канал'));
      let R = await D.applyCurve(inp.R, inp.sampleRate, g, p => api.progress(0.5 + p * 0.5, 'Правый канал'));
      if (v.matchLoud && isFinite(ref.lufs)) {
        const cur = D.lufs([L, R], inp.sampleRate);
        const k = D.dbToLin(Math.max(-20, Math.min(20, ref.lufs - cur)));
        for (let i = 0; i < L.length; i++) { L[i] *= k; R[i] *= k; }
        D.limit(L, R, inp.sampleRate, v.ceiling, 90);
      } else if (D.peakDb([L, R]) > v.ceiling) D.limit(L, R, inp.sampleRate, v.ceiling, 90);
      const mb = Math.max(...corr), mc = Math.min(...corr);
      api.setMetric('lufsRef', Lab.fmtDb(ref.lufs));
      return { L, R, message: `Коррекция от ${mc.toFixed(1).replace('-', '−')} до +${Math.max(0, mb).toFixed(1)} dB` };
    }
  });
  window.addEventListener('resize', draw);
})();
