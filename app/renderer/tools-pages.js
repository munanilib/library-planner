/* 도구: 타이머 · 랜덤 뽑기 · QR 코드 (도서관 수업·행사용) */
window.ToolPages = (() => {
  let ctx = null;
  const $ = s => document.querySelector(s);
  const ico = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const I = {
    play: ico('<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>'), pause: ico('<path d="M8 5v14M16 5v14"/>'),
    reset: ico('<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/>'), full: ico('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
    bell: ico('<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 21h4"/>'), dice: ico('<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.2" fill="currentColor"/><circle cx="15" cy="15" r="1.2" fill="currentColor"/><circle cx="15" cy="9" r="1.2" fill="currentColor"/><circle cx="9" cy="15" r="1.2" fill="currentColor"/>'),
    qr: ico('<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 14h2M14 18h2M18 18h2v2"/>'),
    save: ico('<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M5 19h14"/>'), copy: ico('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>')
  };
  const seg = (items, cur, attr) => `<div class="ui-seg" role="group">${items.map(([k, l]) => `<button type="button" ${attr}="${k}" class="${k === cur ? 'on' : ''}" aria-pressed="${k === cur}">${l}</button>`).join('')}</div>`;

  /* ---- 타이머 / 스톱워치: 다른 화면에 갔다 와도 계속 흘러가요 ---- */
  const T = { mode: 'down', total: 300, remain: 300, running: false, endAt: 0, upStart: 0, upBase: 0, done: false, sound: true };
  let tick = 0;
  const RING = 2 * Math.PI * 92;
  const fmt = sec => { sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(s).padStart(2, '0'); };
  const label = sec => { const m = Math.floor(sec / 60), s = sec % 60; return `${m ? m + '분' : ''}${s ? ' ' + s + '초' : ''}`.trim() || '0초'; };
  const current = () => T.mode === 'down' ? (T.running ? (T.endAt - Date.now()) / 1000 : T.remain) : (T.running ? T.upBase + (Date.now() - T.upStart) / 1000 : T.upBase);
  function beep() {
    if (!T.sound) return;
    try {
      const ac = new AudioContext();
      [0, 0.45, 0.9].forEach(t => { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = 880; o.connect(g); g.connect(ac.destination); g.gain.setValueAtTime(0.0001, ac.currentTime + t); g.gain.exponentialRampToValueAtTime(0.35, ac.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t + 0.35); o.start(ac.currentTime + t); o.stop(ac.currentTime + t + 0.4); });
      setTimeout(() => ac.close(), 1800);
    } catch {}
  }
  function loop() {
    clearInterval(tick);
    if (!T.running) return;
    tick = setInterval(() => {
      if (T.mode === 'down' && current() <= 0) { T.running = false; T.remain = 0; T.done = true; clearInterval(tick); beep(); ctx?.toast('⏰ 타이머가 끝났어요!'); }
      drawTime();
    }, 200);
  }
  function drawTime() {
    const el = $('#tmDisplay'); if (!el) return;
    const v = current();
    el.textContent = fmt(T.mode === 'down' ? Math.ceil(v) : Math.floor(v));
    $('#tmStage').classList.toggle('done', T.done);
    $('#tmStage').classList.toggle('warn', T.mode === 'down' && T.running && v <= 10);
    const p = T.mode === 'down' && T.total ? Math.max(0, Math.min(1, v / T.total)) : (T.running || T.upBase ? (v % 60) / 60 : 0);
    $('#tmArc').style.strokeDashoffset = String(RING * (1 - p));
    $('#tmSub').textContent = T.done ? '끝났어요!' : T.mode === 'down' ? `${label(T.total)} 타이머${T.running ? '' : (T.remain < T.total ? ' · 멈춤' : '')}` : (T.running ? '재는 중' : (T.upBase ? '멈춤' : '스톱워치'));
    const go = $('#tmGo'); if (go) { go.innerHTML = (T.running ? I.pause : I.play) + `<span>${T.running ? '멈추기' : (T.done || (T.mode === 'down' && T.remain === T.total) || (T.mode === 'up' && !T.upBase) ? '시작' : '계속')}</span>`; go.classList.toggle('running', T.running); }
    document.querySelectorAll('[data-tm-set]').forEach(b => b.classList.toggle('on', T.mode === 'down' && Number(b.dataset.tmSet) === T.total));
  }
  function timerHtml() {
    return `<div class="tl">
      <div class="tl-top">${seg([['down', '타이머'], ['up', '스톱워치']], T.mode, 'data-tm-mode')}</div>
      <div class="tm-stage" id="tmStage">
        <div class="tm-ring"><svg viewBox="0 0 200 200" aria-hidden="true"><circle class="tm-track" cx="100" cy="100" r="92"/><circle class="tm-arc" id="tmArc" cx="100" cy="100" r="92" stroke-dasharray="${RING}" stroke-dashoffset="0"/></svg>
          <div class="tm-center"><div class="tm-display" id="tmDisplay">00:00</div><small class="tm-sub" id="tmSub"></small></div></div>
      </div>
      ${T.mode === 'down' ? `<div class="tm-presets">${[1, 3, 5, 10, 15, 20, 30].map(m => `<button type="button" class="ui-chip" data-tm-set="${m * 60}">${m}분</button>`).join('')}</div>
      <form class="tm-custom" id="tmCustom"><span>직접</span><input class="ui-input" type="number" name="m" min="0" max="180" placeholder="0" aria-label="분"><b>분</b><input class="ui-input" type="number" name="s" min="0" max="59" placeholder="0" aria-label="초"><b>초</b><button class="ui-chip">맞추기</button></form>` : '<div class="tm-presets tm-presets-empty"></div>'}
      <div class="tm-actions">
        <button type="button" class="ui-round" id="tmReset" title="처음으로" aria-label="처음으로">${I.reset}</button>
        <button type="button" class="tm-go" id="tmGo">${I.play}<span>시작</span></button>
        <button type="button" class="ui-round" id="tmBig" title="크게 보기 (Esc로 돌아와요)" aria-label="크게 보기">${I.full}</button>
      </div>
      <label class="ui-switch"><input type="checkbox" id="tmSound" ${T.sound ? 'checked' : ''}><i></i>${I.bell}<span>끝나면 소리</span></label>
    </div>`;
  }
  function wireTimer() {
    document.querySelectorAll('[data-tm-mode]').forEach(b => b.onclick = () => { if (T.running) return ctx.toast('먼저 멈춘 뒤 바꿔 주세요.', true); T.mode = b.dataset.tmMode; T.done = false; render(ctx); });
    document.querySelectorAll('[data-tm-set]').forEach(b => b.onclick = () => { T.running = false; T.total = T.remain = Number(b.dataset.tmSet); T.done = false; loop(); drawTime(); });
    const custom = $('#tmCustom'); if (custom) custom.onsubmit = e => { e.preventDefault(); const sec = (Number(custom.m.value) || 0) * 60 + (Number(custom.s.value) || 0); if (sec < 1) return ctx.toast('시간을 적어 주세요.', true); T.running = false; T.total = T.remain = Math.min(sec, 180 * 60); T.done = false; loop(); drawTime(); };
    $('#tmGo').onclick = () => {
      if (T.running) { if (T.mode === 'down') T.remain = Math.max(0, current()); else T.upBase = current(); T.running = false; }
      else {
        if (T.mode === 'down') { if (T.done || T.remain <= 0) T.remain = T.total; T.endAt = Date.now() + T.remain * 1000; }
        else T.upStart = Date.now();
        T.running = true; T.done = false;
      }
      loop(); drawTime();
    };
    $('#tmReset').onclick = () => { T.running = false; T.done = false; T.remain = T.total; T.upBase = 0; loop(); drawTime(); };
    $('#tmBig').onclick = () => $('#tmStage').requestFullscreen?.().catch(() => {});
    $('#tmSound').onchange = e => { T.sound = e.target.checked; };
    drawTime(); loop();
  }

  /* ---- 랜덤 뽑기 ---- */
  const D = { from: 1, to: 30, count: 1, useNames: true, remove: true, history: [], picked: [] };
  try { Object.assign(D, JSON.parse(localStorage.getItem('toolDraw') || '{}')); } catch {}
  const names = () => String(localStorage.getItem('toolDrawNames') || '').split(/[\n,]/).map(s => s.trim()).filter(Boolean);
  const saveDraw = () => { try { localStorage.setItem('toolDraw', JSON.stringify({ from: D.from, to: D.to, count: D.count, useNames: D.useNames, remove: D.remove, history: D.history.slice(-200) })); } catch {} };
  const allCands = () => D.useNames ? names() : Array.from({ length: Math.max(0, D.to - D.from + 1) }, (_, i) => String(D.from + i));
  const pool = () => { const all = allCands(); return D.remove ? all.filter(x => !D.history.includes(x)) : all; };
  function drawHtml() {
    const esc = ctx.esc;
    return `<div class="dr">
      <section class="dr-panel">
        <h3>누구를 뽑을까요?</h3>
        ${seg([['names', '이름 목록'], ['nums', '번호']], D.useNames ? 'names' : 'nums', 'data-dr-src')}
        ${D.useNames ? `<label class="ui-field"><span>이름 <small>한 줄에 하나, 또는 쉼표로</small><em class="ui-badge" id="drCount">${names().length}명</em></span><textarea class="ui-input" id="drNames" rows="8" placeholder="김도서&#10;이책방&#10;박독서">${esc(localStorage.getItem('toolDrawNames') || '')}</textarea></label>`
          : `<div class="dr-range"><label class="ui-field"><span>처음 번호</span><input class="ui-input" type="number" id="drFrom" value="${D.from}" min="0" max="9999"></label><span class="dr-dash">~</span><label class="ui-field"><span>끝 번호</span><input class="ui-input" type="number" id="drTo" value="${D.to}" min="1" max="9999"></label></div>`}
        <div class="ui-field"><span>한 번에 뽑을 수</span><div class="ui-stepper"><button type="button" data-dr-step="-1" aria-label="하나 줄이기">−</button><input class="ui-input" type="number" id="drN" value="${D.count}" min="1" max="50" aria-label="한 번에 뽑을 수"><button type="button" data-dr-step="1" aria-label="하나 늘리기">＋</button></div></div>
        <label class="ui-switch"><input type="checkbox" id="drRemove" ${D.remove ? 'checked' : ''}><i></i><span>뽑힌 사람은 다시 안 뽑기</span></label>
      </section>
      <section class="dr-main">
        <div class="dr-stage" id="drStage"><span class="ui-badge dr-left" id="drLeft"></span>
          <div class="dr-result" id="drResult">${D.picked.length ? D.picked.map(x => `<span class="dr-name">${esc(x)}</span>`).join('') : `<div class="dr-empty">${I.dice}<p>뽑기를 누르면 여기에 나와요</p></div>`}</div>
        </div>
        <div class="dr-actions"><button type="button" class="ui-round" id="drReset" title="처음부터 다시" aria-label="처음부터 다시">${I.reset}</button><button type="button" class="tm-go" id="drGo">${I.dice}<span>뽑기</span></button><button type="button" class="ui-round" id="drBig" title="크게 보기" aria-label="크게 보기">${I.full}</button></div>
        <div class="dr-history" id="drHistory"></div>
      </section>
    </div>`;
  }
  function wireDraw() {
    const esc = ctx.esc;
    const left = () => {
      const p = pool(), all = allCands();
      $('#drLeft').textContent = all.length ? `남은 후보 ${p.length}명 / ${all.length}명` : (D.useNames ? '이름을 먼저 적어 주세요' : '번호 범위를 확인해 주세요');
      const c = $('#drCount'); if (c) c.textContent = `${names().length}명`;
      $('#drHistory').innerHTML = D.history.length ? `<span class="dr-h-label">뽑힌 순서</span>${D.history.map((x, i) => `<span class="ui-chip static"><b>${i + 1}</b>${esc(x)}</span>`).join('')}` : '';
    };
    document.querySelectorAll('[data-dr-src]').forEach(b => b.onclick = () => { D.useNames = b.dataset.drSrc === 'names'; saveDraw(); render(ctx); });
    const ta = $('#drNames'); if (ta) ta.oninput = () => { localStorage.setItem('toolDrawNames', ta.value); left(); };
    const num = (id, key, lo, hi) => { const el = $(id); if (el) el.onchange = () => { D[key] = Math.min(hi, Math.max(lo, Math.round(Number(el.value) || lo))); el.value = D[key]; saveDraw(); left(); }; };
    num('#drFrom', 'from', 0, 9999); num('#drTo', 'to', 1, 9999); num('#drN', 'count', 1, 50);
    document.querySelectorAll('[data-dr-step]').forEach(b => b.onclick = () => { D.count = Math.min(50, Math.max(1, D.count + Number(b.dataset.drStep))); $('#drN').value = D.count; saveDraw(); });
    $('#drRemove').onchange = e => { D.remove = e.target.checked; saveDraw(); left(); };
    $('#drReset').onclick = () => { D.history = []; D.picked = []; saveDraw(); render(ctx); };
    $('#drBig').onclick = () => $('#drStage').requestFullscreen?.().catch(() => {});
    $('#drGo').onclick = () => {
      const p = pool();
      if (!p.length) { ctx.toast(D.useNames && !names().length ? '이름을 먼저 적어 주세요.' : '남은 후보가 없어요. 처음부터 다시를 눌러 주세요.', true); return; }
      const n = Math.min(D.count, p.length), box = $('#drResult'), btn = $('#drGo');
      const pick = [], bag = [...p];
      for (let i = 0; i < n; i++) { const a = new Uint32Array(1); crypto.getRandomValues(a); pick.push(bag.splice(a[0] % bag.length, 1)[0]); }
      btn.disabled = true; box.classList.add('rolling');
      const steps = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 14;
      let k = 0;
      const spin = () => {
        if (k++ < steps) { box.innerHTML = Array.from({ length: n }, () => `<span class="dr-name">${esc(p[Math.floor(Math.random() * p.length)])}</span>`).join(''); setTimeout(spin, 50 + k * 9); return; }
        box.classList.remove('rolling'); box.innerHTML = pick.map(x => `<span class="dr-name pop">${esc(x)}</span>`).join('');
        D.picked = pick; D.history.push(...pick); saveDraw(); btn.disabled = false; left();
      };
      spin();
    };
    left();
  }

  /* ---- QR 코드: 적는 대로 바로 미리보기 ---- */
  let qrText = '', qrName = '', qrTimer = 0;
  function qrHtml() {
    const esc = ctx.esc;
    return `<div class="qr">
      <section class="qr-form">
        <label class="ui-field"><span>QR에 넣을 주소나 글</span><textarea class="ui-input" id="qrText" rows="4" maxlength="1200" placeholder="예: https://forms.gle/… (신청 폼, 도서관 홈페이지, 행사 안내)">${esc(qrText)}</textarea></label>
        <div class="qr-links" id="qrLinks"></div>
        <label class="ui-field"><span>저장할 파일 이름</span><input class="ui-input" id="qrName" maxlength="60" value="${esc(qrName)}" placeholder="예: 독서행사-신청"></label>
        <div class="qr-actions"><button type="button" class="primary qr-btn" id="qrSave" disabled>${I.save}<span>PNG로 저장</span></button><button type="button" class="ghost qr-btn" id="qrCopy" disabled>${I.copy}<span>이미지 복사</span></button></div>
        <p class="ui-note">홍보물·포스터에 붙일 수 있게 큰 PNG(768px)로 저장해요. 인터넷에 보내지 않고 이 PC에서 만들어요.</p>
      </section>
      <section class="qr-preview"><div class="qr-out" id="qrOut"><div class="qr-empty">${I.qr}<p>주소를 적으면<br>여기에 바로 QR이 생겨요</p></div></div><p class="qr-caption" id="qrCaption"></p></section>
    </div>`;
  }
  async function wireQr() {
    const { api, guard, toast, esc } = ctx;
    const make = async () => {
      qrText = $('#qrText').value.trim();
      const out = $('#qrOut'); if (!out) return;
      if (!qrText) { out.innerHTML = `<div class="qr-empty">${I.qr}<p>주소를 적으면<br>여기에 바로 QR이 생겨요</p></div>`; $('#qrCaption').textContent = ''; $('#qrSave').disabled = $('#qrCopy').disabled = true; return; }
      const svg = await guard(() => api.qrSvg(qrText)); if (!svg || !$('#qrOut')) return;
      out.innerHTML = svg; out.classList.add('has');
      $('#qrCaption').textContent = qrText.length > 60 ? qrText.slice(0, 60) + '…' : qrText;
      $('#qrSave').disabled = $('#qrCopy').disabled = false;
    };
    $('#qrText').oninput = e => { qrText = e.target.value; clearTimeout(qrTimer); qrTimer = setTimeout(make, 350); };
    $('#qrName').oninput = e => { qrName = e.target.value; };
    $('#qrSave').onclick = async () => { const f = await guard(() => api.qrSave(qrText, qrName || 'QR코드')); if (f) toast('저장했어요: ' + f); };
    $('#qrCopy').onclick = async () => { if (await guard(() => api.qrCopy(qrText))) toast('QR 이미지를 복사했어요. 한글·PPT에 붙여 넣으세요.'); };
    if (qrText) make();
    const links = (await guard(() => api.listLinks())) || [];
    const box = $('#qrLinks');
    if (box && links.length) {
      box.innerHTML = `<span class="qr-links-label">외부 웹앱에서 고르기</span>${links.slice(0, 12).map((l, i) => `<button type="button" class="ui-chip" data-qr-link="${i}">${esc(l.icon || '🔗')} ${esc(l.name)}</button>`).join('')}`;
      box.querySelectorAll('[data-qr-link]').forEach(b => b.onclick = () => { const l = links[Number(b.dataset.qrLink)]; $('#qrText').value = qrText = l.url; $('#qrName').value = qrName = l.name; make(); });
    }
  }

  function render(c) {
    ctx = c;
    const section = ['타이머', '랜덤 뽑기', 'QR 코드'].includes(c.section) ? c.section : '타이머';
    const view = document.querySelector('#view');
    view.innerHTML = `<article class="card tool-card">${section === '타이머' ? timerHtml() : section === '랜덤 뽑기' ? drawHtml() : qrHtml()}</article>`;
    if (section === '타이머') wireTimer(); else if (section === '랜덤 뽑기') wireDraw(); else wireQr();
  }
  return { render };
})();
