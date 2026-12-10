(function () {
  'use strict';
  const D = window.BegartDSP, Lab = window.Lab;
  const root = document.getElementById('stems');
  const MAX = 12;

  root.innerHTML = `
    <section class="upload-panel" data-role="drop" aria-label="Загрузка стемов">
      <input type="file" accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac" multiple hidden data-role="file">
      <div class="upload-art" aria-hidden="true">≡</div>
      <div class="upload-copy"><span class="eyebrow">Шаг 01 / стемы</span><h2>Брось сюда все дорожки</h2><p>Можно сразу несколько файлов: вокал, бас, барабаны, инструменты. До ${MAX} стемов.</p></div>
      <button class="add-btn" type="button" data-role="pick">+ Добавить стемы</button>
    </section>
    <section class="action-dock" aria-label="Управление">
      <div class="dock-label"><span class="dock-icon">≡</span><div><strong>Сведи и сохрани</strong><small>Громкость и панорама меняются на лету, прямо во время воспроизведения</small></div></div>
      <div class="actions">
        <button class="primary" type="button" data-role="export" disabled>↓ Скачать микс WAV</button>
        <button class="secondary" type="button" data-role="resetmix" disabled>Сбросить микшер</button>
        <button class="secondary dock-toggle" type="button" data-role="faq-toggle" aria-expanded="false">Гид</button>
      </div>
      <div class="dock-progress" role="status"><span data-role="status">Добавь хотя бы один стем</span></div>
    </section>
    <section class="workspace surface" data-role="workspace" hidden>
      <div class="workspace-head"><div><span class="eyebrow">Микшер</span><h2 data-role="title">Стемы</h2><p class="subtle" data-role="meta">—</p></div>
        <div class="master-strip"><label>Мастер <input type="range" data-role="master" min="-24" max="6" step="0.5" value="0"> <output data-role="masterVal">0.0 dB</output></label>
          <label class="loop-check"><input type="checkbox" data-role="limiter" checked> Лимитер −1 dB на экспорте</label></div></div>
      <div class="stem-list" data-role="list"></div>
      <div class="plots">${Lab.specFrameHTML('mix', '01 / Микс', 'Все дорожки в нуле — обновляется при экспорте')}</div>
      ${Lab.transportHTML(null)}
    </section>`;

  const $ = r => root.querySelector(`[data-role="${r}"]`);
  const player = new Lab.Player();
  const transport = Lab.bindTransport(root, player);
  const frame = root.querySelector('[data-spec="mix"]');
  const timeline = Lab.attachTimeline([frame], player, r => transport.onRegion(r));
  const stems = [];
  let sr = 44100, uid = 0;
  const setStatus = t => ($('status').textContent = t);

  Lab.bindDrop($('drop'), $('file'), add, $('pick'));
  $('faq-toggle').addEventListener('click', e => { const f = document.getElementById('faq'), o = f.hidden; f.hidden = !o; e.currentTarget.setAttribute('aria-expanded', o); if (o) f.scrollIntoView({ behavior: 'smooth' }); });

  async function add(files) {
    const list = [...files].slice(0, MAX - stems.length);
    if (!list.length) { Lab.toast('Максимум ' + MAX + ' стемов'); return; }
    for (let i = 0; i < list.length; i++) {
      setStatus(`Декодируем ${i + 1} из ${list.length}: «${list[i].name}»…`);
      try {
        const inp = await Lab.decodeFile(list[i]);
        sr = inp.sampleRate;
        stems.push({ id: 's' + (++uid), name: Lab.baseName(inp.name), L: inp.L, R: inp.R, vol: 0, pan: 0, mute: false, solo: false, buf: Lab.makeBuffer(inp.L, inp.R, inp.sampleRate) });
      } catch (e) { Lab.toast('Не удалось прочитать «' + list[i].name + '»'); }
    }
    rebuild();
    setStatus(stems.length ? `Стемов: ${stems.length}. Нажми ▶ и настраивай микс на слух.` : 'Добавь хотя бы один стем');
  }

  function gains() {
    const anySolo = stems.some(s => s.solo), map = {};
    stems.forEach(s => (map[s.id] = s.mute || (anySolo && !s.solo) ? 0 : D.dbToLin(s.vol)));
    return map;
  }
  function applyMix() { player.setMix(gains()); stems.forEach(s => player.setPan(s.id, s.pan / 100)); }
  function rebuild() {
    $('workspace').hidden = !stems.length;
    $('export').disabled = !stems.length; $('resetmix').disabled = !stems.length;
    if (!stems.length) { player.stop(false); player.setBuffers({}); return; }
    const bufs = {}; stems.forEach(s => (bufs[s.id] = s.buf));
    player.mix = gains();
    stems.forEach(s => (player.panVals[s.id] = s.pan / 100));
    player.setBuffers(bufs, true);
    transport.enable(true);
    const dur = Math.max(...stems.map(s => s.L.length)) / sr;
    $('meta').textContent = `${stems.length} ${stems.length === 1 ? 'дорожка' : stems.length < 5 ? 'дорожки' : 'дорожек'} · ${Lab.fmtTime(dur)} · ${sr} Hz`;
    renderList();
    const m = mixdown(false);
    Lab.drawSpec(frame, m.L, m.R, sr);
    timeline.refresh();
  }
  function renderList() {
    $('list').innerHTML = stems.map((s, i) => `
      <div class="stem-row" data-id="${s.id}">
        <span class="stem-num">${i + 1}</span>
        <div class="stem-name" title="${s.name.replace(/"/g, '&quot;')}">${s.name.replace(/</g, '&lt;')}</div>
        <button type="button" class="stem-btn${s.mute ? ' on mute' : ''}" data-act="mute" title="Mute">M</button>
        <button type="button" class="stem-btn${s.solo ? ' on solo' : ''}" data-act="solo" title="Solo">S</button>
        <label class="stem-ctl">Громкость <input type="range" data-act="vol" min="-30" max="6" step="0.5" value="${s.vol}"><output>${fmtVol(s.vol)}</output></label>
        <label class="stem-ctl">Панорама <input type="range" data-act="pan" min="-100" max="100" step="1" value="${s.pan}"><output>${fmtPan(s.pan)}</output></label>
        <button type="button" class="stem-btn del" data-act="del" title="Убрать дорожку" aria-label="Убрать дорожку">×</button>
      </div>`).join('');
  }
  const fmtVol = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + ' dB';
  const fmtPan = v => (v === 0 ? 'Центр' : (v < 0 ? 'L ' : 'R ') + Math.abs(v));
  const find = el => stems.find(s => s.id === el.closest('.stem-row').dataset.id);

  $('list').addEventListener('input', e => {
    const act = e.target.dataset.act; if (!act) return;
    const s = find(e.target), v = +e.target.value;
    if (act === 'vol') { s.vol = v; e.target.nextElementSibling.textContent = fmtVol(v); }
    if (act === 'pan') { s.pan = v; e.target.nextElementSibling.textContent = fmtPan(v); }
    applyMix();
  });
  $('list').addEventListener('dblclick', e => {
    const act = e.target.dataset.act; if (act !== 'vol' && act !== 'pan') return;
    e.target.value = 0; e.target.dispatchEvent(new Event('input', { bubbles: true }));
  });
  $('list').addEventListener('click', e => {
    const act = e.target.dataset.act; if (!act || e.target.tagName !== 'BUTTON') return;
    const s = find(e.target);
    if (act === 'mute') s.mute = !s.mute;
    if (act === 'solo') s.solo = !s.solo;
    if (act === 'del') { stems.splice(stems.indexOf(s), 1); rebuild(); return; }
    e.target.classList.toggle('on'); e.target.classList.toggle(act);
    applyMix();
  });
  $('master').addEventListener('input', e => { const v = +e.target.value; $('masterVal').textContent = fmtVol(v); player.setVolume(0.8 * D.dbToLin(v)); });
  $('resetmix').addEventListener('click', () => { stems.forEach(s => { s.vol = 0; s.pan = 0; s.mute = false; s.solo = false; }); renderList(); applyMix(); });

  // Same panning law as the Web Audio StereoPannerNode, so the export matches what you hear.
  function mixdown(useSettings) {
    const n = Math.max(...stems.map(s => s.L.length)), L = new Float32Array(n), R = new Float32Array(n);
    const g = useSettings ? gains() : null;
    for (const s of stems) {
      const k = useSettings ? g[s.id] : 1; if (!k) continue;
      const p = useSettings ? s.pan / 100 : 0, x = p <= 0 ? p + 1 : p;
      const gl = Math.cos(x * Math.PI / 2), gr = Math.sin(x * Math.PI / 2);
      for (let i = 0; i < s.L.length; i++) {
        const l = s.L[i] * k, r = s.R[i] * k;
        if (p <= 0) { L[i] += l + r * gl; R[i] += r * gr; } else { L[i] += l * gl; R[i] += r + l * gr; }
      }
    }
    if (useSettings) { const m = D.dbToLin(+$('master').value); if (m !== 1) for (let i = 0; i < n; i++) { L[i] *= m; R[i] *= m; } }
    return { L, R };
  }
  $('export').addEventListener('click', () => {
    setStatus('Собираем микс…');
    setTimeout(() => {
      const m = mixdown(true);
      if ($('limiter').checked) D.limit(m.L, m.R, sr, -1, 100);
      else if (D.peakDb([m.L, m.R]) > 0) Lab.toast('Внимание: микс перегружен — включи лимитер или убавь мастер');
      Lab.drawSpec(frame, m.L, m.R, sr);
      root.querySelector('.plothead span:last-child').textContent = 'Последний экспорт';
      const name = 'begart_stem_mix.wav';
      Lab.downloadBlob(D.encodeWav24([m.L, m.R], sr), name);
      setStatus(`Микс сохранён: ${name} · ${Lab.fmtDb(D.lufs([m.L, m.R], sr))} LUFS · пик ${Lab.fmtDb(D.peakDb([m.L, m.R]))} dBFS`);
    }, 30);
  });
  window.addEventListener('resize', () => { if (stems.length) { const m = mixdown(false); Lab.drawSpec(frame, m.L, m.R, sr); timeline.refresh(); } });
})();
