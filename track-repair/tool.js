(function () {
  'use strict';
  const D = window.BegartDSP, Lab = window.Lab;
  const root = document.getElementById('repair');

  root.innerHTML = `
    <section class="upload-panel" data-role="drop" aria-label="Загрузка трека">
      <input type="file" accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac" hidden data-role="file">
      <div class="upload-art" aria-hidden="true">↥</div>
      <div class="upload-copy"><span class="eyebrow">Шаг 01 / файл</span><h2>Брось трек сюда</h2><p>Или выбери файл кнопкой. WAV, MP3, M4A, FLAC, OGG.</p></div>
      <button class="add-btn" type="button" data-role="pick">+ Выбрать аудиофайл</button>
    </section>
    <section class="action-dock" aria-label="Управление">
      <div class="dock-label"><span class="dock-icon">✂</span><div><strong>Выдели фрагмент — выбери действие</strong><small>Перетащи мышью по спектрограмме, проверь выделение зацикленным воспроизведением</small></div></div>
      <div class="actions">
        <button class="secondary" type="button" data-role="undo" disabled>↶ Отменить</button>
        <button class="primary" type="button" data-role="download" disabled>↓ Скачать WAV</button>
        <button class="secondary dock-toggle" type="button" data-role="faq-toggle" aria-expanded="false">Гид</button>
      </div>
      <div class="dock-progress" role="status"><span data-role="status">Сначала загрузи трек</span></div>
    </section>
    <section class="workspace surface" data-role="workspace" hidden>
      <div class="workspace-head"><div><span class="eyebrow">Ремонт трека</span><h2 data-role="filename">—</h2><p class="subtle" data-role="meta">—</p></div>
        <div class="actions"><button class="secondary" type="button" data-role="revert">Вернуть оригинал</button><button class="secondary" type="button" data-role="reset">Другой трек</button></div></div>
      <div class="repair-tools">
        <button type="button" class="tool-btn" data-op="cut"><b>✂ Вырезать</b><small>Удалить с плавной склейкой</small></button>
        <button type="button" class="tool-btn" data-op="silence"><b>◌ Заглушить</b><small>Тишина с мягкими краями</small></button>
        <button type="button" class="tool-btn" data-op="heal"><b>✚ Залатать</b><small>Заменить звуком по соседству</small></button>
        <button type="button" class="tool-btn" data-op="declick"><b>⚡ Убрать щелчки</b><small>Только в выделенном</small></button>
        <button type="button" class="tool-btn" data-op="fadein"><b>◢ Фейд-ин</b><small>Плавное нарастание</small></button>
        <button type="button" class="tool-btn" data-op="fadeout"><b>◣ Фейд-аут</b><small>Плавное затухание</small></button>
        <div class="tool-btn tool-gain"><b>± Громкость</b><div><input type="number" data-role="gain" value="-6" min="-40" max="20" step="0.5" aria-label="Изменение громкости, dB"> dB <button type="button" class="mini apply" data-op="gain">Применить</button></div></div>
      </div>
      <div class="stats-grid">
        <div class="metric-card"><span>Длительность</span><strong data-role="dur">—</strong></div>
        <div class="metric-card"><span>Выделено</span><strong data-role="sel">—</strong></div>
        <div class="metric-card"><span>Правок</span><strong data-role="edits">0</strong></div>
        <div class="metric-card"><span>LUFS-I</span><strong data-role="lufs">—</strong></div>
      </div>
      <div class="plots">${Lab.specFrameHTML('work', '01 / Текущая версия', 'Выдели фрагмент мышью')}</div>
      ${Lab.transportHTML([{ key: 'work', label: 'Текущая версия' }, { key: 'orig', label: 'Оригинал' }])}
    </section>`;

  const $ = r => root.querySelector(`[data-role="${r}"]`);
  const player = new Lab.Player();
  const transport = Lab.bindTransport(root, player);
  const frame = root.querySelector('[data-spec="work"]');
  let region = null;
  const timeline = Lab.attachTimeline([frame], player, r => { region = r; transport.onRegion(r); updateInfo(); });
  const st = { orig: null, work: null, sr: 44100, name: '', history: [], edits: 0 };

  Lab.bindDrop($('drop'), $('file'), f => load(f[0]), $('pick'));
  $('reset').addEventListener('click', () => $('file').click());
  $('faq-toggle').addEventListener('click', e => { const f = document.getElementById('faq'), o = f.hidden; f.hidden = !o; e.currentTarget.setAttribute('aria-expanded', o); if (o) f.scrollIntoView({ behavior: 'smooth' }); });
  const setStatus = t => ($('status').textContent = t);

  async function load(file) {
    setStatus('Декодируем «' + file.name + '»…');
    try {
      const inp = await Lab.decodeFile(file);
      st.orig = { L: inp.L, R: inp.R }; st.work = { L: inp.L.slice(), R: inp.R.slice() };
      st.sr = inp.sampleRate; st.name = inp.name; st.history = []; st.edits = 0;
      $('workspace').hidden = false;
      $('filename').textContent = inp.name; $('meta').textContent = Lab.metaLine(inp);
      transport.enable(true);
      $('download').disabled = false;
      refresh(true);
      setStatus('Трек загружен. Выдели фрагмент на спектрограмме.');
      $('workspace').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) { console.error(e); setStatus('Не удалось прочитать файл.'); }
  }

  function refresh(newOrig) {
    const bufs = { work: Lab.makeBuffer(st.work.L, st.work.R, st.sr) };
    bufs.orig = newOrig || !player.buffers.orig ? Lab.makeBuffer(st.orig.L, st.orig.R, st.sr) : player.buffers.orig;
    player.setBuffers(bufs, true);
    Lab.drawSpec(frame, st.work.L, st.work.R, st.sr);
    timeline.refresh();
    $('undo').disabled = !st.history.length;
    $('edits').textContent = st.edits;
    $('lufs').textContent = Lab.fmtDb(D.lufs([st.work.L, st.work.R], st.sr));
    updateInfo();
  }
  function updateInfo() {
    if (!st.work) return;
    $('dur').textContent = Lab.fmtTime(st.work.L.length / st.sr) + ' (' + (st.work.L.length / st.sr).toFixed(2) + ' с)';
    $('sel').textContent = region ? (region.end - region.start).toFixed(2) + ' с' : '—';
    root.querySelectorAll('[data-op]').forEach(b => (b.disabled = !region));
  }

  const ramp = (t, curve) => (curve ? Math.sin(t * Math.PI / 2) : t);
  const OPS = {
    cut(L, R, s, e, sr) {
      const xf = Math.min(Math.round(0.015 * sr), s, e - s, L.length - e);
      const n = L.length - (e - s), oL = new Float32Array(n), oR = new Float32Array(n);
      oL.set(L.subarray(0, s - xf)); oR.set(R.subarray(0, s - xf));
      for (let j = 0; j < xf; j++) {
        const t = (j + 0.5) / xf, a = Math.cos(t * Math.PI / 2), b = Math.sin(t * Math.PI / 2);
        oL[s - xf + j] = L[s - xf + j] * a + L[e - xf + j] * b;
        oR[s - xf + j] = R[s - xf + j] * a + R[e - xf + j] * b;
      }
      oL.set(L.subarray(e), s); oR.set(R.subarray(e), s);
      return { L: oL, R: oR, cut: true };
    },
    silence(L, R, s, e, sr) {
      const f = Math.min(Math.round(0.005 * sr), Math.floor((e - s) / 2));
      for (let i = s; i < e; i++) {
        const g = i - s < f ? 1 - (i - s) / f : e - 1 - i < f ? 1 - (e - 1 - i) / f : 0;
        L[i] *= g; R[i] *= g;
      }
    },
    fadein(L, R, s, e) { for (let i = s; i < e; i++) { const g = ramp((i - s) / (e - s), true); L[i] *= g; R[i] *= g; } },
    fadeout(L, R, s, e) { for (let i = s; i < e; i++) { const g = ramp(1 - (i - s) / (e - s), true); L[i] *= g; R[i] *= g; } },
    gain(L, R, s, e, sr) {
      const k = D.dbToLin(+$('gain').value || 0), f = Math.min(Math.round(0.01 * sr), Math.floor((e - s) / 2));
      for (let i = s; i < e; i++) {
        const edge = Math.min(1, (i - s) / f, (e - 1 - i) / f);
        const g = 1 + (k - 1) * (f ? Math.max(0, edge) : 1);
        L[i] *= g; R[i] *= g;
      }
    },
    heal(L, R, s, e, sr) {
      const m = e - s;
      if (m > sr) throw new Error('залатать можно фрагмент до 1 секунды');
      const n = L.length, xf = Math.min(Math.round(0.004 * sr), Math.floor(m / 3));
      for (const ch of [L, R]) {
        const patch = new Float32Array(m);
        for (let j = 0; j < m; j++) {
          const t = (j + 0.5) / m;
          const pre = s - m + j >= 0 ? ch[s - m + j] : 0, post = e + j < n ? ch[e + j] : 0;
          patch[j] = pre * Math.cos(t * Math.PI / 2) + post * Math.sin(t * Math.PI / 2);
        }
        for (let j = 0; j < m; j++) {
          let w = 1;
          if (j < xf) w = j / xf; else if (m - 1 - j < xf) w = (m - 1 - j) / xf;
          ch[s + j] = ch[s + j] * (1 - w) + patch[j] * w;
        }
      }
    },
    declick(L, R, s, e) {
      const a = Math.max(0, s - 64), b = Math.min(L.length, e + 64);
      return { clicks: D.declick(L.subarray(a, b), true) + D.declick(R.subarray(a, b), true) };
    }
  };
  const NAMES = { cut: 'Фрагмент вырезан', silence: 'Фрагмент заглушён', fadein: 'Фейд-ин применён', fadeout: 'Фейд-аут применён', gain: 'Громкость изменена', heal: 'Фрагмент залатан', declick: 'Щелчки обработаны' };

  root.querySelectorAll('[data-op]').forEach(btn => btn.addEventListener('click', () => {
    if (!region || !st.work) return;
    const op = btn.dataset.op, s = Math.round(region.start * st.sr), e = Math.min(st.work.L.length, Math.round(region.end * st.sr));
    if (e - s < 8) return;
    st.history.push({ L: st.work.L.slice(), R: st.work.R.slice() });
    if (st.history.length > 20) st.history.shift();
    try {
      const res = OPS[op](st.work.L, st.work.R, s, e, st.sr);
      if (res && res.cut) { st.work = { L: res.L, R: res.R }; player.offset = region.start; timeline.setRegion(null); }
      st.edits++;
      refresh(false);
      setStatus(NAMES[op] + (res && res.clicks != null ? ': найдено ' + res.clicks : '') + '. Ctrl+Z — отменить.');
    } catch (err) {
      const prev = st.history.pop(); st.work = prev;
      setStatus('Не получилось: ' + err.message);
    }
  }));

  function undo() {
    if (!st.history.length) return;
    st.work = st.history.pop(); st.edits = Math.max(0, st.edits - 1);
    if (region && region.end > st.work.L.length / st.sr) timeline.setRegion(null);
    refresh(false); setStatus('Действие отменено.');
  }
  $('undo').addEventListener('click', undo);
  document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); undo(); } });
  $('revert').addEventListener('click', () => {
    if (!st.orig) return;
    st.history.push({ L: st.work.L.slice(), R: st.work.R.slice() });
    st.work = { L: st.orig.L.slice(), R: st.orig.R.slice() }; st.edits = 0;
    timeline.setRegion(null); refresh(false); setStatus('Возвращён оригинал. Можно отменить.');
  });
  $('download').addEventListener('click', () => {
    if (!st.work) return;
    const name = Lab.baseName(st.name) + '_begart_repaired.wav';
    Lab.downloadBlob(D.encodeWav24([st.work.L, st.work.R], st.sr), name);
    setStatus('Файл сохранён: ' + name);
  });
  window.addEventListener('resize', () => { if (st.work) { Lab.drawSpec(frame, st.work.L, st.work.R, st.sr); timeline.refresh(); } });
  updateInfo();
})();
