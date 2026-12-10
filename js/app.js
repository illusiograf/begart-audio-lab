/* Begart Audio Lab — UI */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const DSP = window.BegartDSP;
  const YEAR = 365 * 24 * 3600 * 1000;
  const LS_LAST = 'begartLab.last', LS_PRESETS = 'begartLab.presets';

  const PRESETS = {
    default: { declick: true, clean: 55, bass: 150, sat: 12, comp: 35, ceiling: -1, target: -12, note: 'Сбалансированный режим: умеренная очистка, немного тепла и мягкая компрессия.' },
    soft: { declick: true, clean: 25, bass: 120, sat: 5, comp: 18, ceiling: -1, target: -13, note: 'Деликатная обработка: минимум вмешательства, максимум живых деталей.' },
    clean: { declick: true, clean: 80, bass: 150, sat: 8, comp: 30, ceiling: -1, target: -12, note: 'Акцент на очистке: сильнее убирает песок и шершавость на верхах.' },
    dense: { declick: true, clean: 45, bass: 170, sat: 28, comp: 60, ceiling: -1, target: -10, note: 'Больше тела: сатурация и компрессия делают звук плотнее и ровнее.' },
    plus: { declick: true, clean: 50, bass: 150, sat: 12, comp: 35, ceiling: -1, target: -12, careful: true, note: 'Точное восстановление щелчков и бережная очистка с защитой атак. Регуляторы доступны.' },
    alternate: { declick: true, clean: 65, bass: 160, sat: 22, comp: 60, ceiling: -0.8, target: -9, locked: true, note: 'Интенсивный мастеринг: заметная очистка, плотность и громкость около −9 LUFS. Ручные регуляторы зафиксированы.' }
  };
  const ROUTE_CAPTIONS = {
    legacy: 'Работают пресеты и ручные регуляторы. Adaptive выключен.',
    adaptive: 'Работает только Adaptive Spectral Denoise. Пресеты, компрессия и лимитер пропускаются.',
    combined: 'Сначала Adaptive Spectral Denoise, затем выбранный пресет и регуляторы.'
  };

  const state = {
    preset: 'default',
    mode: 'legacy',
    adaptive: { profile: 'balanced', strength: 40, transients: 85 },
    file: null, input: null, result: null, lufsIn: null,
    processing: false
  };

  /* ---------- Settings UI ---------- */
  const ctrl = { declick: $('declick'), clean: $('clean'), bass: $('bass'), sat: $('sat'), comp: $('comp'), ceiling: $('ceiling') };
  const fmt = {
    clean: v => v + '%', sat: v => v + '%', comp: v => v + '%',
    bass: v => (+v === 0 ? 'Выкл' : v + ' Hz'),
    ceiling: v => (+v).toFixed(1).replace('-', '−') + ' dB'
  };
  function renderOutputs() {
    for (const k of ['clean', 'bass', 'sat', 'comp', 'ceiling']) $(k + 'Val').textContent = fmt[k](ctrl[k].value);
    $('adaptiveStrengthVal').textContent = $('adaptiveStrength').value + '%';
    $('adaptiveTransientsVal').textContent = $('adaptiveTransients').value + '%';
  }
  function currentSettings() {
    const p = PRESETS[state.preset] || PRESETS.default;
    if (p.locked) return { ...p };
    return {
      declick: ctrl.declick.checked, clean: +ctrl.clean.value, bass: +ctrl.bass.value, sat: +ctrl.sat.value,
      comp: +ctrl.comp.value, ceiling: +ctrl.ceiling.value, target: p.target, careful: !!p.careful
    };
  }
  function applyValues(v) {
    ctrl.declick.checked = !!v.declick;
    for (const k of ['clean', 'bass', 'sat', 'comp', 'ceiling']) if (v[k] != null) ctrl[k].value = v[k];
    renderOutputs();
  }
  function setPreset(name, keepValues) {
    if (!PRESETS[name]) name = 'default';
    state.preset = name;
    const p = PRESETS[name];
    document.querySelectorAll('.preset-btn').forEach(b => b.classList.toggle('active', b.dataset.preset === name));
    $('presetNote').textContent = p.note;
    if (!keepValues || p.locked) applyValues(p);
    const locked = !!p.locked;
    Object.values(ctrl).forEach(el => (el.disabled = locked));
    document.querySelector('.settings').classList.toggle('locked', locked);
  }
  function setMode(mode) {
    state.mode = mode;
    document.querySelectorAll('.route-option').forEach(b => {
      const on = b.dataset.mode === mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on);
    });
    $('routeCaption').textContent = ROUTE_CAPTIONS[mode];
    $('legacyControls').classList.toggle('is-off', mode === 'adaptive');
    const ad = mode !== 'legacy';
    $('adaptiveEnabled').checked = ad;
    $('adaptiveState').textContent = ad ? 'Включено' : 'Выключено';
    $('adaptiveFields').classList.toggle('is-disabled', !ad);
    ['adaptiveProfile', 'adaptiveStrength', 'adaptiveTransients'].forEach(id => ($(id).disabled = !ad));
  }
  function readAdaptive() {
    state.adaptive = { profile: $('adaptiveProfile').value, strength: +$('adaptiveStrength').value, transients: +$('adaptiveTransients').value };
  }
  function applyAdaptive(a) {
    if (!a) return;
    $('adaptiveProfile').value = a.profile || 'balanced';
    $('adaptiveStrength').value = a.strength != null ? a.strength : 40;
    $('adaptiveTransients').value = a.transients != null ? a.transients : 85;
    readAdaptive(); renderOutputs();
  }
  function snapshot() { readAdaptive(); return { preset: state.preset, mode: state.mode, values: currentSettings(), adaptive: { ...state.adaptive } }; }
  function restore(s) {
    setPreset(s.preset || 'default', true);
    if (!PRESETS[state.preset].locked && s.values) applyValues(s.values);
    applyAdaptive(s.adaptive);
    setMode(['legacy', 'adaptive', 'combined'].includes(s.mode) ? s.mode : 'legacy');
  }
  function saveLast() {
    try { localStorage.setItem(LS_LAST, JSON.stringify({ ts: Date.now(), data: snapshot() })); } catch (e) { /* storage unavailable */ }
  }

  document.querySelectorAll('.preset-btn').forEach(b => b.addEventListener('click', () => { setPreset(b.dataset.preset); saveLast(); }));
  document.querySelectorAll('.route-option').forEach(b => b.addEventListener('click', () => { setMode(b.dataset.mode); saveLast(); }));
  $('adaptiveEnabled').addEventListener('change', e => { setMode(e.target.checked ? 'combined' : 'legacy'); saveLast(); });
  Object.values(ctrl).forEach(el => el.addEventListener('input', () => { renderOutputs(); saveLast(); }));
  ['adaptiveProfile', 'adaptiveStrength', 'adaptiveTransients'].forEach(id => $(id).addEventListener('input', () => { readAdaptive(); renderOutputs(); saveLast(); }));
  $('defaults').addEventListener('click', () => { setPreset('default'); applyAdaptive({ profile: 'balanced', strength: 40, transients: 85 }); setMode('legacy'); saveLast(); toast('Настройки сброшены'); });

  function toggleSection(btn, id) {
    const el = $(id), open = el.hidden;
    el.hidden = !open;
    btn.setAttribute('aria-expanded', open);
    if (open) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('settingsToggle').addEventListener('click', e => toggleSection(e.currentTarget, 'settingsPanel'));
  $('faqToggle').addEventListener('click', e => toggleSection(e.currentTarget, 'faq'));

  /* ---------- Toast / status ---------- */
  let toastTimer;
  function toast(msg) {
    let t = document.querySelector('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 2600);
  }
  function setStatus(text, progress) {
    $('status').textContent = text;
    $('progress').hidden = progress == null;
    if (progress != null) $('bar').style.width = Math.round(progress * 100) + '%';
  }

  /* ---------- Audio context & loading ---------- */
  let actx = null;
  const getCtx = () => (actx || (actx = new (window.AudioContext || window.webkitAudioContext)()));

  const drop = $('drop');
  $('pick').addEventListener('click', e => { e.stopPropagation(); $('file').click(); });
  drop.addEventListener('click', () => $('file').click());
  $('file').addEventListener('change', e => { if (e.target.files[0]) loadFile(e.target.files[0]); e.target.value = ''; });
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('drag'); }));
  drop.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) loadFile(f); });

  const fmtTime = s => { s = Math.max(0, s || 0); return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
  const fmtDb = v => (isFinite(v) ? v.toFixed(1).replace('-', '−') : '—');

  async function loadFile(file) {
    if (state.processing) return;
    player.stop(true);
    setStatus('Декодируем «' + file.name + '»…', 0.1);
    try {
      const ctx = getCtx();
      const ab = await file.arrayBuffer();
      const buf = await ctx.decodeAudioData(ab);
      const L = buf.getChannelData(0).slice();
      const R = buf.numberOfChannels > 1 ? buf.getChannelData(1).slice() : L.slice();
      state.file = file;
      state.input = { L, R, sampleRate: buf.sampleRate, duration: buf.duration, channels: buf.numberOfChannels };
      state.result = null;
      state.lufsIn = DSP.lufs([L, R], buf.sampleRate);
      $('workspace').hidden = false;
      $('filename').textContent = file.name;
      $('metadata').textContent = `${fmtTime(buf.duration)} · ${buf.sampleRate} Hz · ${buf.numberOfChannels === 1 ? 'моно' : 'стерео'} · ${(file.size / 1048576).toFixed(1)} МБ`;
      $('lufsIn').textContent = fmtDb(state.lufsIn);
      ['lufsOut', 'lufsDelta', 'peakOut'].forEach(id => { $(id).textContent = '—'; $(id).className = ''; });
      document.querySelectorAll('.spec-empty').forEach(el => (el.hidden = false));
      ['specOut', 'specDiff'].forEach(id => { const c = $(id); c.getContext('2d').clearRect(0, 0, c.width, c.height); });
      player.setBuffers({ in: makeBuffer(L, R, buf.sampleRate) });
      setTrack('in');
      setRegion(null);
      $('process').disabled = false;
      $('download').disabled = true;
      $('play').disabled = false; $('seek').disabled = false;
      setStatus('Трек загружен. Нажми «Обработать трек».');
      requestAnimationFrame(() => drawSpec('specIn', L, R));
      $('workspace').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      console.error(err);
      setStatus('Не удалось прочитать файл. Попробуй другой формат (WAV или MP3).');
    }
  }

  function makeBuffer(L, R, sr) {
    const b = getCtx().createBuffer(2, L.length, sr);
    b.copyToChannel(L, 0); b.copyToChannel(R, 1);
    return b;
  }
  function drawSpec(id, L, R) {
    const mono = new Float32Array(L.length);
    for (let i = 0; i < L.length; i++) mono[i] = (L[i] + R[i]) * 0.5;
    DSP.drawSpectrogram($(id), mono, state.input.sampleRate);
  }

  /* ---------- Processing ---------- */
  $('process').addEventListener('click', async () => {
    if (!state.input || state.processing) return;
    state.processing = true;
    $('process').disabled = true; $('download').disabled = true;
    const wasPlaying = player.playing;
    const cfg = snapshot();
    const t0 = performance.now();
    try {
      setStatus('Обрабатываем…', 0);
      const res = await DSP.processTrack(state.input, { mode: cfg.mode, settings: cfg.values, adaptive: cfg.adaptive },
        (p, label) => setStatus((label || 'Обработка') + ' · ' + Math.round(p * 100) + '%', p));
      state.result = res;
      const sr = state.input.sampleRate;
      const pos = player.position();
      player.stop(true);
      player.setBuffers({ in: player.buffers.in, out: makeBuffer(res.L, res.R, sr), diff: makeBuffer(res.dL, res.dR, sr) });
      player.offset = pos;
      document.querySelectorAll('.tabs button').forEach(b => (b.disabled = false));
      $('lufsOut').textContent = fmtDb(res.lufsOut);
      const d = res.lufsOut - state.lufsIn;
      $('lufsDelta').textContent = isFinite(d) ? (d >= 0 ? '+' : '−') + Math.abs(d).toFixed(1) : '—';
      $('lufsDelta').className = d >= 0 ? 'pos' : 'neg';
      $('peakOut').textContent = fmtDb(res.peakOut);
      document.querySelectorAll('.spec-empty').forEach(el => (el.hidden = true));
      drawSpec('specOut', res.L, res.R);
      drawSpec('specDiff', res.dL, res.dR);
      setTrack('out');
      if (wasPlaying) player.play();
      $('download').disabled = false;
      const secs = ((performance.now() - t0) / 1000).toFixed(1);
      const clicks = res.clicks ? ` · щелчков исправлено: ${res.clicks}` : '';
      setStatus(`Готово за ${secs} с${clicks}. Сравни «Исходник», «Мастер» и «Разницу».`);
    } catch (err) {
      console.error(err);
      setStatus('Ошибка обработки: ' + err.message);
    } finally {
      state.processing = false;
      $('process').disabled = false;
    }
  });

  $('download').addEventListener('click', () => {
    if (!state.result) return;
    setStatus('Собираем WAV 24-bit…');
    setTimeout(() => {
      const blob = DSP.encodeWav24([state.result.L, state.result.R], state.input.sampleRate);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = state.file.name.replace(/\.[^.]+$/, '') + '_begart_master.wav';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      setStatus('Файл сохранён: ' + a.download);
    }, 30);
  });

  $('reset').addEventListener('click', () => { player.stop(true); $('file').click(); });

  /* ---------- Player: all versions run in sync, gains switch instantly ---------- */
  const player = {
    buffers: {}, nodes: [], gains: {}, master: null,
    playing: false, offset: 0, startCtx: 0, track: 'in', region: null, loop: false,
    duration() { return this.buffers.in ? this.buffers.in.duration : 0; },
    setBuffers(b) { this.buffers = b; },
    position() {
      if (!this.playing) return this.offset;
      let p = this.offset + (getCtx().currentTime - this.startCtx);
      if (this.loop && this.region) {
        const { start, end } = this.region;
        if (p >= end) p = start + ((p - start) % (end - start));
      }
      return p;
    },
    play() {
      const ctx = getCtx();
      if (ctx.state === 'suspended') ctx.resume();
      if (!this.master) { this.master = ctx.createGain(); this.master.connect(ctx.destination); }
      this.master.gain.value = +$('volume').value;
      if (this.loop && this.region && (this.offset < this.region.start || this.offset >= this.region.end)) this.offset = this.region.start;
      if (this.offset >= this.duration() - 0.01) this.offset = 0;
      this.nodes = [];
      for (const key of Object.keys(this.buffers)) {
        const src = ctx.createBufferSource();
        src.buffer = this.buffers[key];
        const g = ctx.createGain();
        g.gain.value = key === this.track ? 1 : 0;
        src.connect(g).connect(this.master);
        if (this.loop && this.region) { src.loop = true; src.loopStart = this.region.start; src.loopEnd = this.region.end; }
        this.gains[key] = g;
        this.nodes.push(src);
      }
      const when = ctx.currentTime + 0.03;
      this.nodes.forEach(n => n.start(when, this.offset));
      this.startCtx = when;
      this.playing = true;
      $('play').textContent = '❚❚';
    },
    stop(keepPos) {
      if (this.playing) {
        const p = this.position();
        this.nodes.forEach(n => { try { n.stop(); } catch (e) { /* already stopped */ } n.disconnect(); });
        this.nodes = [];
        this.offset = keepPos ? p : 0;
      }
      this.playing = false;
      $('play').textContent = '▶';
    },
    seek(t) {
      const was = this.playing;
      if (was) this.stop(true);
      this.offset = Math.max(0, Math.min(t, this.duration()));
      if (was) this.play();
    },
    switchTo(track) {
      this.track = track;
      if (!this.playing) return;
      const now = getCtx().currentTime;
      for (const [k, g] of Object.entries(this.gains)) g.gain.setTargetAtTime(k === track ? 1 : 0, now, 0.006);
    }
  };

  $('play').addEventListener('click', () => (player.playing ? player.stop(true) : player.play()));
  $('volume').addEventListener('input', e => { if (player.master) player.master.gain.value = +e.target.value; });
  $('seek').addEventListener('input', e => player.seek(e.target.value / 1000 * player.duration()));
  function setTrack(t) {
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.track === t));
    player.switchTo(t);
  }
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => setTrack(b.dataset.track)));
  document.addEventListener('keydown', e => {
    if (e.code !== 'Space' || !state.input || /INPUT|TEXTAREA|SELECT|BUTTON/.test(document.activeElement.tagName)) return;
    e.preventDefault();
    player.playing ? player.stop(true) : player.play();
  });

  /* ---------- Regions on spectrograms ---------- */
  function setRegion(r) {
    if (r && r.end - r.start < 0.05) r = null;
    player.region = r;
    const dur = player.duration();
    document.querySelectorAll('.spec-selection').forEach(el => {
      if (!r || !dur) { el.style.display = 'none'; return; }
      el.style.display = 'block';
      el.style.left = (r.start / dur * 100) + '%';
      el.style.width = ((r.end - r.start) / dur * 100) + '%';
    });
    $('loop').disabled = !r;
    $('clearRegion').disabled = !r;
    if (!r) { $('loop').checked = false; player.loop = false; }
    $('regionCaption').textContent = r ? `Фрагмент ${fmtTime(r.start)} – ${fmtTime(r.end)} (${(r.end - r.start).toFixed(1)} с)` : 'Выдели фрагмент на спектрограмме мышью';
    if (player.playing) { player.stop(true); player.play(); }
  }
  $('loop').addEventListener('change', e => { player.loop = e.target.checked; if (player.playing) { player.stop(true); player.play(); } });
  $('clearRegion').addEventListener('click', () => setRegion(null));

  document.querySelectorAll('.spec-hit').forEach(hit => {
    let startX = null, rect = null, moved = false;
    const toTime = x => Math.max(0, Math.min(1, (x - rect.left) / rect.width)) * player.duration();
    hit.addEventListener('pointerdown', e => {
      if (!state.input) return;
      rect = hit.getBoundingClientRect(); startX = e.clientX; moved = false;
      hit.setPointerCapture(e.pointerId);
    });
    hit.addEventListener('pointermove', e => {
      if (startX == null) return;
      if (Math.abs(e.clientX - startX) > 4) moved = true;
      if (moved) {
        const a = toTime(startX), b = toTime(e.clientX);
        const r = { start: Math.min(a, b), end: Math.max(a, b) };
        document.querySelectorAll('.spec-selection').forEach(el => {
          const dur = player.duration();
          el.style.display = 'block';
          el.style.left = (r.start / dur * 100) + '%';
          el.style.width = ((r.end - r.start) / dur * 100) + '%';
        });
      }
    });
    hit.addEventListener('pointerup', e => {
      if (startX == null) return;
      if (moved) {
        const a = toTime(startX), b = toTime(e.clientX);
        setRegion({ start: Math.min(a, b), end: Math.max(a, b) });
      } else {
        player.seek(toTime(e.clientX));
      }
      startX = null;
    });
    hit.addEventListener('dblclick', () => setRegion(null));
  });

  function frame() {
    const dur = player.duration();
    if (dur) {
      let p = player.position();
      if (player.playing && !player.loop && p >= dur) { player.stop(false); p = 0; }
      const pct = Math.min(100, p / dur * 100);
      document.querySelectorAll('.spec-playhead').forEach(el => (el.style.left = pct + '%'));
      if (document.activeElement !== $('seek')) $('seek').value = Math.round(p / dur * 1000);
      $('clock').textContent = fmtTime(p) + ' / ' + fmtTime(dur);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!state.input) return;
      drawSpec('specIn', state.input.L, state.input.R);
      if (state.result) { drawSpec('specOut', state.result.L, state.result.R); drawSpec('specDiff', state.result.dL, state.result.dR); }
    }, 250);
  });

  /* ---------- User presets (localStorage, 40 max, 1 year) ---------- */
  const PAGE = 6;
  let page = 0;
  function loadPresets() {
    try {
      const list = JSON.parse(localStorage.getItem(LS_PRESETS) || '[]');
      const now = Date.now();
      return Array.isArray(list) ? list.filter(p => p && p.name && now - (p.updated || 0) < YEAR) : [];
    } catch (e) { return []; }
  }
  function storePresets(list) {
    try { localStorage.setItem(LS_PRESETS, JSON.stringify(list)); return true; }
    catch (e) { $('presetLibraryStatus').textContent = 'Не удалось сохранить: хранилище браузера недоступно.'; return false; }
  }
  function renderPresets() {
    const all = loadPresets();
    const q = $('presetSearch').value.trim().toLowerCase();
    const list = all.filter(p => p.name.toLowerCase().includes(q)).sort((a, b) => b.updated - a.updated);
    $('presetCount').textContent = `Мои пресеты · ${all.length}/40`;
    const pages = Math.max(1, Math.ceil(list.length / PAGE));
    page = Math.min(page, pages - 1);
    const box = $('savedPresetList');
    box.innerHTML = '';
    if (!list.length) {
      const d = document.createElement('div');
      d.className = 'preset-empty';
      d.textContent = all.length ? 'Ничего не найдено' : 'Пока пусто. Настрой звук и сохрани первый пресет.';
      box.appendChild(d);
    }
    for (const p of list.slice(page * PAGE, page * PAGE + PAGE)) {
      const row = document.createElement('div');
      row.className = 'saved-preset';
      const info = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = p.name;
      const meta = document.createElement('small');
      const modeName = { legacy: 'Классическая', adaptive: 'Только Adaptive', combined: 'Оба вместе' }[p.data.mode] || '';
      meta.textContent = `${modeName} · обновлён ${new Date(p.updated).toLocaleDateString('ru-RU')}`;
      info.append(name, meta);
      const actions = document.createElement('div');
      actions.className = 'saved-preset-actions';
      const mk = (label, cls, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'mini ' + cls; b.textContent = label; b.onclick = fn; actions.appendChild(b); };
      mk('Применить', 'apply', () => { restore(p.data); saveLast(); toast('Пресет «' + p.name + '» применён'); });
      mk('JSON', '', () => exportPreset(p));
      mk('Удалить', 'del', () => { storePresets(loadPresets().filter(x => x.name !== p.name)); renderPresets(); toast('Пресет удалён'); });
      row.append(info, actions);
      box.appendChild(row);
    }
    $('presetPager').hidden = pages <= 1;
    $('presetPageText').textContent = `Страница ${page + 1} из ${pages}`;
    $('presetPrev').disabled = page === 0;
    $('presetNext').disabled = page >= pages - 1;
  }
  function upsertPreset(name, data) {
    const list = loadPresets();
    const i = list.findIndex(p => p.name.toLowerCase() === name.toLowerCase());
    if (i < 0 && list.length >= 40) { toast('Достигнут лимит в 40 пресетов'); return false; }
    const item = { name, data, updated: Date.now() };
    if (i >= 0) list[i] = item; else list.push(item);
    return storePresets(list);
  }
  function exportPreset(p) {
    const blob = new Blob([JSON.stringify({ app: 'begart-audio-lab', version: 1, name: p.name, data: p.data }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = p.name.replace(/[^\wа-яё -]+/gi, '_') + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  $('presetName').addEventListener('input', () => {
    const n = $('presetName').value.trim().toLowerCase();
    const exists = n && loadPresets().some(p => p.name.toLowerCase() === n);
    $('presetNameWarning').hidden = !exists;
    $('presetNameWarning').textContent = exists ? 'Пресет с таким названием уже есть — он будет перезаписан.' : '';
  });
  $('saveUserPreset').addEventListener('click', () => {
    const name = $('presetName').value.trim();
    if (!name) { toast('Введи название пресета'); $('presetName').focus(); return; }
    if (upsertPreset(name, snapshot())) {
      $('presetName').value = ''; $('presetNameWarning').hidden = true;
      renderPresets(); toast('Пресет «' + name + '» сохранён');
    }
  });
  $('importUserPreset').addEventListener('click', () => $('presetImportFile').click());
  $('presetImportFile').addEventListener('change', async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (!j || typeof j.name !== 'string' || !j.data || typeof j.data !== 'object') throw new Error('format');
      const d = j.data;
      const clean = {
        preset: PRESETS[d.preset] ? d.preset : 'default',
        mode: ['legacy', 'adaptive', 'combined'].includes(d.mode) ? d.mode : 'legacy',
        values: d.values && typeof d.values === 'object' ? {
          declick: !!d.values.declick, clean: +d.values.clean || 0, bass: +d.values.bass || 0, sat: +d.values.sat || 0,
          comp: +d.values.comp || 0, ceiling: Math.min(-0.3, Math.max(-3, +d.values.ceiling || -1))
        } : PRESETS.default,
        adaptive: d.adaptive && typeof d.adaptive === 'object' ? {
          profile: ['balanced', 'high', 'wide'].includes(d.adaptive.profile) ? d.adaptive.profile : 'balanced',
          strength: Math.min(100, Math.max(0, +d.adaptive.strength || 0)),
          transients: Math.min(100, Math.max(0, +d.adaptive.transients || 0))
        } : { profile: 'balanced', strength: 40, transients: 85 }
      };
      const name = j.name.slice(0, 48).trim() || 'Импорт';
      if (upsertPreset(name, clean)) { renderPresets(); toast('Импортирован пресет «' + name + '»'); }
    } catch (err) {
      toast('Не похоже на файл пресета Begart Audio Lab');
    }
  });
  $('presetSearch').addEventListener('input', () => { page = 0; renderPresets(); });
  $('presetPrev').addEventListener('click', () => { page--; renderPresets(); });
  $('presetNext').addEventListener('click', () => { page++; renderPresets(); });

  /* ---------- Init ---------- */
  setPreset('default');
  setMode('legacy');
  renderOutputs();
  try {
    const last = JSON.parse(localStorage.getItem(LS_LAST) || 'null');
    if (last && Date.now() - last.ts < YEAR && last.data) restore(last.data);
  } catch (e) { /* ignore */ }
  renderPresets();
})();
