/* Begart Audio Lab — shared shell, helpers and player */
(function (global) {
  'use strict';

  const TOOLS = [
    { id: 'master', path: '', name: 'Очистка и мастеринг', group: 'clean', desc: 'Щелчки, цифровой песок, бас, сатурация, компрессия' },
    { id: 'auto', path: 'auto-mastering/', name: 'Auto Mastering', group: 'start', desc: 'Готовый мастер по жанру в один клик' },
    { id: 'expander', path: 'spectral-expander/', name: 'Spectral Expander', group: 'clean', desc: 'Глушит шипение и шумовые хвосты по частотам' },
    { id: 'repair', path: 'track-repair/', name: 'Track Repair', group: 'clean', desc: 'Вырезать, заглушить, залатать фрагмент' },
    { id: 'eq', path: 'eq/', name: 'EQ Studio', group: 'tone', desc: 'Параметрический эквалайзер с кривой' },
    { id: 'dyneq', path: 'dynamic-eq/', name: 'Dynamic EQ + De-Esser', group: 'tone', desc: 'Резкие «с», тарелки и резонансы' },
    { id: 'match', path: 'match-eq/', name: 'Match EQ', group: 'tone', desc: 'Тональный баланс по референсу' },
    { id: 'multiband', path: 'multiband/', name: 'Multiband Dynamics', group: 'dyn', desc: 'Компрессия по четырём полосам' },
    { id: 'limiter', path: 'limiter/', name: 'Limiter + Loudness', group: 'dyn', desc: 'Громкость релиза, LUFS и true peak' },
    { id: 'stems', path: 'stem-studio/', name: 'Stem Studio', group: 'work', desc: 'Сведение стемов: громкость, панорама, соло' },
    { id: 'compare', path: 'compare/', name: 'A/B сравнение', group: 'work', desc: 'Слепое сравнение версий с выравниванием громкости' }
  ];
  const GROUPS = { start: 'Быстрый старт', clean: 'Очистка и ремонт', tone: 'Тембр и частоты', dyn: 'Динамика и громкость', work: 'Сведение и проверка' };

  // Fill in your own links to show the "support the project" card. Empty = hidden.
  const SUPPORT_LINKS = [];

  const body = document.body;
  const ROOT = body.dataset.root || './';
  const PAGE = body.dataset.page || '';

  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  const brandHTML = `<span class="brand-icon">B</span><span class="brand-copy"><strong>Begart</strong><small>AUDIO LAB</small></span>`;

  function renderHeader() {
    const h = document.querySelector('[data-shell-header]');
    if (!h) return;
    const items = TOOLS.map(t => `<a href="${ROOT}${t.path}index.html" class="${t.id === PAGE ? 'active' : ''}"><b>${t.name}</b><small>${t.desc}</small></a>`).join('');
    h.innerHTML = `
      <div class="topbar">
        <a class="brand" href="${ROOT}index.html">${brandHTML}</a>
        <button class="burger" type="button" aria-label="Меню" aria-expanded="false">☰</button>
        <nav class="nav">
          <a href="${ROOT}index.html" class="${PAGE === 'master' ? 'active' : ''}">Очистка</a>
          <a href="${ROOT}auto-mastering/index.html" class="${PAGE === 'auto' ? 'active' : ''}">Auto Mastering</a>
          <div class="nav-drop">
            <button type="button" class="nav-drop-btn ${TOOLS.some(t => t.id === PAGE && !['master', 'auto'].includes(PAGE)) ? 'active' : ''}" aria-expanded="false">Инструменты ▾</button>
            <div class="nav-menu">${items}</div>
          </div>
          <a href="${ROOT}services/index.html" class="${PAGE === 'services' ? 'active' : ''}">Все возможности</a>
        </nav>
      </div>`;
    const burger = h.querySelector('.burger'), nav = h.querySelector('.nav');
    burger.addEventListener('click', () => { const o = nav.classList.toggle('open'); burger.setAttribute('aria-expanded', o); });
    const dropBtn = h.querySelector('.nav-drop-btn'), drop = h.querySelector('.nav-drop');
    dropBtn.addEventListener('click', e => { e.stopPropagation(); const o = drop.classList.toggle('open'); dropBtn.setAttribute('aria-expanded', o); });
    document.addEventListener('click', e => { if (!drop.contains(e.target)) { drop.classList.remove('open'); dropBtn.setAttribute('aria-expanded', false); } });
  }

  function renderFooter() {
    const f = document.querySelector('[data-shell-footer]');
    if (f) {
      const cols = Object.entries(GROUPS).map(([g, title]) =>
        `<div><h4>${title}</h4>${TOOLS.filter(t => t.group === g).map(t => `<a href="${ROOT}${t.path}index.html">${t.name}</a>`).join('')}</div>`).join('');
      f.innerHTML = `
        <div class="footer-top">
          <div class="footer-brand"><a class="brand" href="${ROOT}index.html">${brandHTML}</a>
            <p>Бесплатные инструменты для звука. Вся обработка — на твоём устройстве, файлы никуда не загружаются.</p>
            <a class="footer-all" href="${ROOT}services/index.html">Все возможности ↗</a></div>
          <div class="footer-cols">${cols}</div>
        </div>
        <div class="footer-bottom"><span>© 2026 Begart Music</span><span>Без регистрации · без подписок · без серверной обработки</span></div>`;
    }
    const s = document.querySelector('[data-shell-support]');
    if (s) {
      if (!SUPPORT_LINKS.length) { s.remove(); return; }
      s.innerHTML = `<div><span class="eyebrow">Поддержать проект</span><h3>Бесплатно — сегодня и всегда</h3>
        <p>Если инструменты пригодились, загляни к нам — это лучшая поддержка.</p></div>
        <div class="support-links">${SUPPORT_LINKS.map(l => `<a class="secondary" href="${l.href}" target="_blank" rel="noopener">${l.label} ↗</a>`).join('')}</div>`;
    }
  }

  function hidePreloader() { const p = document.getElementById('preloader'); if (p) p.classList.add('done'); }
  window.addEventListener('load', () => setTimeout(hidePreloader, 300));
  setTimeout(hidePreloader, 3000);

  /* ---------- helpers ---------- */
  let actx = null;
  const getCtx = () => (actx || (actx = new (window.AudioContext || window.webkitAudioContext)()));
  const fmtTime = s => { s = Math.max(0, s || 0); return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
  const fmtDb = (v, d = 1) => (isFinite(v) ? v.toFixed(d).replace('-', '−') : '—');
  const fmtSigned = (v, d = 1) => (isFinite(v) ? (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d) : '—');

  let toastTimer;
  function toast(msg) {
    let t = document.querySelector('.toast');
    if (!t) { t = el('div', 'toast'); document.body.appendChild(t); }
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 2600);
  }

  async function decodeFile(file) {
    const buf = await getCtx().decodeAudioData(await file.arrayBuffer());
    const L = buf.getChannelData(0).slice();
    const R = buf.numberOfChannels > 1 ? buf.getChannelData(1).slice() : L.slice();
    return { L, R, sampleRate: buf.sampleRate, duration: buf.duration, channels: buf.numberOfChannels, name: file.name, size: file.size };
  }
  function makeBuffer(L, R, sr) {
    const b = getCtx().createBuffer(2, L.length, sr);
    b.copyToChannel(L, 0); b.copyToChannel(R, 1);
    return b;
  }
  function downloadBlob(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  function mono(L, R) { const m = new Float32Array(L.length); for (let i = 0; i < L.length; i++) m[i] = (L[i] + R[i]) * 0.5; return m; }
  function baseName(n) { return (n || 'track').replace(/\.[^.]+$/, ''); }
  function metaLine(inp) { return `${fmtTime(inp.duration)} · ${inp.sampleRate} Hz · ${inp.channels === 1 ? 'моно' : 'стерео'} · ${(inp.size / 1048576).toFixed(1)} МБ`; }

  /* Bind a drop zone + hidden file input. onFiles(FileList) */
  function bindDrop(zone, input, onFiles, button) {
    if (button) button.addEventListener('click', e => { e.stopPropagation(); input.click(); });
    zone.addEventListener('click', e => { if (e.target.closest('button, input, a, select, label')) return; input.click(); });
    input.addEventListener('change', e => { if (e.target.files.length) onFiles(e.target.files); e.target.value = ''; });
    ['dragenter', 'dragover'].forEach(ev => zone.addEventListener(ev, e => { e.preventDefault(); zone.classList.add('drag'); }));
    ['dragleave', 'drop'].forEach(ev => zone.addEventListener(ev, e => { e.preventDefault(); zone.classList.remove('drag'); }));
    zone.addEventListener('drop', e => { if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files); });
  }

  /* ---------- Player: several versions play in sync; gains switch instantly ---------- */
  class Player {
    constructor(onState) {
      this.buffers = {}; this.nodes = []; this.gains = {}; this.pans = {}; this.mix = {}; this.panVals = {};
      this.master = null; this.volume = 0.8; this.playing = false; this.offset = 0; this.startCtx = 0;
      this.track = null; this.region = null; this.loop = false; this.onState = onState || (() => {});
    }
    duration() { let d = 0; for (const b of Object.values(this.buffers)) d = Math.max(d, b.duration); return d; }
    setBuffers(b, keepPlaying) {
      const was = this.playing && keepPlaying;
      const pos = this.position();
      this.stop(true);
      this.buffers = b;
      this.offset = Math.min(pos, this.duration());
      if (!this.track || !b[this.track]) this.track = Object.keys(b)[0] || null;
      if (was) this.play();
    }
    gainFor(key) { return this.mix[key] != null ? this.mix[key] : (key === this.track ? 1 : 0); }
    position() {
      if (!this.playing) return this.offset;
      let p = this.offset + (getCtx().currentTime - this.startCtx);
      if (this.loop && this.region) { const { start, end } = this.region; if (p >= end) p = start + ((p - start) % (end - start)); }
      return p;
    }
    play() {
      const ctx = getCtx();
      if (ctx.state === 'suspended') ctx.resume();
      if (!Object.keys(this.buffers).length) return;
      if (!this.master) { this.master = ctx.createGain(); this.master.connect(ctx.destination); }
      this.master.gain.value = this.volume;
      if (this.loop && this.region && (this.offset < this.region.start || this.offset >= this.region.end)) this.offset = this.region.start;
      if (this.offset >= this.duration() - 0.01) this.offset = 0;
      this.nodes = [];
      for (const key of Object.keys(this.buffers)) {
        const src = ctx.createBufferSource();
        src.buffer = this.buffers[key];
        const g = ctx.createGain();
        g.gain.value = this.gainFor(key);
        let node = src.connect(g);
        if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = this.panVals[key] || 0; node = node.connect(p); this.pans[key] = p; }
        node.connect(this.master);
        if (this.loop && this.region) { src.loop = true; src.loopStart = this.region.start; src.loopEnd = this.region.end; }
        this.gains[key] = g;
        this.nodes.push(src);
      }
      const when = ctx.currentTime + 0.03;
      this.nodes.forEach(n => { if (this.offset < n.buffer.duration || n.loop) n.start(when, Math.min(this.offset, n.buffer.duration)); });
      this.startCtx = when;
      this.playing = true;
      this.onState(true);
    }
    stop(keepPos) {
      if (this.playing) {
        const p = this.position();
        this.nodes.forEach(n => { try { n.stop(); } catch (e) { /* not started */ } n.disconnect(); });
        this.nodes = [];
        this.offset = keepPos ? p : 0;
      }
      this.playing = false;
      this.onState(false);
    }
    toggle() { this.playing ? this.stop(true) : this.play(); }
    seek(t) { const was = this.playing; if (was) this.stop(true); this.offset = Math.max(0, Math.min(t, this.duration())); if (was) this.play(); }
    switchTo(key) {
      this.track = key;
      this.mix = {};
      this.applyGains();
    }
    setMix(map) { this.mix = map; this.applyGains(); }
    setPan(key, v) { this.panVals[key] = v; if (this.pans[key]) this.pans[key].pan.setTargetAtTime(v, getCtx().currentTime, 0.01); }
    applyGains() {
      if (!this.playing) return;
      const now = getCtx().currentTime;
      for (const [k, g] of Object.entries(this.gains)) g.gain.setTargetAtTime(this.gainFor(k), now, 0.006);
    }
    setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }
    setRegion(r) { this.region = r; if (!r) this.loop = false; if (this.playing) { this.stop(true); this.play(); } }
    setLoop(on) { this.loop = on; if (this.playing) { this.stop(true); this.play(); } }
  }

  /* ---------- Timeline: spectrogram frames with playhead, click-seek and drag-select ---------- */
  function attachTimeline(frames, player, onRegion) {
    const sels = frames.map(f => f.querySelector('.spec-selection'));
    const heads = frames.map(f => f.querySelector('.spec-playhead'));
    const show = r => {
      const dur = player.duration();
      sels.forEach(s => {
        if (!s) return;
        if (!r || !dur) { s.style.display = 'none'; return; }
        s.style.display = 'block';
        s.style.left = (r.start / dur * 100) + '%';
        s.style.width = ((r.end - r.start) / dur * 100) + '%';
      });
    };
    frames.forEach(frame => {
      const hit = frame.querySelector('.spec-hit');
      let startX = null, rect = null, moved = false;
      const toTime = x => Math.max(0, Math.min(1, (x - rect.left) / rect.width)) * player.duration();
      hit.addEventListener('pointerdown', e => { if (!player.duration()) return; rect = hit.getBoundingClientRect(); startX = e.clientX; moved = false; hit.setPointerCapture(e.pointerId); });
      hit.addEventListener('pointermove', e => {
        if (startX == null) return;
        if (Math.abs(e.clientX - startX) > 4) moved = true;
        if (moved) { const a = toTime(startX), b = toTime(e.clientX); show({ start: Math.min(a, b), end: Math.max(a, b) }); }
      });
      hit.addEventListener('pointerup', e => {
        if (startX == null) return;
        if (moved) { const a = toTime(startX), b = toTime(e.clientX); setRegion({ start: Math.min(a, b), end: Math.max(a, b) }); }
        else player.seek(toTime(e.clientX));
        startX = null;
      });
      hit.addEventListener('dblclick', () => setRegion(null));
    });
    function setRegion(r) {
      if (r && r.end - r.start < 0.05) r = null;
      player.setRegion(r);
      show(r);
      onRegion && onRegion(r);
    }
    function tickFrame() {
      const dur = player.duration();
      if (dur) {
        let p = player.position();
        if (player.playing && !player.loop && p >= dur) { player.stop(false); p = 0; }
        heads.forEach(h => h && (h.style.left = Math.min(100, p / dur * 100) + '%'));
      }
      requestAnimationFrame(tickFrame);
    }
    requestAnimationFrame(tickFrame);
    return { setRegion, refresh: () => show(player.region) };
  }

  /* Standard transport bound to a Player. Elements looked up inside root by data-role. */
  function bindTransport(root, player, opts) {
    opts = opts || {};
    const q = r => root.querySelector(`[data-role="${r}"]`);
    const play = q('play'), clock = q('clock'), seek = q('seek'), vol = q('volume'), loop = q('loop'), clear = q('clear-region'), cap = q('region-caption');
    player.onState = on => { if (play) play.textContent = on ? '❚❚' : '▶'; };
    play && play.addEventListener('click', () => player.toggle());
    vol && vol.addEventListener('input', e => player.setVolume(+e.target.value));
    seek && seek.addEventListener('input', e => player.seek(e.target.value / 1000 * player.duration()));
    loop && loop.addEventListener('change', e => player.setLoop(e.target.checked));
    root.querySelectorAll('.tabs button[data-track]').forEach(b => b.addEventListener('click', () => {
      root.querySelectorAll('.tabs button[data-track]').forEach(x => x.classList.toggle('active', x === b));
      player.switchTo(b.dataset.track);
      opts.onTrack && opts.onTrack(b.dataset.track);
    }));
    document.addEventListener('keydown', e => {
      if (e.code !== 'Space' || !player.duration() || /INPUT|TEXTAREA|SELECT|BUTTON/.test(document.activeElement.tagName)) return;
      e.preventDefault(); player.toggle();
    });
    function loopFrame() {
      const dur = player.duration();
      if (dur) {
        const p = player.position();
        if (seek && document.activeElement !== seek) seek.value = Math.round(p / dur * 1000);
        if (clock) clock.textContent = fmtTime(p) + ' / ' + fmtTime(dur);
      }
      requestAnimationFrame(loopFrame);
    }
    requestAnimationFrame(loopFrame);
    return {
      onRegion(r) {
        if (loop) { loop.disabled = !r; if (!r) loop.checked = false; }
        if (clear) clear.disabled = !r;
        if (cap) cap.textContent = r ? `Фрагмент ${fmtTime(r.start)} – ${fmtTime(r.end)} (${(r.end - r.start).toFixed(1)} с)` : 'Выдели фрагмент на спектрограмме мышью';
      },
      setTab(key) {
        root.querySelectorAll('.tabs button[data-track]').forEach(x => x.classList.toggle('active', x.dataset.track === key));
        player.switchTo(key);
      },
      enable(on) { [play, seek].forEach(x => x && (x.disabled = !on)); }
    };
  }

  function transportHTML(tabs) {
    return `<div class="transport-card">
      ${tabs ? `<div class="tabs">${tabs.map((t, i) => `<button type="button" data-track="${t.key}" class="${i === 0 ? 'active' : ''}" ${t.disabled ? 'disabled' : ''}>${t.label}</button>`).join('')}</div>` : ''}
      <div class="controls">
        <button class="play" data-role="play" type="button" disabled aria-label="Воспроизведение">▶</button>
        <span class="clock" data-role="clock">0:00 / 0:00</span>
        <input data-role="seek" type="range" min="0" max="1000" value="0" disabled aria-label="Позиция">
        <label class="vol">Громкость <input data-role="volume" type="range" min="0" max="1" step="0.01" value="0.8"></label>
      </div>
      <div class="loop-row">
        <label class="loop-check"><input data-role="loop" type="checkbox" disabled> <span>Зациклить выделенное</span></label>
        <span class="region-caption" data-role="region-caption">Выдели фрагмент на спектрограмме мышью</span>
        <button class="secondary small" data-role="clear-region" type="button" disabled>Снять выделение</button>
      </div>
      <p class="hint">Клик по спектрограмме — перемотка, перетаскивание — выделение, двойной клик — сброс. Версии переключаются на лету без потери позиции. Пробел — пауза.</p>
    </div>`;
  }
  function specFrameHTML(key, title, sub, empty) {
    return `<article class="plot-card"><div class="plothead"><span>${title}</span><span>${sub}</span></div>
      <div class="spec-frame" data-spec="${key}"><canvas></canvas>${empty ? '<div class="spec-empty">Появится после обработки</div>' : ''}<div class="spec-selection"></div><div class="spec-playhead"></div><div class="spec-hit"></div></div></article>`;
  }
  function drawSpec(frame, L, R, sr) {
    const c = frame.querySelector('canvas');
    global.BegartDSP.drawSpectrogram(c, mono(L, R), sr);
    const e = frame.querySelector('.spec-empty'); if (e) e.hidden = true;
  }
  function clearSpec(frame) {
    const c = frame.querySelector('canvas'); c.getContext('2d').clearRect(0, 0, c.width, c.height);
    const e = frame.querySelector('.spec-empty'); if (e) e.hidden = false;
  }

  renderHeader();
  renderFooter();

  global.Lab = {
    TOOLS, GROUPS, ROOT, PAGE, el, getCtx, fmtTime, fmtDb, fmtSigned, toast, decodeFile, makeBuffer, downloadBlob, mono, baseName, metaLine,
    bindDrop, Player, attachTimeline, bindTransport, transportHTML, specFrameHTML, drawSpec, clearSpec
  };
})(window);
