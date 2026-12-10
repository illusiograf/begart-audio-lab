(function () {
  'use strict';
  const D = window.BegartDSP, Lab = window.Lab;
  const root = document.getElementById('compare');
  const LETTERS = ['A', 'B', 'C', 'D'];

  root.innerHTML = `
    <section class="upload-panel" data-role="drop" aria-label="Загрузка версий">
      <input type="file" accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac" multiple hidden data-role="file">
      <div class="upload-art" aria-hidden="true">⇄</div>
      <div class="upload-copy"><span class="eyebrow">Шаг 01 / версии</span><h2>Брось 2–4 версии трека</h2><p>Можно сразу несколько файлов или добавлять по одному.</p></div>
      <button class="add-btn" type="button" data-role="pick">+ Добавить версии</button>
    </section>
    <section class="action-dock" aria-label="Управление">
      <div class="dock-label"><span class="dock-icon">⇄</span><div><strong>Слушай и выбирай</strong><small>Клавиши 1–4 переключают версии, пробел — пауза</small></div></div>
      <div class="actions">
        <label class="switch"><input type="checkbox" data-role="match" checked><span class="switch-track"></span><strong>Равная громкость</strong></label>
        <label class="switch"><input type="checkbox" data-role="blind"><span class="switch-track"></span><strong>Слепой тест</strong></label>
        <button class="secondary" type="button" data-role="reveal" hidden>Показать названия</button>
        <button class="secondary dock-toggle" type="button" data-role="faq-toggle" aria-expanded="false">Гид</button>
      </div>
      <div class="dock-progress" role="status"><span data-role="status">Добавь хотя бы две версии</span></div>
    </section>
    <section class="workspace surface" data-role="workspace" hidden>
      <div class="version-grid" data-role="grid"></div>
      <div class="plots">${Lab.specFrameHTML('cur', '01 / Выбранная версия', '—')}</div>
      ${Lab.transportHTML(null)}
    </section>`;

  const $ = r => root.querySelector(`[data-role="${r}"]`);
  const player = new Lab.Player();
  const transport = Lab.bindTransport(root, player);
  const frame = root.querySelector('[data-spec="cur"]');
  const timeline = Lab.attachTimeline([frame], player, r => transport.onRegion(r));
  const versions = [];
  let current = null, order = [], revealed = false, pick = null, uid = 0;
  const setStatus = t => ($('status').textContent = t);

  Lab.bindDrop($('drop'), $('file'), add, $('pick'));
  $('faq-toggle').addEventListener('click', e => { const f = document.getElementById('faq'), o = f.hidden; f.hidden = !o; e.currentTarget.setAttribute('aria-expanded', o); if (o) f.scrollIntoView({ behavior: 'smooth' }); });

  async function add(files) {
    const list = [...files].slice(0, 4 - versions.length);
    if (!list.length) { Lab.toast('Максимум 4 версии'); return; }
    for (const f of list) {
      setStatus('Декодируем «' + f.name + '»…');
      try {
        const inp = await Lab.decodeFile(f);
        versions.push({ id: 'v' + (++uid), name: inp.name, inp, lufs: D.lufs([inp.L, inp.R], inp.sampleRate), peak: D.peakDb([inp.L, inp.R]), buf: Lab.makeBuffer(inp.L, inp.R, inp.sampleRate) });
      } catch (e) { Lab.toast('Не удалось прочитать «' + f.name + '»'); }
    }
    shuffle();
    if (!current && versions.length) current = versions[0].id;
    rebuild();
    setStatus(versions.length < 2 ? 'Добавь ещё хотя бы одну версию' : 'Нажми ▶ и переключай версии кнопками или клавишами 1–' + versions.length);
  }
  function shuffle() { order = versions.map(v => v.id); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; } }
  const blind = () => $('blind').checked && !revealed;
  const shown = () => ($('blind').checked ? order.map(id => versions.find(v => v.id === id)) : versions);
  function adj(v) {
    if (!$('match').checked) return 0;
    const min = Math.min(...versions.map(x => x.lufs).filter(isFinite));
    return isFinite(v.lufs) && isFinite(min) ? min - v.lufs : 0;
  }
  function applyMix() { const m = {}; versions.forEach(v => (m[v.id] = v.id === current ? D.dbToLin(adj(v)) : 0)); player.setMix(m); }

  function rebuild() {
    $('workspace').hidden = !versions.length;
    if (!versions.length) { player.stop(false); player.setBuffers({}); return; }
    const bufs = {}; versions.forEach(v => (bufs[v.id] = v.buf));
    const m = {}; versions.forEach(v => (m[v.id] = v.id === current ? D.dbToLin(adj(v)) : 0));
    player.mix = m;
    player.setBuffers(bufs, true);
    transport.enable(true);
    renderGrid(); drawCurrent();
  }
  function renderGrid() {
    const list = shown();
    $('grid').innerHTML = list.map((v, i) => {
      const label = blind() ? 'Версия ' + (i + 1) : v.name;
      const a = adj(v);
      return `<div class="version-card${v.id === current ? ' active' : ''}${pick === v.id ? ' picked' : ''}" data-id="${v.id}" role="button" tabindex="0">
        <div class="version-top"><span class="version-key">${i + 1}</span><span class="version-letter">${blind() ? '?' : LETTERS[versions.indexOf(v)]}</span>
          <button type="button" class="mini del" data-act="del" aria-label="Убрать версию">×</button></div>
        <strong class="version-name">${label.replace(/</g, '&lt;')}</strong>
        <div class="version-meta">${blind() ? 'Громкость скрыта' : `${Lab.fmtDb(v.lufs)} LUFS · пик ${Lab.fmtDb(v.peak)} dB${a ? ` · ${Lab.fmtSigned(a)} dB` : ''}`}</div>
        <button type="button" class="mini apply" data-act="pick">${pick === v.id ? '★ Лучшая' : '☆ Выбрать лучшей'}</button>
      </div>`;
    }).join('');
    $('reveal').hidden = !$('blind').checked;
    $('reveal').textContent = revealed ? 'Новый слепой раунд' : 'Показать названия';
  }
  function drawCurrent() {
    const v = versions.find(x => x.id === current); if (!v) return;
    Lab.drawSpec(frame, v.inp.L, v.inp.R, v.inp.sampleRate);
    const i = shown().indexOf(v);
    root.querySelector('.plothead span:last-child').textContent = blind() ? 'Версия ' + (i + 1) : v.name;
    timeline.refresh();
  }
  function select(id) { current = id; applyMix(); renderGrid(); drawCurrent(); }

  $('grid').addEventListener('click', e => {
    const card = e.target.closest('.version-card'); if (!card) return;
    const id = card.dataset.id, act = e.target.dataset.act;
    if (act === 'del') {
      versions.splice(versions.findIndex(v => v.id === id), 1); order = order.filter(x => x !== id);
      if (current === id) current = versions[0] ? versions[0].id : null;
      if (pick === id) pick = null;
      rebuild(); return;
    }
    if (act === 'pick') { pick = id; renderGrid(); if (blind()) setStatus('Выбор сохранён. Нажми «Показать названия», чтобы узнать, что это.'); return; }
    select(id);
  });
  document.addEventListener('keydown', e => {
    const n = +e.key;
    if (!n || n > versions.length || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    select(shown()[n - 1].id);
  });
  $('match').addEventListener('change', () => { applyMix(); renderGrid(); });
  $('blind').addEventListener('change', () => { revealed = false; pick = null; shuffle(); renderGrid(); drawCurrent(); setStatus($('blind').checked ? 'Слепой режим: названия скрыты и перемешаны.' : 'Слепой режим выключен.'); });
  $('reveal').addEventListener('click', () => {
    if (revealed) { revealed = false; pick = null; shuffle(); renderGrid(); drawCurrent(); setStatus('Новый раунд: порядок перемешан.'); return; }
    revealed = true; renderGrid(); drawCurrent();
    const p = versions.find(v => v.id === pick);
    setStatus(p ? 'Твой выбор: «' + p.name + '»' : 'Названия открыты.');
  });
  window.addEventListener('resize', drawCurrent);
})();
