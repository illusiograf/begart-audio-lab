(function () {
  'use strict';
  const D = window.BegartDSP, Lab = window.Lab;
  const TYPES = { peak: 'Колокол', lowshelf: 'Полка низ', highshelf: 'Полка верх', highpass: 'Срез низа (HPF)', lowpass: 'Срез верха (LPF)' };
  const COLORS = ['#f0abfc', '#c084fc', '#a78bfa', '#818cf8', '#e879f9', '#d946ef', '#f472b6', '#fb7185'];
  const FLAT = () => [
    { type: 'highpass', f: 30, g: 0, q: 0.71, on: false }, { type: 'lowshelf', f: 100, g: 0, q: 0.71, on: true },
    { type: 'peak', f: 250, g: 0, q: 1, on: true }, { type: 'peak', f: 700, g: 0, q: 1, on: true },
    { type: 'peak', f: 2000, g: 0, q: 1, on: true }, { type: 'peak', f: 5000, g: 0, q: 1, on: true },
    { type: 'highshelf', f: 10000, g: 0, q: 0.71, on: true }, { type: 'lowpass', f: 18000, g: 0, q: 0.71, on: false }
  ];
  const mod = (changes) => { const b = FLAT(); changes.forEach(([i, o]) => Object.assign(b[i], o)); return b; };
  const PRESETS = [
    { id: 'flat', label: 'Ровно', note: 'Все полосы в нуле — начни с чистого листа.', bands: FLAT() },
    { id: 'mud', label: 'Убрать гул', note: 'Срез инфранизких частот и провал в «бубнящей» зоне 250–350 Гц.', bands: mod([[0, { on: true, f: 35 }], [2, { f: 300, g: -3.5, q: 1.2 }]]) },
    { id: 'air', label: 'Больше воздуха', note: 'Полка от 10 кГц и лёгкий подъём присутствия — ярче и прозрачнее.', bands: mod([[5, { f: 4500, g: 1.5, q: 0.8 }], [6, { f: 11000, g: 3 }]]) },
    { id: 'warm', label: 'Теплее', note: 'Подъём низа, мягкий срез резкости и верха.', bands: mod([[1, { f: 120, g: 2.5 }], [4, { f: 3000, g: -2, q: 0.9 }], [6, { f: 9000, g: -2 }]]) },
    { id: 'vocal', label: 'Вокал вперёд', note: 'Срез низа-середины и подъём зоны разборчивости 2–4 кГц.', bands: mod([[0, { on: true, f: 40 }], [3, { f: 500, g: -2, q: 1 }], [4, { f: 2800, g: 2.5, q: 0.9 }]]) },
    { id: 'harsh', label: 'Мягче верх', note: 'Узкие провалы в резких зонах AI-генераций около 3 и 7 кГц.', bands: mod([[4, { f: 3200, g: -2.5, q: 2 }], [5, { f: 7000, g: -3, q: 2.5 }]]) }
  ];
  let bands = FLAT(), sr = 48000, inputSpec = null, canvas, table, api, drag = null;

  const FMIN = 20, FMAX = 20000, GMAX = 18;
  const xOf = (f, W) => Math.log(f / FMIN) / Math.log(FMAX / FMIN) * W;
  const fOf = (x, W) => FMIN * Math.pow(FMAX / FMIN, Math.min(1, Math.max(0, x / W)));
  const yOf = (g, H) => H / 2 - g / GMAX * (H / 2 - 14);
  const gOf = (y, H) => Math.max(-GMAX, Math.min(GMAX, (H / 2 - y) / (H / 2 - 14) * GMAX));
  const hasGain = t => t === 'peak' || t === 'lowshelf' || t === 'highshelf';
  const coef = b => D.design(b.type, b.f, sr, b.q, b.g);

  function draw() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), W = canvas.clientWidth, H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    const c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    c.font = '11px Inter, system-ui, sans-serif';
    c.strokeStyle = 'rgba(255,255,255,.06)'; c.fillStyle = 'rgba(255,255,255,.35)';
    [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].forEach(f => {
      const x = xOf(f, W); c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke();
      c.fillText(f >= 1000 ? f / 1000 + 'k' : f, x + 3, H - 5);
    });
    for (let g = -18; g <= 18; g += 6) {
      const y = yOf(g, H); c.strokeStyle = g === 0 ? 'rgba(255,255,255,.18)' : 'rgba(255,255,255,.06)';
      c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke();
      if (g) c.fillText((g > 0 ? '+' : '') + g, 4, y - 3);
    }
    if (inputSpec) {
      const mx = Math.max(...inputSpec);
      c.beginPath(); c.moveTo(0, H);
      D.SPEC_BANDS.forEach((f, i) => { const v = Math.max(-70, inputSpec[i] - mx); c.lineTo(xOf(f, W), H - (v + 70) / 70 * H * 0.6); });
      c.lineTo(W, H); c.closePath();
      c.fillStyle = 'rgba(124,58,237,.18)'; c.fill();
    }
    const cos = bands.map(b => (b.on ? coef(b) : null));
    bands.forEach((b, i) => {
      if (!b.on || !hasGain(b.type) || !b.g) return;
      c.beginPath();
      for (let x = 0; x <= W; x += 3) { const y = yOf(D.responseDb(cos[i], fOf(x, W), sr), H); x ? c.lineTo(x, y) : c.moveTo(x, y); }
      c.strokeStyle = COLORS[i] + '55'; c.lineWidth = 1; c.stroke();
    });
    c.beginPath();
    for (let x = 0; x <= W; x += 2) {
      const f = fOf(x, W); let g = 0;
      cos.forEach(co => co && (g += D.responseDb(co, f, sr)));
      const y = yOf(Math.max(-GMAX - 6, Math.min(GMAX + 6, g)), H);
      x ? c.lineTo(x, y) : c.moveTo(x, y);
    }
    const grad = c.createLinearGradient(0, 0, W, 0); grad.addColorStop(0, '#c084fc'); grad.addColorStop(1, '#f0abfc');
    c.strokeStyle = grad; c.lineWidth = 2.5; c.stroke();
    bands.forEach((b, i) => {
      const x = xOf(b.f, W), y = yOf(hasGain(b.type) ? b.g : 0, H);
      c.beginPath(); c.arc(x, y, 9, 0, Math.PI * 2);
      c.fillStyle = b.on ? COLORS[i] : 'rgba(255,255,255,.12)'; c.fill();
      c.lineWidth = 2; c.strokeStyle = '#0b0812'; c.stroke();
      c.fillStyle = b.on ? '#1a0b2e' : 'rgba(255,255,255,.5)'; c.font = 'bold 10px Inter, sans-serif'; c.textAlign = 'center';
      c.fillText(i + 1, x, y + 3.5); c.textAlign = 'start'; c.font = '11px Inter, system-ui, sans-serif';
    });
  }

  function renderTable() {
    table.innerHTML = `<div class="eq-row eq-head"><span>#</span><span>Вкл</span><span>Тип</span><span>Частота, Гц</span><span>Усиление, dB</span><span>Q</span></div>` +
      bands.map((b, i) => `<div class="eq-row" data-i="${i}">
        <span class="eq-dot" style="background:${COLORS[i]}">${i + 1}</span>
        <input type="checkbox" data-k="on" ${b.on ? 'checked' : ''} aria-label="Включить полосу ${i + 1}">
        <select data-k="type">${Object.entries(TYPES).map(([k, t]) => `<option value="${k}"${k === b.type ? ' selected' : ''}>${t}</option>`).join('')}</select>
        <input type="number" data-k="f" min="20" max="20000" step="1" value="${Math.round(b.f)}">
        <input type="number" data-k="g" min="-18" max="18" step="0.5" value="${b.g.toFixed(1)}" ${hasGain(b.type) ? '' : 'disabled'}>
        <input type="number" data-k="q" min="0.1" max="12" step="0.1" value="${b.q.toFixed(2)}">
      </div>`).join('');
  }
  function syncRow(i) {
    const row = table.querySelector(`.eq-row[data-i="${i}"]`); if (!row) return;
    const b = bands[i];
    row.querySelector('[data-k="f"]').value = Math.round(b.f);
    row.querySelector('[data-k="g"]').value = b.g.toFixed(1);
    row.querySelector('[data-k="q"]').value = b.q.toFixed(2);
    row.querySelector('[data-k="on"]').checked = b.on;
  }
  const update = () => { draw(); api && api.changed(); };

  LabTool.create({
    key: 'eq', outName: 'eq', autoProcess: true,
    processLabel: '⚡ Применить EQ',
    settingsEyebrow: '8 полос', settingsTitle: 'Параметрический эквалайзер',
    settingsCopy: 'Тяни точки на кривой или вводи значения в таблицу. Колёсико над точкой меняет ширину, двойной клик выключает полосу.',
    presets: PRESETS.map(p => ({ id: p.id, label: p.label, note: p.note, values: {}, bands: p.bands })),
    params: [
      { id: 'out', label: 'Выходное усиление', desc: 'Компенсирует общий подъём или срез громкости.', min: -12, max: 12, step: 0.5, value: 0, fmt: v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1) + ' dB', alwaysOn: true },
      { id: 'guard', label: 'Защита от клиппинга', desc: 'Мягко удерживает пики ниже −0.3 dB после подъёмов.', type: 'toggle', value: true, alwaysOn: true }
    ],
    onPreset(pr) { bands = JSON.parse(JSON.stringify(pr.bands)); renderTable(); draw(); },
    extraValues: () => ({ bands: JSON.parse(JSON.stringify(bands)) }),
    restoreExtra(v) { if (Array.isArray(v.bands) && v.bands.length === 8) { bands = v.bands; renderTable(); draw(); } },
    resetExtra() { bands = FLAT(); renderTable(); draw(); },
    extra(a) {
      api = a;
      const slot = a.slot('before');
      slot.innerHTML = `<div class="canvas-card"><canvas class="eq-canvas" aria-label="Кривая эквалайзера"></canvas>
        <div class="legend"><span><i style="background:linear-gradient(90deg,#c084fc,#f0abfc)"></i>Итоговая кривая</span><span><i style="background:rgba(124,58,237,.6)"></i>Средний спектр трека</span></div>
        <div class="eq-table"></div></div>`;
      canvas = slot.querySelector('canvas'); table = slot.querySelector('.eq-table');
      renderTable();
      requestAnimationFrame(draw);
      const pos = e => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, W: r.width, H: r.height }; };
      const hit = p => {
        let best = -1, bd = 16;
        bands.forEach((b, i) => { const d = Math.hypot(xOf(b.f, p.W) - p.x, yOf(hasGain(b.type) ? b.g : 0, p.H) - p.y); if (d < bd) { bd = d; best = i; } });
        return best;
      };
      canvas.addEventListener('pointerdown', e => { const p = pos(e), i = hit(p); if (i < 0) return; drag = i; bands[i].on = true; canvas.setPointerCapture(e.pointerId); });
      canvas.addEventListener('pointermove', e => {
        const p = pos(e);
        canvas.style.cursor = drag != null || hit(p) >= 0 ? 'grab' : 'default';
        if (drag == null) return;
        const b = bands[drag];
        b.f = Math.round(fOf(p.x, p.W));
        if (hasGain(b.type)) b.g = Math.round(gOf(p.y, p.H) * 2) / 2;
        syncRow(drag); draw();
      });
      canvas.addEventListener('pointerup', () => { if (drag != null) { drag = null; update(); } });
      canvas.addEventListener('wheel', e => {
        const i = hit(pos(e)); if (i < 0) return;
        e.preventDefault();
        const b = bands[i];
        b.q = Math.max(0.1, Math.min(12, b.q * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
        syncRow(i); update();
      }, { passive: false });
      canvas.addEventListener('dblclick', e => { const i = hit(pos(e)); if (i < 0) return; bands[i].on = !bands[i].on; syncRow(i); update(); });
      table.addEventListener('change', e => {
        const row = e.target.closest('.eq-row'); if (!row || row.dataset.i == null) return;
        const b = bands[+row.dataset.i], k = e.target.dataset.k;
        if (k === 'on') b.on = e.target.checked;
        else if (k === 'type') { b.type = e.target.value; renderTable(); }
        else {
          const lim = { f: [20, 20000], g: [-18, 18], q: [0.1, 12] }[k];
          b[k] = Math.max(lim[0], Math.min(lim[1], +e.target.value || 0));
          e.target.value = k === 'f' ? Math.round(b[k]) : b[k];
        }
        update();
      });
    },
    onLoad(inp) { sr = inp.sampleRate; inputSpec = D.averageSpectrum(inp.L, inp.R, sr); draw(); },
    onResize: () => draw(),
    async process(inp, v) {
      const L = Float32Array.from(inp.L), R = Float32Array.from(inp.R);
      for (const b of bands) if (b.on && (hasGain(b.type) ? b.g !== 0 : true)) { const co = D.design(b.type, b.f, inp.sampleRate, b.q, b.g); D.biquadInPlace(L, co); D.biquadInPlace(R, co); }
      if (v.out) { const k = D.dbToLin(v.out); for (let i = 0; i < L.length; i++) { L[i] *= k; R[i] *= k; } }
      if (v.guard && D.peakDb([L, R]) > -0.3) D.limit(L, R, inp.sampleRate, -0.3, 80);
      return { L, R };
    }
  });
  window.addEventListener('resize', () => canvas && draw());
})();
