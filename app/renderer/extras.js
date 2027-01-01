/* 0.4.15에서 더한 기능: 위젯·아이콘 설정, PIN 잠금, NEIS 학사일정 설정, 변동 시간표
   app.js 다음에 불러와요. app.js의 state·route·esc·toast·guard·askConfirm·askText를 그대로 써요. */
window.Extras = (() => {
  const api = window.planner;
  let lock = null;
  const ITEM_LABELS = { classes: '오늘 시간표', today: '할 일·일정', meal: '급식', memo: '메모', alarms: '다음 알람' };
  const LAYOUT_LABELS = { single: '단일 (탭으로 넘기기)', horizontal: '가로로 나란히', vertical: '세로로 쌓기', quad: '4분할' };
  const BUBBLE_LABELS = { morning: '아침 브리핑 (첫 수업 30분 전)', class: '수업 5분 전', meal: '점심 메뉴', due: '남은 할 일 (15:30)', alarm: '알람', training: '연수 (한 달 전 · 당일)', deadline: '공문·제출 마감 (미리 · 당일 · 지나면)' };
  const opt = (map, cur) => Object.entries(map).map(([k, l]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(l)}</option>`).join('');

  /* ---- PIN 잠금 ---- */
  const pinFormHtml = (title, sub = '') => `<form class="lock-box" autocomplete="off"><div class="lock-ico" aria-hidden="true">🔒</div><h2>${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}<input type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" placeholder="PIN" aria-label="PIN"><button class="primary">열기</button><p class="lock-err" role="alert"></p></form>`;
  function wirePinForm(root, after) {
    const f = root.querySelector('form.lock-box'), err = f.querySelector('.lock-err'), btn = f.querySelector('button'), input = f.querySelector('input');
    // 여러 번 틀리면 남은 시간을 1초씩 줄여 보여주고, 끝나면 바로 다시 입력할 수 있게 해요
    let timer = 0, end = 0, busy = false;   // busy: 앞 입력 결과가 오기 전에는 다음 입력을 받지 않아요
    const countdown = sec => {
      clearInterval(timer); btn.disabled = true; end = Date.now() + sec * 1000;   // 창이 가려져 타이머가 늦어도 실제 시각 기준으로
      const tick = () => { sec = Math.ceil((end - Date.now()) / 1000);
        if (!f.isConnected || sec <= 0) { clearInterval(timer); btn.disabled = false; err.textContent = ''; input.focus(); return; }
        err.textContent = `여러 번 틀렸어요. ${sec}초 뒤에 다시 해 주세요.`;
      };
      tick(); timer = setInterval(tick, 250);
    };
    f.onsubmit = async e => {
      e.preventDefault();
      if (busy || Date.now() < end) return;
      busy = true; btn.disabled = false;
      try { lock = await api.lockUnlock(input.value); input.value = ''; drawOverlay(); after?.(); }
      catch (ex) {
        input.value = '';
        const wait = (await api.lockState().catch(() => null))?.wait || 0;
        if (wait) countdown(wait); else { err.textContent = 'PIN이 맞지 않아요.'; input.focus(); }
      } finally { busy = false; }
    };
    api.lockState().then(st => { if (st?.wait) countdown(st.wait); }).catch(() => {});
    setTimeout(() => input?.focus(), 30);
  }
  function drawOverlay() {
    let o = document.getElementById('lockOverlay');
    const need = lock?.enabled && lock.locked && lock.scope === 'app';
    if (!need) { o?.remove(); return; }
    if (o) return;
    o = document.createElement('div');
    o.id = 'lockOverlay'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', '잠금 화면');
    o.innerHTML = pinFormHtml('교무수첩이 잠겨 있어요', 'PIN을 입력하면 열려요.');
    document.body.append(o);
    wirePinForm(o, () => route(state.currentPage || 'home', state.currentSection || ''));
  }
  async function refreshLock() { try { lock = await api.lockState(); } catch { lock = null; } drawOverlay(); return lock; }
  // route() 맨 앞에서 불러요. 잠겨서 못 여는 화면이면 false.
  async function gate(page, section) {
    await refreshLock();
    if (!lock?.enabled || !lock.locked) return true;
    if (lock.scope === 'app') return false;
    if (!(lock.areas || ['info']).includes(page)) return true;
    const name = { info: '정보함', budget: '예산', memo: '메모', journal: '업무일지', calendar: '캘린더', events: '행사', classes: '수업', housekeeping: '살림', alarm: '알람', tools: '도구', settings: '설정' }[page] || '이 메뉴';
    $('#view').innerHTML = `<div class="lock-page">${pinFormHtml(`${name}은(는) PIN으로 잠겨 있어요`, '보려면 PIN을 입력하세요.')}</div>`;
    wirePinForm($('#view'), () => route(page, section));
    return false;
  }
  api.onLock(s => {
    lock = s; drawOverlay();
    if (s.locked && s.scope !== 'app' && (s.areas || []).includes(state.currentPage)) route(state.currentPage, state.currentSection || '');
    if (state.currentPage === 'settings') renderLockSection();
  });
  api.onAppRefresh(() => { if (state.setupComplete && state.currentPage === 'home') route('home', ''); });
  refreshLock();

  /* ---- 설정 섹션 ---- */
  async function settings(card) {
    if (!card) return;
    const [{ prefs }, acad] = await Promise.all([api.viewGet(), api.academicState().catch(() => null)]);
    const w = prefs.widget;
    card.insertAdjacentHTML('beforeend', `
<section class="set-sec ex-sec"><h3>위젯</h3>
  <p class="ex-help">큰 창 대신 작은 위젯 창으로 쓸 수 있어요. 트레이 아이콘 메뉴에서도 바꿀 수 있어요.</p>
  <div class="ex-actions"><button type="button" class="primary" id="exToWidget">위젯으로 보기</button></div>
  <div class="ex-grid">
    <label class="ex-field"><span>위젯 배치</span><select id="exLayout">${opt(LAYOUT_LABELS, w.layout)}</select></label>
    <label class="ex-field"><span>위젯 투명도 <b id="exOpVal">${Math.round(w.opacity * 100)}%</b></span><input type="range" id="exOpacity" min="40" max="100" step="5" value="${Math.round(w.opacity * 100)}"></label>
    <div class="ex-field ex-wide"><span>위젯에 보일 내용 <small>(최대 4개, 고른 순서대로)</small></span><div class="ex-checks">${Object.entries(ITEM_LABELS).map(([k, l]) => `<label><input type="checkbox" data-ex-item="${k}" ${w.items.includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div></div>
    <label class="ex-check"><input type="checkbox" id="exTop" ${w.top ? 'checked' : ''}> 위젯을 항상 다른 창 위에 두기</label>
  </div>

</section>
<section class="set-sec ex-sec" id="exPetSec"><h3>캐릭터 고르기</h3><div class="ex-actions"><button type="button" class="primary" id="exToIcon">바탕화면 캐릭터 보이기</button></div><div id="exPetBody"></div></section>
<section class="set-sec ex-sec"><h3>캐릭터 움직임</h3><div id="exPetMove"></div></section>
<section class="set-sec ex-sec"><h3>캐릭터 말풍선 알림</h3>
  <div class="ex-field ex-wide"><span><small>하루에 한 번씩, 첫 번째 캐릭터가 알려줘요.</small></span><div class="ex-checks">${Object.entries(BUBBLE_LABELS).map(([k, l]) => `<label><input type="checkbox" data-ex-bubble="${k}" ${prefs.pin.bubbles[k] ? 'checked' : ''}> ${l}</label>`).join('')}</div></div>
  <label class="ex-field"><span>점심 메뉴 알려줄 시각</span><input type="time" class="ui-input" id="exMealAt" value="${esc(prefs.pin.mealAt || '11:20')}"></label>
</section>
<section class="set-sec ex-sec" id="exAwSec"><h3>캐릭터 퇴근 이벤트</h3><div id="exAwBody"></div></section>
<section class="set-sec ex-sec"><h3>창 닫기와 시작</h3>
  <div class="ex-grid">
    <label class="ex-field"><span>창 닫기(×)를 누르면</span><select id="exClose">${opt({ tray: '트레이로 내리기', icon: '아이콘으로 접기', widget: '위젯으로 보기', ask: '매번 물어보기', quit: '완전히 종료 (알람도 꺼져요)' }, prefs.closeAction)}</select></label>
    <label class="ex-field"><span>앱을 켤 때 모습</span><select id="exStart">${opt({ full: '큰 창', widget: '위젯', icon: '아이콘' }, prefs.startMode)}</select></label>
  </div>
  <label class="ex-check"><input type="checkbox" id="exPresent" ${prefs.hideOnPresent ? 'checked' : ''}> 발표(PPT 슬라이드 쇼)나 전체 화면일 때 위젯·아이콘 숨기기</label>
  <p class="ex-help">'시작과 알람'의 Windows 시작 시 자동 실행과 같이 쓰면, PC를 켜자마자 아이콘으로 기다려요.</p>
</section>
<section class="set-sec ex-sec" id="exLockSec"><h3>PIN 잠금</h3><div id="exLockBody"></div></section>
<section class="set-sec ex-sec"><h3>NEIS 학사일정</h3>
  <label class="ex-check"><input type="checkbox" id="exAcad" ${acad?.on ? 'checked' : ''}> 학교 학사일정(방학·시험·행사)을 달력에 함께 보여주기</label>
  <p class="ex-help" id="exAcadState">${acadText(acad)}</p>
  <div class="ex-actions"><button type="button" class="ghost" id="exAcadSync">지금 새로고침</button></div>
  <p class="ex-help">오늘 급식은 앱이 알아서 받아 와요(6시간마다). 학사일정은 하루에 한 번 받아요.</p>
</section>`);
    const save = async patch => { const r = await guard(() => api.viewSet(patch)); if (r) toast('저장했어요.'); return r; };
    $('#exToWidget').onclick = () => api.viewMode('widget');
    $('#exToIcon').onclick = () => api.viewMode('icon');
    $('#exLayout').onchange = e => save({ widget: { layout: e.target.value } });
    $('#exOpacity').oninput = e => { $('#exOpVal').textContent = e.target.value + '%'; };
    $('#exOpacity').onchange = e => save({ widget: { opacity: Number(e.target.value) / 100 } });
    $('#exTop').onchange = e => save({ widget: { top: e.target.checked } });
    let order = [...w.items];
    document.querySelectorAll('[data-ex-item]').forEach(c => c.onchange = () => {
      const k = c.dataset.exItem;
      const next = c.checked ? [...order.filter(x => x !== k), k] : order.filter(x => x !== k);
      if (!next.length || next.length > 4) { c.checked = !c.checked; toast(next.length ? '4개까지 고를 수 있어요.' : '하나는 골라 주세요.', true); return; }
      order = next; save({ widget: { items: next } });
    });
    document.querySelectorAll('[data-ex-bubble]').forEach(c => c.onchange = () => save({ pin: { bubbles: { [c.dataset.exBubble]: c.checked } } }));
    $('#exMealAt').onchange = e => { if (e.target.value) save({ pin: { mealAt: e.target.value } }); };
    $('#exClose').onchange = e => save({ closeAction: e.target.value });
    $('#exStart').onchange = e => save({ startMode: e.target.value });
    $('#exPresent').onchange = e => save({ hideOnPresent: e.target.checked });
    $('#exAcad').onchange = async e => { const s = await guard(() => api.academicSet(e.target.checked)); if (s) $('#exAcadState').textContent = acadText(s); };
    $('#exAcadSync').onclick = async e => { e.target.disabled = true; const s = await guard(() => api.academicSync()); e.target.disabled = false; if (s) { $('#exAcadState').textContent = acadText(s); toast(s.error || `학사일정 ${s.count}건을 받았어요.`, !!s.error); } };
    await renderLockSection();
    await renderPetSection(prefs.pet);
    await renderAwSection(prefs.afterwork);
  }
  /* ---- 퇴근 이벤트 (아이콘 모드) ---- */
  const AW_DAYS = [[1, '월'], [2, '화'], [3, '수'], [4, '목'], [5, '금'], [6, '토'], [0, '일']];
  const AW_TESTS = [['before60', '퇴근 1시간 전'], ['before10s', '퇴근 10초 전'], ['button', '퇴근하기 버튼'], ['ot1', '1분 지남'], ['ot3', '3분 지남'], ['ot5', '5분 지남(야근)'], ['relief', '화 풀리기·축하'], ['stop', '미리보기 끝내기']];
  let awTimer = 0;
  // 다시 그려도 펼쳐 둔 '세부 설정'은 그대로 펼쳐 둬요
  const keepOpen = box => Object.fromEntries([...(box?.querySelectorAll('details[data-more]') || [])].map(d => [d.dataset.more, d.open]));
  async function renderAwSection(aw) {
    const box = $('#exAwBody'); if (!box) return;
    chars ||= await api.petCharacters();
    const sw = (key, label, sub) => '<label class="ui-switch"><input type="checkbox" data-aw-opt="' + key + '" ' + (aw[key] ? 'checked' : '') + '><i></i><span>' + label + (sub ? ' <small>' + sub + '</small>' : '') + '</span></label>';
    const seg = (items, cur, attr) => '<div class="ui-seg">' + items.map(([k, l]) => '<button type="button" ' + attr + '="' + k + '" class="' + (String(cur) === String(k) ? 'on' : '') + '">' + l + '</button>').join('') + '</div>';
    const open = keepOpen(box);
    box.innerHTML = '<p class="ex-help">아이콘 모드에서 퇴근 1시간 전부터 타이머가 나오고, 퇴근 시간에 <b>퇴근하기</b> 버튼이 생겨요.</p>'
      + '<div class="pet-switches">' + sw('enabled', '퇴근 이벤트 켜기') + '</div>'
      + '<div class="aw-days">' + AW_DAYS.map(([d, l]) => { const x = aw.days[d]; return '<label class="aw-day ' + (x.on ? '' : 'off') + '"><input type="checkbox" data-aw-day="' + d + '" ' + (x.on ? 'checked' : '') + '> <b>' + l + '</b> <input type="time" class="ui-input" data-aw-start="' + d + '" value="' + x.start + '" aria-label="' + l + '요일 출근"> ~ <input type="time" class="ui-input" data-aw-end="' + d + '" value="' + x.end + '" aria-label="' + l + '요일 퇴근"></label>'; }).join('') + '</div>'
      + '<div class="ex-field ex-wide"><span>타이머에 올라갈 캐릭터 <small>(최대 2종 · 바탕화면에 있는 캐릭터만, 없으면 바탕화면 캐릭터가 올라가요)</small></span><div class="aw-pick">' + chars.map(c => '<button type="button" class="aw-pet ' + c.style + ' ' + (!aw.random && aw.participants.includes(c.id) ? 'on' : '') + '" data-aw-pick="' + c.id + '" aria-pressed="' + (!aw.random && aw.participants.includes(c.id)) + '" title="' + esc(c.name) + '"><img src="' + esc(c.image) + '" alt=""><b>' + esc(c.name) + '</b></button>').join('') + '</div></div>'
      + '<details class="ex-more" data-more="awmore"' + (open.awmore ? ' open' : '') + '><summary>세부 설정</summary>'
      + '<div class="pet-switches">' + sw('overtime', '야근 타이머', '5분 지나면 +00:05:00부터') + sw('skipHolidays', '공휴일·휴업일 쉬기') + sw('random', '날마다 무작위 1종') + sw('sound', '효과음') + sw('speech', '말풍선') + sw('effects', '축하·야근 효과') + '</div>'
      + '<div class="ex-field ex-wide"><span>따로 쉬는 날</span><div class="pet-list">' + aw.offDates.map(d => '<span class="pet-chip">' + esc(d) + '<button type="button" class="pet-x" data-aw-offdel="' + esc(d) + '" aria-label="' + esc(d) + ' 빼기">×</button></span>').join('') + '<input type="date" class="ui-input" id="exAwOffDate" aria-label="쉬는 날"><button type="button" class="ghost" id="exAwOffAdd">＋ 추가</button></div></div>'
      + '<div class="ex-grid">'
      + '<label class="ex-field"><span>타이머 크기 <b data-aw-val="scale">' + Math.round(aw.timer.scale * 100) + '%</b></span><input type="range" data-aw-timer="scale" min="70" max="160" step="10" value="' + Math.round(aw.timer.scale * 100) + '"></label>'
      + '<label class="ex-field"><span>타이머 투명도 <b data-aw-val="opacity">' + Math.round(aw.timer.opacity * 100) + '%</b></span><input type="range" data-aw-timer="opacity" min="40" max="100" step="5" value="' + Math.round(aw.timer.opacity * 100) + '"></label>'
      + '<label class="ex-field"><span>축하 시간 <b data-aw-val="celebrateSec">' + aw.celebrateSec + '초</b></span><input type="range" data-aw-num="celebrateSec" min="5" max="30" step="1" value="' + aw.celebrateSec + '"></label>'
      + '<div class="ui-field"><span>효과 강도</span>' + seg([['normal', '보통'], ['low', '약하게']], aw.effectLevel, 'data-aw-level') + '</div>'
      + '<div class="ui-field ex-wide"><span>축하가 끝나면</span>' + seg([['hide', '퇴장했다가 다음 출근 때 나오기'], ['return', '평소처럼 돌아다니기']], aw.after, 'data-aw-after') + '</div>'
      + '</div><div class="ex-actions"><button type="button" class="ghost" id="exAwReset">타이머 위치 처음으로</button></div></details>'
      + '<details class="ex-more" data-more="awtest"' + (open.awtest ? ' open' : '') + '><summary>미리보기</summary>'
      + '<div class="ex-actions aw-tests">' + AW_TESTS.map(([k, l]) => '<button type="button" class="ghost" data-aw-test="' + k + '">' + l + '</button>').join('') + '</div>'
      + '<div class="ex-field ex-wide"><span>캐릭터별 동작</span><select id="exAwChar" class="ui-input">' + chars.map(c => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('') + '</select><div class="aw-clips" id="exAwClips"></div></div></details>';
    const save = async patch => { const r = await guard(() => api.viewSet({ afterwork: patch })); if (r) renderAwSection(r.prefs.afterwork); return r; };
    box.querySelectorAll('[data-aw-opt]').forEach(c => c.onchange = () => save({ [c.dataset.awOpt]: c.checked }));
    const days = () => aw.days.map(x => ({ ...x }));
    box.querySelectorAll('[data-aw-day]').forEach(c => c.onchange = () => { const d = days(); d[c.dataset.awDay].on = c.checked; save({ days: d }); });
    box.querySelectorAll('[data-aw-start],[data-aw-end]').forEach(inp => inp.onchange = () => { if (!inp.value) return; const d = days(), k = inp.dataset.awStart !== undefined ? 'start' : 'end', i = inp.dataset.awStart ?? inp.dataset.awEnd; d[i][k] = inp.value; if (d[i].start >= d[i].end) toast('퇴근 시각이 출근 시각보다 늦어야 해요.', true); save({ days: d }); });
    box.querySelectorAll('[data-aw-offdel]').forEach(b => b.onclick = () => save({ offDates: aw.offDates.filter(x => x !== b.dataset.awOffdel) }));
    $('#exAwOffAdd').onclick = () => { const v = $('#exAwOffDate').value; if (v) save({ offDates: [...aw.offDates, v] }); };
    box.querySelectorAll('[data-aw-pick]').forEach(b => b.onclick = () => {
      const id = b.dataset.awPick, has = aw.participants.includes(id);
      const next = aw.random ? [id] : has ? aw.participants.filter(x => x !== id) : [...aw.participants, id];
      if (next.length > 2) { toast('2종까지 고를 수 있어요.', true); return; }
      save({ participants: next, random: false });
    });
    box.querySelectorAll('[data-aw-timer]').forEach(r => { const k = r.dataset.awTimer; r.oninput = () => { box.querySelector('[data-aw-val="' + k + '"]').textContent = r.value + '%'; }; r.onchange = () => save({ timer: { [k]: Number(r.value) / 100 } }); });
    box.querySelectorAll('[data-aw-num]').forEach(r => { const k = r.dataset.awNum; r.oninput = () => { box.querySelector('[data-aw-val="' + k + '"]').textContent = r.value + '초'; }; r.onchange = () => save({ [k]: Number(r.value) }); });
    box.querySelectorAll('[data-aw-level]').forEach(b => b.onclick = () => save({ effectLevel: b.dataset.awLevel }));
    box.querySelectorAll('[data-aw-after]').forEach(b => b.onclick = () => save({ after: b.dataset.awAfter }));
    $('#exAwReset').onclick = async () => { if (await guard(() => api.awResetPos())) toast('타이머를 오른쪽 아래로 옮겼어요.'); };
    box.querySelectorAll('[data-aw-test]').forEach(b => b.onclick = async () => { const k = b.dataset.awTest; if (k !== 'stop') { if (!aw.enabled) { toast('퇴근 이벤트를 먼저 켜 주세요.', true); return; } await api.viewMode('icon'); } await guard(() => api.awTest(k)); });
    const sel = $('#exAwChar'); sel.value = aw.participants[0] || 'chateo'; sel.onchange = () => showClips(sel.value);
    const tests = box.querySelector('[data-more=awtest]'); tests.ontoggle = () => { if (tests.open) showClips(sel.value); else clearInterval(awTimer); }; if (tests.open) showClips(sel.value);
  }
  // 스프라이트 시트를 프레임 시간대로 넘겨 보여줘요(설정 화면이 보일 때만)
  async function showClips(id) {
    const box = $('#exAwClips'); if (!box) return;
    const info = await guard(() => api.awClips(id)); if (!info) return;
    const size = 96, tiles = Object.entries(info.clips).map(([k, c]) => ({ k, c, i: 0, t: 0 }));
    box.innerHTML = tiles.map(t => '<figure class="aw-clip"><div class="aw-sprite ' + (info.style === 'pixel' ? 'pixel' : '') + '" data-k="' + t.k + '" style="width:' + size + 'px;height:' + size + 'px;background-image:url(\'' + esc(t.c.file) + '\');background-size:' + (t.c.cols * size) + 'px auto"></div><figcaption>' + esc(t.c.name) + '</figcaption></figure>').join('');
    const els = tiles.map(t => box.querySelector('[data-k="' + t.k + '"]'));
    clearInterval(awTimer); let last = performance.now();
    awTimer = setInterval(() => {
      if (!document.body.contains(box)) { clearInterval(awTimer); return; }
      const now = performance.now(), dt = now - last; last = now;
      tiles.forEach((t, j) => { t.t += dt; while (t.t >= t.c.dur[t.i]) { t.t -= t.c.dur[t.i]; t.i = (t.i + 1) % t.c.n; } els[j].style.backgroundPosition = (-(t.i % t.c.cols) * size) + 'px ' + (-Math.floor(t.i / t.c.cols) * size) + 'px'; });
    }, 50);
  }
  /* ---- 바탕화면 캐릭터 (아이콘 모드) ---- */
  let chars = null;
  async function renderPetSection(pet) {
    let box = $('#exPetBody'); if (!box) return;
    chars ||= await api.petCharacters();
    const name = id => chars.find(c => c.id === id);
    const pick = pet.list[0]?.character;
    const seg = (items, cur, attr) => '<div class="ui-seg">' + items.map(([k, l]) => '<button type="button" ' + attr + '="' + k + '" class="' + (String(cur) === String(k) ? 'on' : '') + '">' + l + '</button>').join('') + '</div>';
    const sw = (key, label, sub) => '<label class="ui-switch"><input type="checkbox" data-pet-opt="' + key + '" ' + (pet[key] ? 'checked' : '') + '><i></i><span>' + label + (sub ? ' <small>' + sub + '</small>' : '') + '</span></label>';
    const MODE_HELP = { quiet: '독서·휴식·가벼운 이동만 해요.', normal: '여러 행동을 하고 프로그램 창에도 올라가요.', playful: '기어오르기·점프·추격전·숨바꼭질을 자주 해요.', focus: '거의 움직이지 않고 꼭 필요한 알림(수업·알람)만 알려요.' };
    const open = keepOpen($('#exPetMove'));
    const html = [['pixel', '픽셀 캐릭터'], ['sd', 'SD 캐릭터']].map(([st, lab]) => '<h4 class="pet-group">' + lab + '</h4><div class="pet-gallery">' + chars.filter(c => c.style === st).map(c => '<button type="button" class="pet-card ' + c.style + ' ' + (c.id === pick ? 'on' : '') + '" data-pet-pick="' + c.id + '" title="고유 행동: ' + esc(c.unique.join(', ')) + '"><img src="' + esc(c.image) + '" alt=""><b>' + esc(c.name) + '</b></button>').join('') + '</div>').join('')
      + '<div class="ex-field ex-wide"><span>함께 다니는 캐릭터 <small>(' + pet.list.length + '/6)</small></span><div class="pet-list">' + pet.list.map((p, i) => '<span class="pet-chip"><img src="' + esc(name(p.character)?.image || '') + '" alt=""><select data-pet-char="' + esc(p.id) + '" aria-label="' + (i + 1) + '번째 캐릭터">' + chars.map(c => '<option value="' + c.id + '" ' + (c.id === p.character ? 'selected' : '') + '>' + esc(c.name) + '</option>').join('') + '</select>' + (pet.list.length > 1 ? '<button type="button" class="pet-x" data-pet-del="' + esc(p.id) + '" aria-label="돌려보내기">×</button>' : '') + '</span>').join('')
      + (pet.list.length < 6 ? '<button type="button" class="ghost" id="exPetAdd">＋ 캐릭터 추가</button>' : '') + '<button type="button" class="ghost" id="exPetRandom">🎲 모두 무작위로</button></div></div>'
      + '<div class="ui-field ex-wide"><span>활동 모드</span>' + seg([['quiet', '조용한'], ['normal', '일반'], ['playful', '장난꾸러기'], ['focus', '업무 집중']], pet.mode, 'data-pet-mode') + '<p class="ui-note" id="exPetModeHelp">' + MODE_HELP[pet.mode] + '</p></div>'
      + '<div class="ex-grid">'
      + '<div class="ui-field"><span>크기</span>' + seg([[64, '64'], [128, '128'], [192, '192'], [256, '256']], pet.size, 'data-pet-size') + '</div>'
      + '<div class="ui-field"><span>활동 범위</span>' + seg([['all', '모든 모니터'], ['primary', '주 모니터만']], pet.range, 'data-pet-rng') + '</div>'
      + '</div><div class="pet-switches">' + sw('autoMove', '자동으로 돌아다니기') + sw('climb', '창 기어오르기') + sw('interact', '캐릭터끼리 놀기') + sw('top', '항상 다른 창 위에') + '</div>'
      + '<details class="ex-more" data-more="petmore"' + (open.petmore ? ' open' : '') + '><summary>세부 설정</summary><div class="ex-grid">'
      + '<label class="ex-field"><span>이동 속도 <b data-val="speed">' + pet.speed + '배</b></span><input type="range" data-pet-range="speed" min="0.5" max="2.5" step="0.1" value="' + pet.speed + '"></label>'
      + '<label class="ex-field"><span>행동 빈도 <b data-val="activity">' + pet.activity + '배</b></span><input type="range" data-pet-range="activity" min="0.3" max="2" step="0.1" value="' + pet.activity + '"></label>'
      + '<label class="ex-field"><span>장난 강도 <b data-val="mischief">' + pet.mischief + '</b></span><input type="range" data-pet-range="mischief" min="0" max="2" step="0.1" value="' + pet.mischief + '"></label>'
      + '</div><div class="pet-switches">' + sw('follow', '마우스 따라가기') + sw('sound', '효과음') + sw('animate', '움직임') + sw('randomOnStart', '켤 때마다 무작위 캐릭터') + '</div></details>';
    const cut = html.indexOf('<div class="ui-field ex-wide"><span>활동 모드');
    box.innerHTML = html.slice(0, cut);
    const moveBox = $('#exPetMove'); if (moveBox) moveBox.innerHTML = html.slice(cut);
    box = $('#view');   // 아래 연결은 두 상자 모두에서 찾아요
    const savePet = async patch => { const r = await guard(() => api.viewSet({ pet: patch })); if (r) renderPetSection(r.prefs.pet); return r; };
    const rand = taken => { const free = chars.map(c => c.id).filter(id => !taken.includes(id)); const pool = free.length ? free : chars.map(c => c.id); return pool[Math.floor(Math.random() * pool.length)]; };
    box.querySelectorAll('[data-pet-pick]').forEach(b => b.onclick = () => savePet({ list: pet.list.map((p, i) => i === 0 ? { ...p, character: b.dataset.petPick } : p) }));
    box.querySelectorAll('[data-pet-char]').forEach(sel => sel.onchange = () => savePet({ list: pet.list.map(p => p.id === sel.dataset.petChar ? { ...p, character: sel.value } : p) }));
    box.querySelectorAll('[data-pet-del]').forEach(b => b.onclick = () => savePet({ list: pet.list.filter(p => p.id !== b.dataset.petDel) }));
    box.querySelector('#exPetAdd')?.addEventListener('click', async () => { const r = await guard(() => api.petAdd(null)); if (r) renderPetSection(r.pet); });
    box.querySelector('#exPetRandom').onclick = () => { const taken = []; savePet({ list: pet.list.map(p => { const c = rand(taken); taken.push(c); return { ...p, character: c }; }) }); };
    box.querySelectorAll('[data-pet-mode]').forEach(b => b.onclick = () => savePet({ mode: b.dataset.petMode }));
    box.querySelectorAll('[data-pet-size]').forEach(b => b.onclick = () => savePet({ size: Number(b.dataset.petSize) }));
    box.querySelectorAll('[data-pet-rng]').forEach(b => b.onclick = () => savePet({ range: b.dataset.petRng }));
    box.querySelectorAll('[data-pet-range]').forEach(r => { const k = r.dataset.petRange; r.oninput = () => { box.querySelector('[data-val="' + k + '"]').textContent = r.value + (k === 'mischief' ? '' : '배'); }; r.onchange = () => savePet({ [k]: Number(r.value) }); });
    box.querySelectorAll('[data-pet-opt]').forEach(c => c.onchange = () => savePet({ [c.dataset.petOpt]: c.checked }));
  }
  api.onPetPrefsChanged?.(pet => { if (state.currentPage === 'settings' && $('#exPetBody')) renderPetSection(pet); });
  function acadText(s) {
    if (!s) return '';
    if (!s.school) return "'학교' 탭에서 NEIS 학교를 먼저 골라 주세요.";
    if (s.error) return s.error;
    if (!s.fetchedAt) return '아직 받지 않았어요.';
    return `${s.from.slice(0, 4)}학년도 학사일정 ${s.count}건 · ${new Date(s.fetchedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}에 받음`;
  }
  async function renderLockSection() {
    const box = $('#exLockBody'); if (!box) return;
    const s = await refreshLock(); if (!s) return;
    const svg = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
    const lockIco = svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'), infoIco = svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>');
    let scope = s.scope === 'app' ? 'app' : 'areas', idle = String(s.idleMinutes || 0), areas = [...(s.areas || ['info'])];
    const AREA_LIST = [['info', '정보함', '사이트 계정·연락처'], ['budget', '예산', ''], ['memo', '메모', ''], ['journal', '업무일지', ''], ['calendar', '캘린더', ''], ['events', '행사', ''], ['classes', '수업', '시간표·학생'], ['housekeeping', '살림', ''], ['alarm', '알람', ''], ['tools', '도구', ''], ['settings', '설정', '']];
    const head = on => `<div class="lk-head"><span class="lk-ico">${lockIco}</span><div class="lk-desc"><span class="lk-state ${on ? 'on' : ''}">${on ? '켜져 있어요' : '꺼져 있어요'}</span><small>도서관 PC를 학생·도서부와 같이 쓴다면 숫자 PIN으로 잠가 두세요.</small></div></div>`;
    const scopeHtml = () => `<div class="ui-field"><span>잠글 범위</span><div class="lk-scope">${[['areas', '고른 메뉴만', '아래에서 고른 메뉴를 열 때만 PIN을 물어요. 여러 개 고를 수 있어요.'], ['app', '앱 전체', '앱을 열 때와 자리를 비운 뒤 화면 전체를 가려요.']].map(([k, t, d]) => `<button type="button" class="lk-opt ${scope === k ? 'on' : ''}" data-lk-scope="${k}" aria-pressed="${scope === k}"><i></i><b>${t}</b><small>${d}</small></button>`).join('')}</div>
      <div class="lk-areas" ${scope === 'app' ? 'hidden' : ''}><span class="lk-areas-label">잠글 메뉴 <em class="ui-badge" id="lkAreaCount">${areas.length}개</em></span><div class="lk-area-list">${AREA_LIST.map(([k, l, d]) => `<button type="button" class="ui-chip lk-area ${areas.includes(k) ? 'on' : ''}" data-lk-area="${k}" aria-pressed="${areas.includes(k)}"><span class="lk-tick" aria-hidden="true">✓</span>${l}${d ? `<small>${d}</small>` : ''}</button>`).join('')}</div></div></div>`;
    const idleHtml = () => `<div class="ui-field"><span>자리를 비우면 자동으로 잠그기</span><div class="ui-seg">${[['0', '안 함'], ['5', '5분'], ['10', '10분'], ['30', '30분']].map(([k, l]) => `<button type="button" data-lk-idle="${k}" class="${idle === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>`;
    const note = `<div class="ui-callout">${infoIco}<div>앱을 켤 때와 Windows 화면을 잠글 때도 잠겨요. 화면을 가리는 잠금이고, 사이트 비밀번호는 지금처럼 Windows 보안 저장소로 따로 암호화돼요. <b>PIN을 잊으면 되찾을 수 없어요.</b></div></div>`;
    const pinInput = (id, label, ph) => `<label class="ui-field"><span>${label}</span><input class="ui-input" type="password" id="${id}" inputmode="numeric" maxlength="8" autocomplete="new-password" placeholder="${ph}"></label>`;
    const wire = () => {
      box.querySelectorAll('[data-lk-scope]').forEach(b => b.onclick = () => { scope = b.dataset.lkScope; box.querySelectorAll('[data-lk-scope]').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); box.querySelector('.lk-areas').hidden = scope === 'app'; });
      box.querySelectorAll('[data-lk-area]').forEach(b => b.onclick = () => {
        const k = b.dataset.lkArea, on = !areas.includes(k);
        if (!on && areas.length === 1) { toast('하나는 골라 주세요. 모두 풀려면 PIN 잠금을 끄세요.', true); return; }
        areas = on ? [...areas, k] : areas.filter(x => x !== k);
        b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
        box.querySelector('#lkAreaCount').textContent = areas.length + '개';
      });
      box.querySelectorAll('[data-lk-idle]').forEach(b => b.onclick = () => { idle = b.dataset.lkIdle; box.querySelectorAll('[data-lk-idle]').forEach(x => x.classList.toggle('on', x === b)); });
    };
    if (!s.enabled) {
      box.innerHTML = `<div class="lk">${head(false)}<div class="lk-pins">${pinInput('exPin1', '새 PIN', '숫자 4~8자리')}${pinInput('exPin2', '한 번 더', '같은 PIN')}</div>${scopeHtml()}${idleHtml()}${note}<div class="lk-actions"><button type="button" class="primary" id="exLockOn">PIN 잠금 켜기</button></div></div>`;
      wire();
      box.querySelector('#exLockOn').onclick = async () => {
        const a = box.querySelector('#exPin1').value, b = box.querySelector('#exPin2').value;
        if (a !== b) { toast('두 PIN이 달라요.', true); return; }
        const r = await guard(() => api.lockSet({ pin: a, scope, areas, idleMinutes: Number(idle) }));
        if (r) { toast('PIN 잠금을 켰어요.'); renderLockSection(); }
      };
      return;
    }
    if (s.locked) { box.innerHTML = `<div class="lk">${head(true)}<p class="ui-note">설정을 바꾸려면 먼저 잠금을 푸세요.</p>${pinFormHtml('잠금 풀기')}</div>`; wirePinForm(box, renderLockSection); return; }
    box.innerHTML = `<div class="lk">${head(true)}${scopeHtml()}${idleHtml()}<div class="lk-pins">${pinInput('exPinNew', 'PIN 바꾸기', '비우면 그대로')}</div>${note}<div class="lk-actions"><button type="button" class="primary" id="exLockSave">저장</button><button type="button" class="ghost" id="exLockNow">지금 잠그기</button><button type="button" class="ghost danger" id="exLockOff">PIN 잠금 끄기</button></div></div>`;
    wire();
    box.querySelector('#exLockSave').onclick = async () => { const r = await guard(() => api.lockSet({ pin: box.querySelector('#exPinNew').value, scope, areas, idleMinutes: Number(idle) })); if (r) { toast('PIN 잠금 설정을 저장했어요.'); renderLockSection(); } };
    box.querySelector('#exLockNow').onclick = () => api.lockNow();
    box.querySelector('#exLockOff').onclick = async () => { const pin = await askText('지금 PIN을 입력하면 잠금을 꺼요.', { okText: '끄기', password: true }); if (!pin) return; const r = await guard(() => api.lockDisable(pin)); if (r) { toast('PIN 잠금을 껐어요.'); renderLockSection(); } };
  }

  /* ---- 변동 시간표: 시험·행사·단축수업·수업 교체처럼 그날만 다른 시간표 ---- */
  const WD = '일월화수목금토';
  const det = r => { try { return JSON.parse(r.details || '{}') || {}; } catch { return {}; } };
  const dayLabel = d => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}(${WD[new Date(d + 'T12:00:00').getDay()]})`;
  function originalClasses(cls, rotation, date, period) {
    const wd = WD[new Date(date + 'T12:00:00').getDay()], type = rotationType(rotation, date, state.today);
    return cls.filter(r => { const v = det(r); return v.weekday === wd && v.period === period && rotationShows(v.week, type); }).map(r => ({ group: det(r).group || '', title: r.title || '' }));
  }
  const describe = v => v.action === 'replace' ? ((v.classes || []).map(c => [c.group, c.title].filter(Boolean).join(' ')).join(', ') || '빈 수업') : '수업 없음';
  async function ttChanges(view) {
    if (!view) return;
    const [rows, periods, cls, rotation] = await Promise.all([api.listRecords('ttchange', '변동'), api.listPeriods(), api.listRecords('classes', '시간표'), api.listRecords('rotation', '격주')]);
    const upcoming = (rows || []).filter(r => r.record_date >= state.today).sort((a, b) => a.record_date.localeCompare(b.record_date) || String(det(a).period).localeCompare(String(det(b).period)));
    const past = (rows || []).filter(r => r.record_date < state.today).length;
    const pOpts = periods.map(p => `<option value="${esc(p.label)}">${esc(p.label)} (${esc(p.startTime)})</option>`).join('');
    view.querySelector('.tt-change-panel')?.remove();
    const panel = document.createElement('details');
    panel.className = 'period-panel period-fold tt-change-panel';
    if (upcoming.length || state.ttChangeOpen) panel.open = true;
    panel.innerHTML = `<summary><span class="pf-title">🔁 변동 시간표</span><span class="pf-range">${upcoming.length ? `앞으로 ${upcoming.length}건` : '시험·행사·단축수업·수업 교체처럼 그날만 다른 시간표'}</span></summary>
      <div class="ttc-body">
        ${upcoming.length ? `<ul class="ttc-list">${upcoming.map(r => { const v = det(r); return `<li><b>${dayLabel(r.record_date)}</b><span class="ttc-p">${v.period === '*' ? '하루 전체' : esc(v.period)}</span><span class="ttc-what ${v.action}">${esc(describe(v))}</span>${v.note ? `<small>${esc(v.note)}</small>` : ''}<button type="button" class="ghost" data-ttc-del="${r.id}">삭제</button></li>`; }).join('')}</ul>` : '<p class="ex-help">등록한 변동이 없어요. 기본 시간표는 그대로 두고 그날만 바꿔요.</p>'}
        <form class="ttc-form" id="ttcForm">
          <label><span>날짜</span><input type="date" name="date" value="${state.today}" required></label>
          <label><span>교시</span><select name="period">${pOpts}<option value="*">하루 전체</option></select></label>
          <label><span>바꾸기</span><select name="action"><option value="cancel">수업 없음 (시험·행사)</option><option value="replace">다른 수업으로</option><option value="swap">다른 교시와 맞바꾸기</option></select></label>
          <label class="ttc-rep" hidden><span>학급</span><input name="group" maxlength="40" placeholder="예: 2-3"></label>
          <label class="ttc-rep" hidden><span>내용</span><input name="title" maxlength="80" placeholder="예: 도서관 활용 수업"></label>
          <label class="ttc-swap" hidden><span>맞바꿀 교시</span><select name="other">${pOpts}</select></label>
          <label class="ttc-note"><span>메모</span><input name="note" maxlength="80" placeholder="예: 중간고사, 단축수업"></label>
          <button class="primary">추가</button>
        </form>
        ${past ? `<p class="ex-help">지난 변동 ${past}건은 목록에서 숨겼어요. <button type="button" class="link-btn" id="ttcClean">지난 변동 지우기</button></p>` : ''}
      </div>`;
    const anchor = view.querySelector('.period-panel');
    anchor ? anchor.after(panel) : view.prepend(panel);
    panel.addEventListener('toggle', () => { state.ttChangeOpen = panel.open; });
    const f = panel.querySelector('#ttcForm');
    const sync = () => { const a = f.action.value; panel.querySelectorAll('.ttc-rep').forEach(x => x.hidden = a !== 'replace'); panel.querySelectorAll('.ttc-swap').forEach(x => x.hidden = a !== 'swap'); if (a === 'swap' && f.period.value === '*') f.period.selectedIndex = 0; f.querySelector('option[value="*"]').disabled = a === 'swap'; };
    f.action.onchange = sync; sync();
    const save = (date, period, v, note, pair = '') => api.saveRecord({ module: 'ttchange', section: '변동', title: `${period === '*' ? '하루 전체' : period} ${describe(v)}`.slice(0, 120), recordDate: date, amount: null, content: note, details: { period, action: v.action, classes: v.classes || [], note, pair } });
    f.onsubmit = async e => {
      e.preventDefault();
      const date = f.date.value, period = f.period.value, action = f.action.value, note = f.note.value.trim();
      if (!date) return;
      const taken = (rows || []).filter(r => r.record_date === date).map(r => det(r).period);
      const clash = p => taken.includes(p) || taken.includes('*') || (p === '*' && taken.length);
      if (action === 'swap') {
        const other = f.other.value;
        if (other === period) { toast('서로 다른 교시를 고르세요.', true); return; }
        if (clash(period) || clash(other)) { toast('그날 그 교시에 이미 변동이 있어요. 먼저 지워 주세요.', true); return; }
        const a = originalClasses(cls || [], rotation || [], date, period), b = originalClasses(cls || [], rotation || [], date, other), pair = `p${Date.now()}`;
        const ok = await guard(async () => { await save(date, period, { action: 'replace', classes: b }, note || `${other}와 교체`, pair); await save(date, other, { action: 'replace', classes: a }, note || `${period}와 교체`, pair); return true; });
        if (ok) toast(`${dayLabel(date)} ${period}와 ${other}를 맞바꿨어요.`);
      } else {
        if (clash(period)) { toast('그날 그 교시에 이미 변동이 있어요. 먼저 지워 주세요.', true); return; }
        const v = action === 'replace' ? { action, classes: [{ group: f.group.value.trim(), title: f.title.value.trim() }] } : { action: 'cancel', classes: [] };
        if (action === 'replace' && !v.classes[0].group && !v.classes[0].title) { toast('학급이나 내용을 적어 주세요.', true); return; }
        if (await guard(() => save(date, period, v, note))) toast('변동 시간표를 추가했어요.');
      }
      state.ttChangeOpen = true;
      ttChanges(view);
    };
    panel.querySelectorAll('[data-ttc-del]').forEach(b => b.onclick = async () => {
      const row = rows.find(r => r.id === Number(b.dataset.ttcDel)); if (!row) return;
      const pair = det(row).pair, mates = pair ? rows.filter(r => r.id !== row.id && det(r).pair === pair) : [];
      if (!(await askConfirm(mates.length ? '맞바꾼 두 교시를 함께 지울까요?' : '이 변동을 지울까요? 그날은 기본 시간표로 돌아가요.', '삭제'))) return;
      for (const r of [row, ...mates]) await guard(() => api.deleteRecord(r.id, 'ttchange', '변동'));
      toast('지웠어요.'); ttChanges(view);
    });
    panel.querySelector('#ttcClean')?.addEventListener('click', async () => {
      if (!(await askConfirm(`지난 변동 ${past}건을 지울까요?`, '지우기'))) return;
      for (const r of rows.filter(r => r.record_date < state.today)) await guard(() => api.deleteRecord(r.id, 'ttchange', '변동'));
      ttChanges(view);
    });
  }

  return { gate, settings, ttChanges };
})();
