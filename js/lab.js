/* Begart Audio Lab — single-track tool framework */
(function (global) {
  'use strict';
  const L = global.Lab, D = global.BegartDSP;
  const YEAR = 365 * 24 * 3600 * 1000;

  function paramHTML(p, idx) {
    const index = String(idx + 1).padStart(2, '0');
    const copy = `<div class="setting-copy"><span class="setting-index">${index}</span><div><b>${p.label}</b>${p.desc ? `<small>${p.desc}</small>` : ''}</div></div>`;
    if (p.type === 'toggle') return `<label class="setting-card setting-toggle">${copy}<input data-param="${p.id}" type="checkbox"${p.value ? ' checked' : ''}></label>`;
    if (p.type === 'select') return `<label class="setting-card">${copy}<select data-param="${p.id}">${p.options.map(([v, t]) => `<option value="${v}"${String(v) === String(p.value) ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
    if (p.log) return `<label class="setting-card">${copy}<div class="range"><output data-out="${p.id}"></output><input data-param="${p.id}" type="range" min="0" max="1000" step="1" value="${toPos(p, p.value)}"></div></label>`;
    return `<label class="setting-card">${copy}<div class="range"><output data-out="${p.id}"></output><input data-param="${p.id}" type="range" min="${p.min}" max="${p.max}" step="${p.step || 1}" value="${p.value}"></div></label>`;
  }
  const toPos = (p, v) => Math.round(Math.log(v / p.min) / Math.log(p.max / p.min) * 1000);
  const fromPos = (p, x) => { const v = p.min * Math.pow(p.max / p.min, x / 1000); return v >= 1000 ? Math.round(v / 10) * 10 : Math.round(v); };
  const fmtHz = v => (v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 1 : 2).replace(/\.?0+$/, '') + ' kHz' : Math.round(v) + ' Hz');

  function create(cfg) {
    const root = document.getElementById('lab');
    const params = cfg.params || [];
    const groups = [];
    params.forEach((p, i) => {
      const g = p.group || '';
      if (!groups.length || groups[groups.length - 1].name !== g) groups.push({ name: g, items: [] });
      groups[groups.length - 1].items.push({ p, i });
    });
    const paramsHTML = groups.map(g => `${g.name ? `<h3 class="param-group">${g.name}</h3>` : ''}<div class="settings">${g.items.map(({ p, i }) => paramHTML(p, i)).join('')}</div>`).join('');
    const metrics = cfg.metrics || [
      { id: 'lufsIn', label: 'Исходник · LUFS-I' }, { id: 'lufsOut', label: 'Результат · LUFS-I' },
      { id: 'lufsDelta', label: 'Изменение · LU' }, { id: 'peakOut', label: 'Пик результата · dBFS' }
    ];
    const hasFaq = !!document.getElementById('faq');

    root.innerHTML = `
      <section class="upload-panel" data-role="drop" aria-label="Загрузка трека">
        <input type="file" accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac" hidden data-role="file">
        <div class="upload-art" aria-hidden="true">↥</div>
        <div class="upload-copy"><span class="eyebrow">Шаг 01 / файл</span><h2>Брось трек сюда</h2>
          <p>Или выбери файл кнопкой. WAV, MP3, M4A, FLAC, OGG — всё, что умеет декодировать браузер.</p></div>
        <button class="add-btn" type="button" data-role="pick">+ Выбрать аудиофайл</button>
      </section>
      <section class="action-dock" aria-label="Управление">
        <div class="dock-label"><span class="dock-icon">⚡</span><div><strong>${cfg.dockTitle || 'Всё готово к запуску?'}</strong><small>${cfg.dockHint || 'Загрузи трек, настрой параметры и запусти обработку'}</small></div></div>
        <div class="actions">
          <button class="primary" type="button" data-role="process" disabled>${cfg.processLabel || '⚡ Обработать'}</button>
          <button class="secondary" type="button" data-role="download" disabled>↓ Скачать WAV</button>
          <button class="secondary dock-toggle" type="button" data-role="settings-toggle" aria-expanded="true">⚙ Настройки</button>
          ${hasFaq ? '<button class="secondary dock-toggle" type="button" data-role="faq-toggle" aria-expanded="false">Гид</button>' : ''}
        </div>
        <div class="dock-progress" role="status"><span data-role="status">Сначала загрузи трек</span><div class="progress" data-role="progress" hidden><div class="bar"></div></div></div>
      </section>
      <section class="settings-area surface" data-role="settings">
        <div class="section-header"><div><span class="eyebrow">${cfg.settingsEyebrow || 'Параметры'}</span><h2>${cfg.settingsTitle || 'Настройки'}</h2>
          ${cfg.settingsCopy ? `<p class="section-copy">${cfg.settingsCopy}</p>` : ''}</div>
          <button class="secondary small" type="button" data-role="defaults">Сбросить</button></div>
        ${cfg.presets ? `<div class="preset-strip">${cfg.presets.map(p => `<button class="preset-btn" type="button" data-preset="${p.id}">${p.label}</button>`).join('')}</div><div class="preset-note" data-role="preset-note"></div>` : ''}
        <div data-role="extra-before"></div>
        ${paramsHTML}
        <div data-role="extra-after"></div>
        ${cfg.autoProcess ? '<p class="auto-note">⟳ Изменения применяются автоматически — слушай результат прямо во время воспроизведения.</p>' : ''}
      </section>
      <section class="workspace surface" data-role="workspace" hidden>
        <div class="workspace-head"><div><span class="eyebrow">Загруженный файл</span><h2 data-role="filename">—</h2><p class="subtle" data-role="meta">—</p></div>
          <button class="secondary" type="button" data-role="reset">Другой трек</button></div>
        <div class="stats-grid">${metrics.map(m => `<div class="metric-card"><span>${m.label}</span><strong data-metric="${m.id}">—</strong></div>`).join('')}</div>
        <div data-role="extra-workspace"></div>
        <div class="plots">
          ${L.specFrameHTML('in', '01 / Исходник', '20 Hz – 20 kHz')}
          ${L.specFrameHTML('out', '02 / Результат', 'Спектр', true)}
          ${L.specFrameHTML('diff', '03 / Разница', 'Что изменилось', true)}
        </div>
        ${L.transportHTML([{ key: 'in', label: 'Исходник' }, { key: 'out', label: 'Результат', disabled: true }, { key: 'diff', label: 'Разница', disabled: true }])}
      </section>`;

    const $ = r => root.querySelector(`[data-role="${r}"]`);
    const state = { input: null, result: null, lufsIn: null, busy: false, preset: null, pending: false };
    const player = new L.Player();
    const transport = L.bindTransport(root, player);
    const frames = ['in', 'out', 'diff'].map(k => root.querySelector(`[data-spec="${k}"]`));
    L.attachTimeline(frames, player, r => transport.onRegion(r));
    const inputs = {};
    params.forEach(p => (inputs[p.id] = root.querySelector(`[data-param="${p.id}"]`)));

    /* ---- values ---- */
    function fmtVal(p, v) { return p.fmt ? p.fmt(+v) : p.log ? fmtHz(+v) : v + (p.unit || ''); }
    const readParam = p => (p.log ? fromPos(p, +inputs[p.id].value) : +inputs[p.id].value);
    function renderOutputs() { params.forEach(p => { const o = root.querySelector(`[data-out="${p.id}"]`); if (o) o.textContent = fmtVal(p, readParam(p)); }); }
    function values() {
      const v = {};
      params.forEach(p => { const e = inputs[p.id]; v[p.id] = p.type === 'toggle' ? e.checked : p.type === 'select' ? (isNaN(+e.value) ? e.value : +e.value) : readParam(p); });
      if (cfg.extraValues) Object.assign(v, cfg.extraValues());
      return v;
    }
    function setValues(v) {
      params.forEach(p => {
        if (v[p.id] == null) return;
        const e = inputs[p.id];
        if (p.type === 'toggle') e.checked = !!v[p.id]; else if (p.log) e.value = toPos(p, v[p.id]); else e.value = v[p.id];
      });
      renderOutputs();
    }
    function setPreset(id, keep) {
      const pr = cfg.presets && cfg.presets.find(p => p.id === id);
      if (!pr) return;
      state.preset = id;
      root.querySelectorAll('.preset-btn').forEach(b => b.classList.toggle('active', b.dataset.preset === id));
      $('preset-note').textContent = pr.note || '';
      if (!keep) { setValues(pr.values); cfg.onPreset && cfg.onPreset(pr); }
      const locked = !!pr.locked;
      params.forEach(p => { if (!p.alwaysOn) inputs[p.id].disabled = locked; });
      root.querySelectorAll('.settings').forEach(s => s.classList.toggle('locked', locked));
    }
    const storeKey = 'begartLab.' + cfg.key;
    function save() { try { localStorage.setItem(storeKey, JSON.stringify({ ts: Date.now(), preset: state.preset, values: values() })); } catch (e) { /* ignore */ } }
    function restore() {
      try {
        const s = JSON.parse(localStorage.getItem(storeKey) || 'null');
        if (!s || Date.now() - s.ts > YEAR) return false;
        if (s.preset) setPreset(s.preset, true);
        setValues(s.values || {});
        cfg.restoreExtra && cfg.restoreExtra(s.values || {});
        return true;
      } catch (e) { return false; }
    }
    function defaults() {
      if (cfg.presets) setPreset(cfg.defaultPreset || cfg.presets[0].id);
      else setValues(Object.fromEntries(params.map(p => [p.id, p.value])));
      cfg.resetExtra && cfg.resetExtra();
    }

    let autoTimer;
    function changed() {
      renderOutputs(); save();
      cfg.onChange && cfg.onChange(values(), api);
      if (cfg.autoProcess && state.input) { clearTimeout(autoTimer); autoTimer = setTimeout(run, 350); }
    }
    params.forEach(p => inputs[p.id].addEventListener('input', changed));
    root.querySelectorAll('.preset-btn').forEach(b => b.addEventListener('click', () => { setPreset(b.dataset.preset); changed(); }));
    $('defaults').addEventListener('click', () => { defaults(); changed(); L.toast('Настройки сброшены'); });

    /* ---- status ---- */
    function setStatus(text, p) {
      $('status').textContent = text;
      $('progress').hidden = p == null;
      if (p != null) $('progress').firstElementChild.style.width = Math.round(p * 100) + '%';
    }
    function setMetric(id, text, cls) { const e = root.querySelector(`[data-metric="${id}"]`); if (e) { e.textContent = text; e.className = cls || ''; } }

    /* ---- toggles ---- */
    $('settings-toggle').addEventListener('click', e => {
      const s = $('settings'), open = s.hidden; s.hidden = !open; e.currentTarget.setAttribute('aria-expanded', open);
      if (open) s.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    if (hasFaq) $('faq-toggle').addEventListener('click', e => {
      const f = document.getElementById('faq'), open = f.hidden; f.hidden = !open; e.currentTarget.setAttribute('aria-expanded', open);
      if (open) f.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    /* ---- loading ---- */
    L.bindDrop($('drop'), $('file'), files => load(files[0]), $('pick'));
    $('reset').addEventListener('click', () => $('file').click());
    async function load(file) {
      if (state.busy) return;
      player.stop(true);
      setStatus('Декодируем «' + file.name + '»…', 0.1);
      try {
        const inp = await L.decodeFile(file);
        state.input = inp; state.result = null; state.autoSwitched = false;
        state.lufsIn = D.lufs([inp.L, inp.R], inp.sampleRate);
        $('workspace').hidden = false;
        $('filename').textContent = inp.name;
        $('meta').textContent = L.metaLine(inp);
        root.querySelectorAll('[data-metric]').forEach(e => { e.textContent = '—'; e.className = ''; });
        setMetric('lufsIn', L.fmtDb(state.lufsIn));
        frames.slice(1).forEach(L.clearSpec);
        root.querySelectorAll('.tabs button').forEach(b => (b.disabled = b.dataset.track !== 'in'));
        player.setBuffers({ in: L.makeBuffer(inp.L, inp.R, inp.sampleRate) });
        transport.setTab('in');
        transport.enable(true);
        $('process').disabled = false; $('download').disabled = true;
        setStatus(cfg.loadedHint || 'Трек загружен. Настрой параметры и нажми «Обработать».');
        requestAnimationFrame(() => L.drawSpec(frames[0], inp.L, inp.R, inp.sampleRate));
        cfg.onLoad && cfg.onLoad(inp, api);
        if (cfg.autoProcess) run();
        $('workspace').scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (err) {
        console.error(err);
        setStatus('Не удалось прочитать файл. Попробуй WAV или MP3.');
      }
    }

    /* ---- processing ---- */
    async function run() {
      if (!state.input) return;
      if (state.busy) { state.pending = true; return; }
      state.busy = true; state.pending = false;
      $('process').disabled = true;
      const t0 = performance.now();
      try {
        setStatus('Обрабатываем…', 0);
        const inp = state.input, sr = inp.sampleRate;
        const res = await cfg.process(inp, values(), api);
        if (!res) throw new Error('нет результата');
        const dL = new Float32Array(res.L.length), dR = new Float32Array(res.L.length);
        const n = Math.min(res.L.length, inp.L.length);
        for (let i = 0; i < n; i++) { dL[i] = inp.L[i] - res.L[i]; dR[i] = inp.R[i] - res.R[i]; }
        state.result = res;
        player.setBuffers({ in: player.buffers.in, out: L.makeBuffer(res.L, res.R, sr), diff: L.makeBuffer(dL, dR, sr) }, true);
        root.querySelectorAll('.tabs button').forEach(b => (b.disabled = false));
        const lo = D.lufs([res.L, res.R], sr), d = lo - state.lufsIn;
        setMetric('lufsOut', L.fmtDb(lo));
        setMetric('lufsDelta', L.fmtSigned(d), d >= 0 ? 'pos' : 'neg');
        setMetric('peakOut', L.fmtDb(D.peakDb([res.L, res.R])));
        if (res.metrics) for (const [k, v] of Object.entries(res.metrics)) setMetric(k, v.text != null ? v.text : v, v.cls);
        L.drawSpec(frames[1], res.L, res.R, sr);
        L.drawSpec(frames[2], dL, dR, sr);
        if (!state.autoSwitched) { transport.setTab('out'); state.autoSwitched = true; }
        $('download').disabled = false;
        const secs = ((performance.now() - t0) / 1000).toFixed(1);
        setStatus((res.message ? res.message + ' · ' : '') + `Готово за ${secs} с. Сравни «Исходник», «Результат» и «Разницу».`);
        cfg.afterProcess && cfg.afterProcess(res, api);
      } catch (err) {
        console.error(err);
        setStatus('Ошибка обработки: ' + err.message);
      } finally {
        state.busy = false;
        $('process').disabled = false;
        if (state.pending) run();
      }
    }
    $('process').addEventListener('click', run);
    $('download').addEventListener('click', () => {
      if (!state.result) return;
      setStatus('Собираем WAV 24-bit…');
      setTimeout(() => {
        const name = L.baseName(state.input.name) + '_begart_' + (cfg.outName || cfg.key) + '.wav';
        L.downloadBlob(D.encodeWav24([state.result.L, state.result.R], state.input.sampleRate), name);
        setStatus('Файл сохранён: ' + name);
      }, 30);
    });

    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (!state.input) return;
        const sr = state.input.sampleRate;
        L.drawSpec(frames[0], state.input.L, state.input.R, sr);
        if (state.result) {
          L.drawSpec(frames[1], state.result.L, state.result.R, sr);
          const b = player.buffers.diff; if (b) L.drawSpec(frames[2], b.getChannelData(0), b.getChannelData(1), sr);
        }
        cfg.onResize && cfg.onResize(api);
      }, 250);
    });

    const api = {
      fmtHz, root, state, player, values, setValues, setStatus, setMetric, run, changed, save,
      progress: (p, label) => setStatus((label || 'Обработка') + ' · ' + Math.round(p * 100) + '%', p),
      slot: name => $('extra-' + name)
    };

    if (cfg.extra) cfg.extra(api);
    if (!restore()) defaults();
    renderOutputs();
    return api;
  }

  global.LabTool = { create };
})(window);
