/* School-specific workspaces. The data stays in the existing local SQLite records table. */
window.RecordPages = (() => {
  const plans = {
    journal: {
      '일일 업무': { kind:'tasks', heading:'일일 업무', prompt:'한 줄로 적으면 날짜·시간·중요도가 자동으로 들어가요.', fields:[['time','시간','time'],['priority','중요도','select','없음|낮음|보통|높음'],['category','분류','select','수업|업무|학생|회의|기타'],['status','진행','select','예정|진행 중|완료']] }
    },
    training: { '연수': {kind:'calendar',noun:'연수',heading:'연수',prompt:'날짜를 눌러 연수를 적으세요. 한 달 전부터 캐릭터가 알려 드려요(같은 내용은 한 번만, 당일에 한 번 더). 필수 연수는 빨갛게 표시해요.',fields:[['level','구분','select','일반|필수'],['startTime','시작','time'],['endTime','종료','time'],['place','장소','text'],['applyBy','신청 마감','date'],['host','주관','text'],['done','이수','select','미이수|이수'],['hours','이수 시간','number']]},
      '공문·제출 마감': {kind:'calendar',noun:'마감',heading:'공문·제출 마감',prompt:'마감 날짜를 눌러 적으세요. 정한 날(기본 7일 전)부터 캐릭터가 알려 드려요(같은 내용은 한 번만, 당일·지난 뒤 한 번 더). 처리하면 "처리"를 완료로 바꿔 주세요.',fields:[['kind','종류','select','공문|제출|보고|기타'],['notifyFrom','며칠 전부터 알림','number'],['done','처리','select','미완료|완료']]} },
    calendar: { '월간 캘린더': {kind:'calendar',heading:'월간 캘린더',prompt:'날짜를 골라 학교 일정을 적으세요.',fields:[['startTime','시작','time'],['endTime','종료','time'],['kind','구분','select','학교 일정|도서관|수업|개인']] } },
    events: {
      '일반행사': {kind:'months',attachments:true,heading:'행사 관리',prompt:'월별로 행사와 예산을 한눈에 보세요.',fields:[['place','장소','text'],['audience','대상','text'],['budget','예산(원)','number'],['status','진행 단계','select','기획|준비 중|진행|마무리']]},
      '월간프로그램': {kind:'board',heading:'월간 프로그램',prompt:'매달 운영하는 활동을 기획하고 기록하세요.',fields:[['month','운영 월','month'],['place','장소','text'],['status','진행 단계','select','기획|준비 중|진행|마무리']]},
      '홍보물': {kind:'board',attachments:true,heading:'홍보물 제작',prompt:'포스터·안내문 파일과 배포 상태를 함께 관리하세요.',fields:[['channel','배포 채널','select','교내 게시|가정통신문|웹 게시|기타'],['deadline','마감일','date']]}
    },
    classes: {
      '시간표': {kind:'timetable',heading:'도서관 수업 시간표',prompt:'요일과 교시별 수업을 직접 배치하세요. 격주 수업은 주차를 "격주"로 정하세요.',fields:[['week','주차','select','매주|격주'],['weekStart','격주일 때','select','이번 주부터|다음 주부터'],['weekday','요일','select','월|화|수|목|금'],['period','교시','select','1교시|2교시|3교시|4교시|5교시|6교시|7교시'],['group','학급','text']]},
      '수업달력': {kind:'calendar',heading:'수업 달력',prompt:'수업 날짜와 학급을 기록하세요.',fields:[['group','학급','text'],['period','교시','text'],['room','장소','text']]},
      '차시계획': {kind:'cards',attachments:true,heading:'차시 계획',prompt:'단원과 학습 목표를 차시별로 정리하세요.',fields:[['group','학급','text'],['unit','단원','text'],['period','차시','text'],['goal','학습 목표','textarea']]},
      '도서관 예약': {kind:'calendar',heading:'도서관 예약',prompt:'학급과 이용 시간을 함께 기록하세요.',fields:[['group','학급','text'],['startTime','시작','time'],['endTime','종료','time'],['teacher','담당 교사','text']]},
      '자료함': {kind:'cards',attachments:true,heading:'수업 자료함',prompt:'수업 자료 파일과 보관 위치를 함께 기록하세요.',fields:[['subject','과목','text'],['location','보관 위치','text'],['source','출처','text']]}
    },
    housekeeping: {
      '시설·비품': {kind:'inventory',heading:'시설·비품 장부',prompt:'수량과 상태를 기록해 관리하세요.',fields:[['location','보관 위치','text'],['quantity','수량','number'],['unit','단위','text'],['condition','상태','select','양호|점검 필요|수리 중|폐기']]},
      '구입·정리': {kind:'inventory',heading:'구입·정리 목록',prompt:'새로 들인 물품과 정리할 일을 기록하세요.',fields:[['vendor','구입처','text'],['quantity','수량','number'],['status','처리 상태','select','예정|주문|입고|정리 완료']]},
      '재고': {kind:'inventory',heading:'재고 목록',prompt:'상품과 물품의 남은 수량을 기록하세요.',fields:[['quantity','남은 수량','number'],['unit','단위','text'],['location','보관 위치','text']]}
    },
    budget: {
      '예산 내역': {kind:'ledger',heading:'예산 장부',prompt:'수입과 지출을 구분해 흐름을 확인하세요.',fields:[['flow','거래 유형','select','지출|수입'],['category','예산 항목','select','도서 구입|프로그램|소모품|운영비|기타'],['vendor','거래처','text'],['amount','금액(원)','number']]},
      '품의·지출': {kind:'ledger',heading:'품의·지출 관리',prompt:'품의 단계와 지출 금액을 함께 기록하세요.',fields:[['status','처리 단계','select','품의 예정|품의 중|승인|지출 완료'],['category','예산 항목','text'],['vendor','거래처','text'],['amount','금액(원)','number']]}
    },
    school: {
      '학급·학생 기록': {kind:'roster',heading:'학급·학생 기록',prompt:'학급 명단과 학생별 관찰·상담 기록을 한곳에서 관리하세요.',fields:[]},
      '도서부': {kind:'cards',heading:'도서부 활동',prompt:'담당 학생과 활동을 기록하세요.',fields:[['people','참여 학생','text'],['role','활동 구분','select','대출·반납|서가 정리|행사 지원|기타'],['time','시간','time']]},
      '도서부 순번표': {kind:'duty',heading:'도서부 당번 순번표',prompt:'학생 이름을 칸에 입력하고 끌어서 옮기세요.',fields:[['weekday','요일','select','월|화|수|목|금'],['slot','시간대','select','아침|점심시간|방과 후']]},
      '동아리': {kind:'cards',heading:'동아리 운영',prompt:'모임 주제와 참석 내용을 남기세요.',fields:[['group','동아리명','text'],['people','참여자','text'],['place','장소','text']]},
      '담임': {kind:'cards',heading:'학교 업무',prompt:'담당 학급과 업무 메모를 남기세요. 학생 개인정보 입력에 주의하세요.',fields:[['group','학급','text'],['category','업무 구분','select','상담|생활|행정|기타'],['status','처리','select','예정|진행 중|완료']]},
      '학교 시간표': {kind:'timetable',heading:'학교 시간표',prompt:'학교 업무를 요일과 교시에 배치하세요.',fields:[['week','주차','select','매주|격주'],['weekStart','격주일 때','select','이번 주부터|다음 주부터'],['weekday','요일','select','월|화|수|목|금'],['period','교시','select','1교시|2교시|3교시|4교시|5교시|6교시|7교시'],['group','대상','text']]}
    },
    info: {
      '계획서': {kind:'board',attachments:true,files:true,heading:'계획서 폴더',prompt:'한글·PDF·문서 파일을 끌어 넣거나 첨부해 계획서를 모아 두세요.',fields:[['year','학년도','text'],['category','구분','select','연간 운영계획|사업 계획|결과 보고|기타']]},
      '법령': {kind:'board',attachments:true,files:true,heading:'법령 폴더',prompt:'관련 법령·고시·규정 파일을 모아 두고 필요할 때 바로 여세요.',fields:[['law','종류','select','법률|시행령|시행규칙|고시·훈령|조례|기타'],['org','소관 기관','text'],['effective','시행일','date']]}
    },
    memo: { '전체 메모': {kind:'notes',heading:'메모 보드',prompt:'생각을 짧게 남기고 카드로 훑어보세요.',fields:[['category','묶음','select','일반|아이디어|확인할 일|보관'],['color','카드 색','select','크림|민트|라벤더|하늘']]} }
  };
  const aliases = {journal:'일일 업무',training:'연수',calendar:'월간 캘린더',events:'일반행사',classes:'시간표',housekeeping:'시설·비품',budget:'예산 내역',school:'도서부',memo:'전체 메모'};
  const josa = (w,a,b) => { const c=String(w||'').charCodeAt(String(w||'').length-1)-0xAC00; return c>=0&&c<11172&&c%28?a:b; };   // 받침 있으면 a(을/이), 없으면 b(를/가)
  const parse = row => { try { const value=JSON.parse(row.details||'{}'); return value && typeof value==='object' ? value : {}; } catch { return {}; } };
  const fieldHtml = (f,esc) => {
    const [key,label,type,values]=f;
    const control=type==='select'?`<select name="${key}">${values.split('|').map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('')}</select>`:type==='textarea'?`<textarea name="${key}" rows="3"></textarea>`:`<input name="${key}" type="${type}" ${type==='number'?'min="0" step="1"':''}>`;
    return `<label class="record-field"><span>${esc(label)}</span>${control}</label>`;
  };
  const extra = (row,plan,esc) => plan.fields.filter(f=>f[0]!=='amount').map(([key,label])=>{const value=parse(row)[key];return value?`<span class="record-chip"><b>${esc(label)}</b> ${esc(value)}</span>`:''}).join('')+(row.attachment_count?`<span class="record-chip"><b>첨부</b> ${Number(row.attachment_count)}개</span>`:'');
  const actions = row => `<div class="record-actions"><button type="button" data-edit="${row.id}" aria-label="수정">수정</button><button type="button" data-delete="${row.id}" aria-label="삭제">삭제</button></div>`;
  const cards = (rows,plan,esc,empty) => rows.length?`<div class="record-card-grid">${rows.map(row=>`<article class="record-item ${plan.kind==='notes'?'note-'+({'크림':'cream','민트':'mint','라벤더':'lilac','하늘':'sky'}[parse(row).color]||'cream'):''}"><div class="record-item-top"><time>${esc(row.record_date||'날짜 미정')}</time>${actions(row)}</div><h3>${esc(row.title)}</h3><div class="record-chips">${extra(row,plan,esc)}</div>${row.content?`<p>${esc(row.content)}</p>`:''}</article>`).join('')}</div>`:empty('아직 기록이 없습니다. 오른쪽에서 첫 기록을 추가하세요.');
  const timeline = (rows,plan,esc,empty,day=false) => rows.length?`<div class="record-timeline">${rows.map(row=>{const status=parse(row).status||'예정',chips=day?{...plan,fields:plan.fields.filter(field=>field[0]!=='status')}:plan;return `<article class="timeline-entry journal-${day?status==='진행 중'?'active':status==='완료'?'done':'planned':'other'}"><span class="timeline-time">${esc(parse(row).time||row.record_date||'—')}</span><div><div class="record-item-top"><strong>${esc(row.title)}</strong>${actions(row)}</div><div class="record-chips">${extra(row,chips,esc)}${day?`<label class="journal-status-control">상태 <select data-journal-status="${row.id}" aria-label="${esc(row.title)} 진행 상태">${['예정','진행 중','완료'].map(value=>`<option value="${value}" ${status===value?'selected':''}>${value}</option>`).join('')}</select></label>`:''}</div>${row.content?`<p>${esc(row.content)}</p>`:''}</div></article>`}).join('')}</div>`:empty('이 상태의 업무가 없습니다.');
  const fileTiles = (rows,plan,esc,empty) => `<div class="file-grid">${rows.map(row=>`<article class="board-item file-tile" data-board-card="${row.id}" tabindex="0" aria-label="${esc(row.title)} 상세 보기"><div class="file-icon" data-poster-thumb="${row.id}" data-count="${Number(row.attachment_count||0)}"><span>📄</span></div><strong title="${esc(row.title)}">${esc(row.title)}</strong><small>${esc(row.record_date||'')}</small><div class="record-chips">${extra(row,{...plan,fields:plan.fields},esc).replace(/<span class="record-chip"><b>첨부<\/b>[^<]*<\/span>/,'')}</div><div class="file-tile-actions"><button type="button" class="ghost" data-ft-open="${row.id}">열기</button><button type="button" class="primary" data-ft-save="${row.id}">내려받기</button></div>${actions(row)}</article>`).join('')}</div>${rows.length?'':empty('아직 파일이 없어요. 위 칸에 한글·PDF 파일을 끌어다 놓으세요.')}`;
  const gallery = (rows,plan,esc,empty) => plan.files?fileTiles(rows,plan,esc,empty):`<div class="poster-grid">${rows.map(row=>`<article class="board-item poster-card" data-board-card="${row.id}" tabindex="0" aria-label="${esc(row.title)} 상세 보기"><div class="poster-thumb" data-poster-thumb="${row.id}" data-count="${Number(row.attachment_count||0)}"><span>📄</span></div><div class="poster-body"><div class="record-item-top"><time>${esc(row.record_date||'날짜 미정')}</time>${actions(row)}</div><strong>${esc(row.title)}</strong><div class="record-chips">${extra(row,plan,esc)}</div>${row.content?`<p>${esc(row.content)}</p>`:''}</div></article>`).join('')}</div>${rows.length?'':empty('아직 홍보물이 없어요. 위 칸에 파일을 끌어다 놓으면 카드가 만들어져요.')}`;
  const board = (rows,plan,esc,empty) => {
    const statuses=plan.fields.find(f=>f[0]==='status')?.[3].split('|')||[];
    if(plan.attachments)return gallery(rows,plan,esc,empty);
    return `<p class="board-hint">카드를 눌러 기록을 보고, 다음 단계 버튼이나 드래그로 진행 상태를 옮기세요.</p><div class="record-board">${statuses.map((status,index)=>`<section data-board-stage="${esc(status)}"><header><h3>${esc(status)}</h3><span>${rows.filter(r=>(parse(r).status||statuses[0])===status).length}</span></header>${rows.filter(r=>(parse(r).status||statuses[0])===status).map(row=>`<article class="board-item" data-board-card="${row.id}" draggable="true" tabindex="0" aria-label="${esc(row.title)} 상세 보기"><div class="record-item-top"><time>${esc(row.record_date||'날짜 미정')}</time>${actions(row)}</div><strong>${esc(row.title)}</strong><div class="record-chips">${extra(row,plan,esc)}</div>${row.content?`<p>${esc(row.content)}</p>`:''}${statuses[index+1]?`<button type="button" class="board-next" data-stage-next="${row.id}">다음 단계 → ${esc(statuses[index+1])}</button>`:''}</article>`).join('')||empty('비어 있음')}<button type="button" class="board-add-wide" data-board-add="${esc(status)}">+ 추가</button></section>`).join('')}</div>`;
  };
  const ledger = (rows,plan,esc,empty) => {
    const sum=type=>rows.filter(r=>parse(r).flow===type).reduce((n,r)=>n+Number(r.amount||0),0);
    const hasFlow=plan.fields.some(f=>f[0]==='flow');
    const figures=hasFlow?[['지출 합계',sum('지출')],['수입 합계',sum('수입')]]:[['품의·지출 합계',rows.reduce((n,r)=>n+Number(r.amount||0),0)],['지출 완료',rows.filter(r=>parse(r).status==='지출 완료').length]];
    return `<div class="record-summary"><div><small>기록 건수</small><strong>${rows.length}</strong></div>${figures.map(([label,value],i)=>`<div><small>${label}</small><strong>${Number(value).toLocaleString()}${!hasFlow&&i===1?'건':'원'}</strong></div>`).join('')}</div>${rows.length?`<div class="record-table-wrap"><table class="record-table"><thead><tr><th>날짜</th><th>내역</th><th>구분</th><th>금액</th><th></th></tr></thead><tbody>${rows.map(row=>`<tr><td>${esc(row.record_date||'')}</td><td><strong>${esc(row.title)}</strong><small>${esc(parse(row).vendor||row.content||'')}</small></td><td>${esc(parse(row).flow||parse(row).status||'')}</td><td class="money">${row.amount==null?'—':Number(row.amount).toLocaleString()+'원'}</td><td>${actions(row)}</td></tr>`).join('')}</tbody></table></div>`:empty('예산 기록이 없습니다.')}`;
  };
  const invFields = plan => ({sf:plan.fields.find(f=>f[0]==='condition'||f[0]==='status'),wf:plan.fields.find(f=>f[0]==='location'||f[0]==='vendor'),uf:plan.fields.find(f=>f[0]==='unit')});
  const inventory = (rows,plan,esc,empty) => {
    const {sf,wf}=invFields(plan),opts=sf?sf[3].split('|'):[];
    const quick=`<form class="inv-quick" id="invQuick" autocomplete="off"><input name="text" required maxlength="100" placeholder="물품과 수량을 한 줄로  예) A4용지 5박스" aria-label="물품과 수량"><input name="where" maxlength="60" placeholder="${esc(wf?wf[1]:'위치')} (선택)" aria-label="${esc(wf?wf[1]:'위치')}"><button type="submit" class="primary">추가</button></form><p class="inv-hint">이름 뒤에 숫자와 단위를 적으면 수량으로 들어가요. Enter 키로 바로 추가!</p>`;
    const table=rows.length?`<div class="record-table-wrap"><table class="record-table inv-table"><thead><tr><th>물품</th><th>수량</th><th>${esc(wf?wf[1]:'위치')}</th><th>${esc(sf?sf[1]:'상태')}</th><th></th></tr></thead><tbody>${rows.map(row=>{const d=parse(row),cur=d[sf?.[0]]||'';return `<tr><td><strong>${esc(row.title)}</strong><small>${esc(row.record_date||'')}</small></td><td><div class="inv-qty"><button type="button" data-inv-step="${row.id}" data-d="-1" aria-label="하나 줄이기">−</button><b>${esc(d.quantity===undefined||d.quantity===''?'—':d.quantity)}</b><button type="button" data-inv-step="${row.id}" data-d="1" aria-label="하나 늘리기">+</button><small>${esc(d.unit||'')}</small></div></td><td>${esc((wf&&d[wf[0]])||d.location||d.vendor||'—')}</td><td>${sf?`<select class="inv-state" data-inv-sel="${row.id}" data-key="${sf[0]}" aria-label="${esc(row.title)} ${esc(sf[1])}">${[...new Set([cur,...opts].filter(Boolean))].map(v=>`<option ${v===cur?'selected':''}>${esc(v)}</option>`).join('')}</select>`:'—'}</td><td>${actions(row)}</td></tr>`}).join('')}</tbody></table></div>`:empty('등록된 물품이 없습니다. 위 칸에 한 줄만 적으면 바로 추가돼요.');
    return quick+table;
  };
  const timetable = (rows,esc,empty,rotation=[],state={}) => {
    const offset=state.ttWeekOffset||0,today=state.today||rotYmd(new Date()),shownDate=rotShift(rotYmd(rotMonday(today)),offset*7),type=rotationType(rotation,shownDate,today),realType=rotationType(rotation,today,today),hasRot=rotationUsed(rows),shown=rows.filter(r=>rotationShows(parse(r).week,type));
    const todayLabel=offset===0?'일월화수목금토'[new Date().getDay()]:'',hue=s=>{let h=0;for(const c of String(s||''))h=(h*31+c.charCodeAt(0))%360;return h},days=['월','화','수','목','금'], periods=['1교시','2교시','3교시','4교시','5교시','6교시','7교시'];
    const bar=hasRot?`<div class="rot-bar"><div class="rot-nav"><button type="button" data-rot-nav="-1">‹ 지난 주</button><strong>${offset===0?'이번 주':offset>0?(offset===1?'다음 주':offset+'주 뒤'):(offset===-1?'지난 주':-offset+'주 전')}</strong><button type="button" data-rot-nav="1">다음 주 ›</button>${offset?'<button type="button" data-rot-nav="0">이번 주로</button>':''}</div><div class="rot-this"><button type="button" data-rot-swap title="이번 주와 다음 주의 격주 수업을 서로 바꿔요">이번 주 ↔ 다음 주 바꾸기</button></div></div>`:'<p class="rot-hint">격주로 수업하시나요? 수업을 추가할 때 "주차"를 "격주"로 정하고 이번 주부터인지 다음 주부터인지 고르면 주마다 번갈아 보여 줘요.</p>';
    return bar+`<div class="record-table-wrap"><table class="week-table"><thead><tr><th>교시</th>${days.map(d=>`<th class="${d===todayLabel?'today-col':''}">${d}</th>`).join('')}</tr></thead><tbody>${periods.map(p=>`<tr><th>${p}</th>${days.map(d=>{const matches=shown.filter(r=>{const v=parse(r);return v.weekday===d&&v.period===p});return `<td class="${d===todayLabel?'today-col':''}">${matches.map(row=>`<div class="week-entry" style="--tc:${hue(parse(row).group||row.title)}"><strong>${esc(row.title)}</strong><small>${String(parse(row).group||'').replace(/\s+/g,'')===String(row.title||'').replace(/\s+/g,'')?'':esc(parse(row).group||'')}${['1주','2주'].includes(parse(row).week)?`<span class="week-badge">격주</span>`:''}</small>${actions(row)}</div>`).join('')||`<button type="button" class="week-empty" data-weekday="${d}" data-period="${p}" aria-label="${d}요일 ${p} 수업 추가">+</button>`}</td>`}).join('')}</tr>`).join('')}</tbody></table></div>${rows.some(r=>!parse(r).weekday||!parse(r).period)?`<div class="record-legacy"><h3>요일·교시 미지정 기록</h3>${cards(rows.filter(r=>!parse(r).weekday||!parse(r).period),{fields:[]},esc,empty)}</div>`:''}`;
  };
  /* ---- 월간 캘린더: 일정 + 행사 + 업무 ---- */
  const calItems=(date,rows,schedules,layers)=>{
    const out=[];
    if(layers.on.s){for(const r of rows.filter(r=>r.record_date===date)){const d=parse(r),req=d.level==='필수',fin=d.done==='이수'||d.done==='완료';out.push({k:'s',src:'rec',row:r,title:(fin?'✓ ':'')+(req?'[필수] ':'')+r.title,req:req&&!fin,time:d.startTime||''})};for(const r of schedules.filter(r=>r.event_date===date))out.push({k:'s',src:'sch',row:r,title:r.title,time:r.start_time||''})}
    if(layers.on.e)for(const r of layers.events.filter(r=>r.record_date===date))out.push({k:'e',src:'evt',row:r,title:r.title,time:''});
    if(layers.on.t)for(const r of layers.tasks.filter(r=>r.record_date===date)){const d=parse(r);out.push({k:'t',src:'task',row:r,title:r.title,time:d.time||'',done:d.status==='완료'})}
    return out.sort((a,b)=>(a.time||'99:99').localeCompare(b.time||'99:99'));
  };
  const calendar = (rows,selected,month,plan,esc,empty,schedules=[],layers={on:{s:true,e:true,t:true},events:[],tasks:[],show:false}) => {
    const [year,mon]=month.split('-').map(Number), first=new Date(year,mon-1,1).getDay(), days=new Date(year,mon,0).getDate(), nowD=new Date(), todayKey=`${nowD.getFullYear()}-${String(nowD.getMonth()+1).padStart(2,'0')}-${String(nowD.getDate()).padStart(2,'0')}`;
    const cells=Array.from({length:first},()=>'<span class="calendar-gap"></span>'),monthItems=[];
    for(let day=1;day<=days;day++){
      const date=`${month}-${String(day).padStart(2,'0')}`,items=calItems(date,rows,schedules,layers),dow=(first+day-1)%7,isToday=date===todayKey;
      for(const item of items)monthItems.push({date,item});
      cells.push(`<button type="button" class="month-day ${date===selected?'selected':''} ${isToday?'today':''} ${dow===0?'sun':dow===6?'sat':''}" data-date="${date}" aria-label="${date} ${items.length}건"><span class="dn">${day}</span><div class="month-day-events">${items.slice(0,3).map(item=>`<small class="chip k-${item.k}${item.done?' done':''}${item.req?' req':''}" title="${esc((item.time?item.time+' ':'')+item.title)}">${esc(item.title)}</small>`).join('')}${items.length>3?`<em>+${items.length-3}개 더보기</em>`:''}</div></button>`);
    }
    const undated=rows.filter(row=>!row.record_date);
    const toggles=layers.show?`<span class="cal-layers" role="group" aria-label="보기">${[['s','일정'],['e','행사'],['t','업무']].map(([k,label])=>`<button type="button" class="k-${k} ${layers.on[k]?'on':''}" data-cal-layer="${k}" aria-pressed="${layers.on[k]}">${label}</button>`).join('')}</span>`:'';
    return `<div class="record-calendar"><div class="month-main"><div class="month-toolbar"><button type="button" data-month="prev" aria-label="이전 달">‹</button><strong>${year}년 ${mon}월</strong><button type="button" data-month="next" aria-label="다음 달">›</button><button type="button" class="month-today-btn" data-month="today">오늘</button>${toggles}</div><div class="month-grid">${['일','월','화','수','목','금','토'].map(x=>`<span class="month-weekday">${x}</span>`).join('')}${cells.join('')}</div></div><aside class="month-aside"><h3>이번 달 <small>${monthItems.length}건</small></h3>${monthItems.map(({date,item})=>`<button type="button" class="month-agenda-item k-${item.k}${item.done?' done':''}${item.req?' req':''}" data-calendar-show="${esc(date)}"><time>${esc(date.slice(5))}</time><span>${esc(item.title)}</span></button>`).join('')||empty('이번 달에 등록된 것이 없습니다.')}</aside>${undated.length?`<section class="record-legacy"><h3>날짜 미지정 기록</h3>${cards(undated,plan,esc,empty)}</section>`:''}</div>`;
  };
  /* ---- SNS·블로그 홍보 계획 / 도서부 순번표 ---- */
  /* ---- 행사 관리: 월별 목록 ---- */
  const MONTH_COLORS={3:'#e9c53a',4:'#e993b0',5:'#f0d34a',6:'#93bf5a',7:'#86c6e3',8:'#3f7bc8',9:'#e08f3c',10:'#b5513f',11:'#7d4c93',12:'#c9453f',1:'#5b7fa8',2:'#4da79a'};
  /* 첨부 사진은 버튼이 아니라 화면에 바로 보여 줘요 */
  const isImg=f=>/\.(png|jpe?g|webp|gif)$/i.test(f.file_name||'');
  const filesHtml=(files,esc,attr)=>{const imgs=files.filter(isImg),rest=files.filter(f=>!isImg(f));return (imgs.length?`<div class="mp-gallery">${imgs.map(f=>`<img class="mp-img" data-mp-img="${f.id}" alt="${esc(f.file_name)}" title="${esc(f.file_name)} · 누르면 크게/작게">`).join('')}</div>`:'')+(rest.length?`<div class="record-detail-files">${rest.map(f=>`<button type="button" ${attr}="${f.id}">📎 ${esc(f.file_name)}</button>`).join('')}</div>`:'')};
  const loadImgs=(root,api)=>root.querySelectorAll('[data-mp-img]').forEach(img=>{img.onclick=()=>img.classList.toggle('zoom');api.attachmentData(Number(img.dataset.mpImg)).then(url=>{if(url)img.src=url;else img.remove()}).catch(()=>img.remove())});
  const EVENT_TABS=[['일반행사','행사'],['월간프로그램','월간 프로그램'],['홍보물','홍보물']];
  const eventTabs=(section,state,esc)=>`<div class="ev-tabs" role="tablist" aria-label="행사 구분">${EVENT_TABS.filter(([name])=>!(name==='월간프로그램'&&state.setupProfile&&state.setupProfile.tabs&&!state.setupProfile.tabs.monthlyProgram)).map(([name,label])=>`<button type="button" role="tab" data-ev-tab="${esc(name)}" aria-selected="${name===section}">${esc(label)}</button>`).join('')}</div>`;
  const monthsBody=(rows,state,esc,empty)=>{
    const now=new Date(`${state.today}T12:00:00`),startYear=now.getMonth()+1>=3?now.getFullYear():now.getFullYear()-1,pad=n=>String(n).padStart(2,'0');
    const money=n=>Number(n||0).toLocaleString()+'원';
    const row=r=>{const d=parse(r),budget=Number(d.budget||0),day=r.record_date?Number(r.record_date.slice(8,10))+'일':'미정';return `<article class="mo-event" data-mo-ev="${r.id}"><div class="mo-event-top"><time>${esc(day)}</time><strong>${esc(r.title)}</strong></div><div class="record-chips">${[d.place,d.status].filter(Boolean).map(v=>`<span class="record-chip">${esc(v)}</span>`).join('')}${budget?`<span class="record-chip">${money(budget)}</span>`:''}${r.attachment_count?`<span class="record-chip">첨부 ${Number(r.attachment_count)}</span>`:''}</div>${actions(r)}</article>`};
    const card=m=>{
      const year=m>=3?startYear:startYear+1,key=`${year}-${pad(m)}`,list=rows.filter(r=>r.record_date?.startsWith(key)).sort((a,b)=>a.record_date.localeCompare(b.record_date)||a.id-b.id),sum=list.reduce((n,r)=>n+Number(parse(r).budget||0),0);
      return `<section class="mo-month ${key===state.today.slice(0,7)?'now':''}" data-mo-open="${key}" tabindex="0" role="button" aria-label="${m}월 행사 크게 보기" style="--mc:${MONTH_COLORS[m]}"><div class="mo-head"><h3>${m}월</h3>${list.length?`<span class="mo-count"><b>${list.length}</b>개 행사<br>예산 ${money(sum)}</span>`:''}</div><div class="mo-list">${list.map(row).join('')}</div><button type="button" class="mo-add" data-month-add="${key}">+ 행사 추가</button></section>`;
    };
    const blocks=[3,4,5,6,7,8,9,10,11,12,1,2].map(card).join('');
    const loose=rows.filter(r=>!r.record_date);
    return `<div class="mo-top"><h2>행사 관리</h2><span>${startYear}학년도</span></div>%TABS%<div class="mo-months">${blocks}${loose.length?`<section class="mo-month mo-loose" style="--mc:#9aa5b1"><div class="mo-head"><h3>날짜 미정</h3><span class="mo-count"><b>${loose.length}</b>개 행사</span></div><div class="mo-list">${loose.map(row).join('')}</div></section>`:''}</div>`;
  };
  /* ---- 학급·학생 기록 ---- */
  const koSort=(a,b)=>String(a).localeCompare(String(b),'ko',{numeric:true});
  const ROSTER_CATS=['관찰','상담','독서','생활','기타'];
  const rosterBody=(rows,state,esc,empty)=>{
    const classes=rows.filter(r=>parse(r).type==='class').sort((a,b)=>koSort(a.title,b.title));
    const cur=classes.find(c=>String(c.id)===String(state.rosterClass))||classes[0];
    const logs=rows.filter(r=>parse(r).type==='log');
    const studentsOf=c=>rows.filter(r=>parse(r).type==='student'&&String(parse(r).cls)===String(c.id)).sort((a,b)=>(Number(parse(a).no)||9999)-(Number(parse(b).no)||9999)||koSort(a.title,b.title));
    const logsOf=s=>logs.filter(l=>String(parse(l).student)===String(s.id)).sort((a,b)=>(b.record_date||'').localeCompare(a.record_date||'')||b.id-a.id);
    const students=cur?studentsOf(cur):[];
    const card=s=>{const l=logsOf(s),d=parse(s);return `<button type="button" class="ro-card" data-ro-student="${s.id}" data-name="${esc(s.title)} ${esc(d.no||'')}"><b>${esc(d.no||'·')}</b><span>${esc(s.title)}</span><small>${l.length?`기록 ${l.length}건 · ${esc((l[0].record_date||'').slice(5)||'날짜 없음')}`:'기록 없음'}</small></button>`};
    return `<div class="ro-wrap"><div class="ro-classes">${classes.map(c=>`<button type="button" class="ro-class ${cur&&c.id===cur.id?'on':''}" data-ro-class="${c.id}">${esc(c.title)}<small>${studentsOf(c).length}명</small></button>`).join('')}<button type="button" class="ro-class add" data-ro-addclass>+ 학급 추가</button></div>${cur?`<div class="ro-bar"><input class="ro-search" type="search" placeholder="학생 이름·번호 찾기" aria-label="학생 찾기"><button type="button" class="primary" data-ro-bulk>+ 학생 추가</button><button type="button" class="ghost" data-ro-delclass>학급 삭제</button></div><div class="ro-grid">${students.map(card).join('')||empty('학생을 추가해 보세요. 한 줄에 "번호 이름"으로 여러 명을 한꺼번에 붙여 넣을 수 있어요.')}</div>`:empty('먼저 학급을 추가하세요.')}<p class="ro-note">학생 개인정보 입력에 주의하세요. 이 PC에만 저장되며 외부로 전송되지 않습니다.</p></div>`;
  };
  const wireRoster = ({rows,module,section,api,state,guard,toast,route,esc}) => {
    const root=document.querySelector('#view'),byId=id=>rows.find(r=>r.id===Number(id));
    const put=x=>guard(()=>api.saveRecord({module,section,amount:null,content:'',recordDate:'',...x}));
    const del=id=>guard(()=>api.deleteRecord(Number(id),module,section));
    const curId=()=>root.querySelector('.ro-class.on')?.dataset.roClass;
    const logsOf=id=>rows.filter(r=>parse(r).type==='log'&&String(parse(r).student)===String(id));
    root.querySelectorAll('[data-ro-class]').forEach(b=>b.onclick=()=>{state.rosterClass=b.dataset.roClass;route(module,section)});
    root.querySelector('[data-ro-addclass]')?.addEventListener('click',async()=>{const name=await askText('학급 이름을 입력하세요 (예: 3학년 1반)',{placeholder:'3학년 1반'});if(!name)return;const saved=await put({title:name,details:{type:'class'}});if(saved){state.rosterClass=String(saved.lastInsertRowid);route(module,section)}});
    root.querySelector('[data-ro-bulk]')?.addEventListener('click',async()=>{
      const text=await askText('학생 이름을 한 줄에 한 명씩 입력하세요.\n"번호 이름" 형식도 됩니다. (예: 1 김하늘)',{multiline:true,placeholder:'1 김하늘\n2 이도윤\n3 박서연'});if(!text)return;
      const cls=curId();let added=0;
      for(const line of text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)){const m=line.match(/^(\d{1,3})[\s.:)\-]+(.+)$/),no=m?m[1]:'',name=(m?m[2]:line).trim().slice(0,30);if(!name)continue;if(await put({title:name,details:{type:'student',cls,no}}))added++}
      toast(`${added}명을 추가했습니다.`);route(module,section);
    });
    root.querySelector('[data-ro-delclass]')?.addEventListener('click',async()=>{
      const cls=byId(curId());if(!cls||!(await askConfirm(`${cls.title}의 학생 명단과 모든 학생 기록을 삭제할까요?\n되돌릴 수 없습니다.`,'삭제')))return;
      for(const s of rows.filter(r=>parse(r).type==='student'&&String(parse(r).cls)===String(cls.id))){for(const l of logsOf(s.id))await del(l.id);await del(s.id)}
      await del(cls.id);state.rosterClass=null;route(module,section);
    });
    root.querySelector('.ro-search')?.addEventListener('input',e=>{const q=e.target.value.trim().toLowerCase();root.querySelectorAll('.ro-card').forEach(c=>c.classList.toggle('home-hidden',!!q&&!c.dataset.name.toLowerCase().includes(q)))});
    const openStudent=id=>{
      const s=byId(id);if(!s)return;const d=parse(s),cls=byId(d.cls),list=logsOf(id).sort((a,b)=>(b.record_date||'').localeCompare(a.record_date||'')||b.id-a.id);
      document.querySelector('#modalBody').innerHTML=`<div class="ro-detail"><h2>${esc(d.no?d.no+'번 ':'')}${esc(s.title)}</h2><small>${esc(cls?.title||'')}</small><div id="roLogForm" class="ro-logform"><div class="ro-logrow"><input type="date" name="date" value="${esc(state.today)}" required><select name="cat">${ROSTER_CATS.map(c=>`<option>${c}</option>`).join('')}</select></div><textarea name="text" rows="3" maxlength="1000" placeholder="있었던 일을 짧게 적어 두세요" required></textarea><button type="button" class="primary" id="roLogAdd">기록 추가</button></div><div class="ro-logs">${list.map(l=>`<article class="ro-log"><div><time>${esc(l.record_date||'')}</time><span class="record-chip">${esc(parse(l).cat||'기타')}</span><button type="button" class="ro-dellog" data-ro-dellog="${l.id}" aria-label="기록 삭제">삭제</button></div><p>${esc(l.content||l.title)}</p></article>`).join('')||'<p class="ro-none">아직 기록이 없어요.</p>'}</div><div class="record-detail-actions"><button type="button" class="ghost" id="roDelStudent">학생 삭제</button></div></div>`;
      const dialog=document.querySelector('#modal');
      document.querySelector('#roLogAdd').onclick=async()=>{const box=document.querySelector('#roLogForm'),text=box.querySelector('[name=text]').value.trim();if(!text)return;state.rosterOpen=id;const saved=await put({title:text.slice(0,60),recordDate:box.querySelector('[name=date]').value,content:text,details:{type:'log',student:id,cat:box.querySelector('[name=cat]').value}});if(saved){dialog.close();toast('기록을 추가했습니다.');route(module,section)}};
      document.querySelectorAll('[data-ro-dellog]').forEach(b=>b.onclick=async()=>{if(!(await askConfirm('이 기록을 삭제할까요?','삭제')))return;state.rosterOpen=id;await del(b.dataset.roDellog);dialog.close();route(module,section)});
      document.querySelector('#roDelStudent').onclick=async()=>{if(!(await askConfirm(`${s.title} 학생과 모든 기록을 삭제할까요?`,'삭제')))return;for(const l of logsOf(id))await del(l.id);await del(id);dialog.close();route(module,section)};
      dialog.showModal();
    };
    root.querySelectorAll('[data-ro-student]').forEach(b=>b.onclick=()=>openStudent(b.dataset.roStudent));
    if(state.rosterOpen){const id=state.rosterOpen;state.rosterOpen=null;openStudent(id)}
  };
  const wireRotation = ({rotation,api,state,guard,toast,route,module,section}) => {
    const root=document.querySelector('#view');
    root.querySelectorAll('[data-rot-nav]').forEach(b=>b.onclick=()=>{const v=Number(b.dataset.rotNav);state.ttWeekOffset=v===0?0:(state.ttWeekOffset||0)+v;route(module,section)});
    root.querySelector('[data-rot-swap]')?.addEventListener('click',async()=>{const real=rotationType(rotation,state.today,state.today);if(await rotationSetThisWeek(api,guard,rotation,state.today,real==='1주'?'2주':'1주')){state.ttWeekOffset=0;toast('이번 주와 다음 주의 격주 수업을 서로 바꿨어요.');route(module,section)}});
    root.querySelectorAll('[data-rot-this]').forEach(b=>b.onclick=async()=>{if(await rotationSetThisWeek(api,guard,rotation,state.today,b.dataset.rotThis)){state.ttWeekOffset=0;toast(`이번 주를 ${b.dataset.rotThis}로 맞췄어요.`);route(module,section)}});
  };
  /* ---- 일일·월간 업무: 한 줄 입력, 중요도, 분류, 날짜별 묶음 ---- */
  const TK_CATS=['수업','업무','학생','회의','기타'], TK_PRIO=['없음','낮음','보통','높음'], TK_WD='일월화수목금토';
  const tkPad=n=>String(n).padStart(2,'0');
  const tkCat=c=>({도서관:'업무',행정:'업무',협의:'회의'}[c]||(TK_CATS.includes(c)?c:'기타'));
  const tkPrio=r=>{const p=parse(r).priority;return TK_PRIO.includes(p)?p:'없음'};
  const tkPrioN=r=>TK_PRIO.indexOf(tkPrio(r));
  const tkDone=r=>parse(r).status==='완료';
  const tkTime=r=>parse(r).time||'';
  const tkDayLabel=(d,today)=>{if(!d)return '기한 없음';const diff=Math.round((new Date(`${d}T12:00:00`)-new Date(`${today}T12:00:00`))/864e5),dt=new Date(`${d}T12:00:00`),base=`${dt.getMonth()+1}월 ${dt.getDate()}일 (${TK_WD[dt.getDay()]})`;return diff===0?`오늘 · ${base}`:diff===1?`내일 · ${base}`:diff===-1?`어제 · ${base}`:base};
  const parseTaskLine=(text,today)=>{
    let s=String(text||'').trim(),date='',time='',priority='',category='';
    s=s.replace(/!(높음|보통|낮음)/g,(m,k)=>{priority=k;return ' '});
    s=s.replace(/#(수업|업무|학생|회의|기타)/g,(m,k)=>{category=k;return ' '});
    s=s.replace(/(오전|오후)?\s*(\d{1,2})\s*시(?!간)(?:\s*(\d{1,2})\s*분|\s*(반))?/,(m,ap,h,min,half)=>{let H=Number(h);if(ap==='오후'&&H<12)H+=12;if(ap==='오전'&&H===12)H=0;if(!ap&&H>=1&&H<=6)H+=12;time=`${tkPad(H)}:${tkPad(Number(min||(half?30:0)))}`;return ' '});
    s=s.replace(/(^|\s)(\d{1,2}):(\d{2})(?=\s|$)/,(m,sp,h,min)=>{time=`${tkPad(Number(h))}:${min}`;return sp});
    s=s.replace(/(^|\s)(오늘|내일|모레|글피)(?=\s|$)/,(m,sp,w)=>{date=rotShift(today,{오늘:0,내일:1,모레:2,글피:3}[w]);return sp});
    s=s.replace(/(^|\s)(이번 ?주|다음 ?주|담주)?\s*([월화수목금토일])요일(?=\s|$)/,(m,sp,when,d)=>{const mon=rotMonday(today),idx=(TK_WD.indexOf(d)+6)%7,base=new Date(mon);base.setDate(mon.getDate()+idx+(when&&/다음|담/.test(when)?7:0));if(!when&&rotYmd(base)<today)base.setDate(base.getDate()+7);date=rotYmd(base);return sp});
    s=s.replace(/(^|\s)(\d{1,2})월\s*(\d{1,2})일(?=\s|$)|(^|\s)(\d{1,2})\/(\d{1,2})(?=\s|$)/,(m,sp1,mo1,da1,sp2,mo2,da2)=>{const mo=mo1||mo2,da=da1||da2;date=`${today.slice(0,4)}-${tkPad(Number(mo))}-${tkPad(Number(da))}`;return ' '});
    s=s.replace(/\s+/g,' ').trim();
    return {title:s||String(text||'').trim(),date,time,priority,category};
  };
  const tasksBody=(rows,state,section,esc,empty)=>{
    const today=state.today,monthly=false;
    const st=((state.tk??={})[section]??={filter:monthly?'이번 달':'오늘',cat:'전체',sort:'날짜',archive:false,tip:true});
    const live=rows.filter(r=>!parse(r).archived),archived=rows.filter(r=>parse(r).archived);
    const total=live.length,doneAll=live.filter(tkDone).length,pct=total?Math.round(doneAll/total*100):0;
    const mon=rotMonday(today),weekFrom=rotYmd(mon),weekTo=rotShift(weekFrom,6),monthKey=today.slice(0,7);
    const inFilter=r=>{const d=r.record_date||'',overdue=d&&d<today&&!tkDone(r);switch(st.filter){case '오늘':return d===today||overdue;case '이번 주':return (d>=weekFrom&&d<=weekTo)||overdue;case '이번 달':return d.startsWith(monthKey)||overdue;default:return st.filter.startsWith('day:')?d===st.filter.slice(4):true}};
    const pool=(st.archive?archived:live).filter(inFilter).filter(r=>st.cat==='전체'||tkCat(parse(r).category)===st.cat);
    const cmpDate=(a,b)=>(a.record_date||'9999').localeCompare(b.record_date||'9999')||tkTime(a).localeCompare(tkTime(b))||tkPrioN(b)-tkPrioN(a)||a.id-b.id;
    const cmp=st.sort==='우선순위'?(a,b)=>tkPrioN(b)-tkPrioN(a)||cmpDate(a,b):cmpDate;
    const open=pool.filter(r=>!tkDone(r)).sort(cmp),done=pool.filter(tkDone).sort(cmp);
    const row=r=>{const v=parse(r),n=tkPrioN(r);return `<div class="tk-row ${tkDone(r)?'done':''}" data-tk-row="${r.id}"><input type="checkbox" data-tk-check="${r.id}" ${tkDone(r)?'checked':''} aria-label="${esc(r.title)} 완료"><i class="prio ${n?'prio-'+n:'prio-0'}" title="중요도 ${tkPrio(r)}"></i><span class="tk-title" data-tk-title="${r.id}" title="더블클릭해서 고치기">${esc(r.title)}</span>${v.time?`<span class="tk-time">${esc(v.time)}</span>`:''}<span class="record-chip">${esc(tkCat(v.category))}</span>${st.archive?`<button type="button" class="tk-restore" data-tk-restore="${r.id}">되돌리기</button>`:''}${actions(r)}</div>`};
    const groups=[];const push=(key,label,cls)=>{let g=groups.find(x=>x.key===key);if(!g){g={key,label,cls,items:[]};groups.push(g)}return g};
    if(st.sort==='우선순위')push('all','우선순위 순','').items.push(...open);
    else for(const r of open){const d=r.record_date||'';(!d?push('none','기한 없음',''):d<today?push('over','지난 업무 (밀림)','over'):push(d,tkDayLabel(d,today),'')).items.push(r)}
    if(st.sort!=='우선순위'){const order=g=>g.key==='over'?'0':g.key==='none'?'z':g.key;groups.sort((a,b)=>order(a).localeCompare(order(b)))}
    const days=Array.from({length:7},(_,i)=>{const d=rotShift(weekFrom,i),list=live.filter(r=>r.record_date===d),openN=list.filter(r=>!tkDone(r)).length;return `<button type="button" class="tk-day ${d===today?'today':''} ${st.filter==='day:'+d?'on':''}" data-tk-day="${d}"><small>${TK_WD[(i+1)%7]}</small><b>${Number(d.slice(8))}</b><span>${openN?openN+'건':'·'}</span></button>`}).join('');
    const weekDone=live.filter(r=>r.record_date>=weekFrom&&r.record_date<=weekTo&&tkDone(r)).length;
    const chip=(attr,val,label,cur)=>`<button type="button" class="tk-chip ${cur===val?'on':''}" ${attr}="${esc(val)}">${label}</button>`;
    const filters=['오늘','이번 주','이번 달','전체'].map(f=>chip('data-tk-filter',f,f,st.filter)).join('')+`<button type="button" class="tk-chip ${st.sort==='우선순위'?'on':''}" data-tk-sort>! 우선순위 순</button>`;
    const cats=['전체',...TK_CATS].map(c=>chip('data-tk-cat',c,c,st.cat)).join('');
    const doneBlock=done.length?`<details class="tk-done" ${st.archive?'open':''}><summary>완료 ${done.length}건</summary>${done.map(row).join('')}</details>`:'';
    return `<div class="tk-wrap"><div class="tk-top"><h2>할 일</h2><div class="tk-progress" title="완료 ${doneAll} / 전체 ${total}"><i style="width:${pct}%"></i></div><span class="tk-pct">${doneAll}/${total} (${pct}%)</span><button type="button" class="ghost tk-arch-btn" data-tk-archview>${st.archive?'← 업무로 돌아가기':`보관함 ${archived.length}`}</button></div>
    <details class="tk-week"><summary><b>이번 주 한눈에</b><small>${weekFrom.slice(5).replace('-','/')}~${weekTo.slice(5).replace('-','/')}</small><span>완료 ${weekDone}</span></summary><div class="tk-days">${days}</div></details>
    <div class="tk-filters">${filters}</div><div class="tk-filters">${cats}</div>
    <form class="tk-add" id="tkAdd"><div class="tk-add-row"><input type="date" name="date" value="${esc(today)}" aria-label="날짜"><input type="text" name="text" placeholder="예: 내일 3시 회의 !높음 #업무 (자동 인식)" maxlength="200" required autocomplete="off"><button class="primary">+ 추가</button></div>
      <div class="tk-add-row opts"><input type="time" name="time" aria-label="시간"><span class="tk-prio-pick">우선순위 ${TK_PRIO.map((p,i)=>`<label class="tk-pp"><input type="radio" name="prio" value="${p}" ${i===0?'checked':''}><span><i class="prio ${i?'prio-'+i:'prio-0'}"></i>${p}</span></label>`).join('')}</span><select name="cat" aria-label="분류">${TK_CATS.map(c=>`<option>${c}</option>`).join('')}</select></div>
      ${st.tip?`<p class="tk-tip">✨ 한 줄로 빠르게! <b>내일 3시 회의 !높음 #업무</b>처럼 쓰면 날짜·시간·중요도·분류가 자동으로 들어가요. 업무를 더블클릭하면 제목을 바로 고칠 수 있어요. <button type="button" data-tk-tipoff aria-label="안내 닫기">×</button></p>`:''}</form>
    ${groups.length?groups.map(g=>`<section class="tk-group ${g.cls}"><h3>${esc(g.label)} <small>${g.items.length}</small></h3>${g.items.map(row).join('')}</section>`).join(''):(done.length?'':empty(st.archive?'보관한 업무가 없어요.':'이 조건에 맞는 업무가 없어요. 위에서 한 줄로 추가해 보세요.'))}
    ${doneBlock}
    ${!st.archive&&doneAll?`<div class="tk-foot"><button type="button" class="ghost" data-tk-archive>완료한 업무 모두 보관함으로 (${doneAll}건)</button></div>`:''}</div>`;
  };
  const wireTasks=({rows,module,section,api,state,guard,toast,route,esc})=>{
    const root=document.querySelector('#view'),byId=id=>rows.find(r=>r.id===Number(id)),st=state.tk[section];
    const put=(row,patch)=>guard(()=>api.saveRecord({id:row.id,module,section,title:patch.title??row.title,recordDate:patch.date??(row.record_date||''),amount:row.amount,content:row.content||'',details:{...parse(row),...(patch.details||{})}}));
    const set=(k,v)=>{st[k]=v;route(module,section)};
    root.querySelectorAll('[data-tk-filter]').forEach(b=>b.onclick=()=>set('filter',b.dataset.tkFilter));
    root.querySelectorAll('[data-tk-cat]').forEach(b=>b.onclick=()=>set('cat',b.dataset.tkCat));
    root.querySelectorAll('[data-tk-day]').forEach(b=>b.onclick=()=>set('filter',st.filter==='day:'+b.dataset.tkDay?'오늘':'day:'+b.dataset.tkDay));
    root.querySelector('[data-tk-sort]')?.addEventListener('click',()=>set('sort',st.sort==='우선순위'?'날짜':'우선순위'));
    root.querySelector('[data-tk-archview]')?.addEventListener('click',()=>set('archive',!st.archive));
    root.querySelector('[data-tk-tipoff]')?.addEventListener('click',()=>set('tip',false));
    root.querySelectorAll('[data-tk-check]').forEach(b=>b.onchange=async()=>{const r=byId(b.dataset.tkCheck);if(r&&await put(r,{details:{status:b.checked?'완료':'예정'}}))route(module,section)});
    root.querySelectorAll('[data-tk-restore]').forEach(b=>b.onclick=async()=>{const r=byId(b.dataset.tkRestore);if(r&&await put(r,{details:{archived:false}})){toast('업무로 되돌렸어요.');route(module,section)}});
    root.querySelector('[data-tk-archive]')?.addEventListener('click',async()=>{const list=rows.filter(r=>tkDone(r)&&!parse(r).archived);if(!list.length||!(await askConfirm(`완료한 업무 ${list.length}건을 보관함으로 옮길까요?\n보관함에서 되돌릴 수 있어요.`,'옮기기')))return;for(const r of list)await put(r,{details:{archived:true}});toast(`${list.length}건을 보관함으로 옮겼어요.`);route(module,section)});
    root.querySelectorAll('[data-tk-title]').forEach(el=>el.ondblclick=()=>{
      const r=byId(el.dataset.tkTitle);if(!r)return;const input=document.createElement('input');input.type='text';input.className='tk-edit';input.value=r.title;input.maxLength=200;el.replaceWith(input);input.focus();input.select();
      let finished=false;const finish=async save=>{if(finished)return;finished=true;const v=input.value.trim();if(save&&v&&v!==r.title){if(await put(r,{title:v}))toast('제목을 고쳤어요.')}route(module,section)};
      input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();finish(true)}else if(e.key==='Escape'){e.preventDefault();finish(false)}});input.addEventListener('blur',()=>finish(true));
    });
    root.querySelector('#tkAdd')?.addEventListener('submit',async e=>{
      e.preventDefault();const f=new FormData(e.target),p=parseTaskLine(f.get('text'),state.today);if(!p.title)return;
      const prio=p.priority||String(f.get('prio')||'없음'),cat=p.category||String(f.get('cat')||'기타'),time=p.time||String(f.get('time')||''),date=p.date||String(f.get('date')||'');
      const ok=await guard(()=>api.saveRecord({module,section,title:p.title,recordDate:date,amount:null,content:'',details:{time,priority:prio,category:cat,status:'예정'}}));
      if(ok){if(date&&st.filter==='오늘'&&date!==state.today)st.filter='전체';toast(date?`${date.slice(5).replace('-','/')} 업무로 추가했어요.`:'기한 없는 업무로 추가했어요.');route(module,section)}
    });
  };
  /* ---- 홍보물: 파일을 끌어다 놓으면 카드가 자동으로 만들어진다 ---- */
  const FILE_EXT=['.png','.jpg','.jpeg','.webp','.gif','.pdf','.hwp','.hwpx','.doc','.docx','.xls','.xlsx','.ppt','.pptx','.txt','.md'];
  const wireFileDrop = ({module,section,api,state,toast,route,plan}) => {
    const main=document.querySelector('.workspace-main');if(!main)return;
    const first=(plan.fields.find(f=>f[0]==='status')?.[3]||'').split('|')[0]||'';
    main.insertAdjacentHTML('afterbegin',`<div class="file-drop" id="fileDrop" tabindex="0" role="button" aria-label="파일 끌어다 놓기 또는 선택"><b>📎 파일을 여기에 끌어다 놓으세요</b><span>${plan.files?'한글·PDF·문서·이미지 파일을 놓으면 이 폴더에 파일이 추가돼요. 눌러서 파일을 고를 수도 있어요.':'PDF·JPG·PNG·한글·문서 파일을 놓으면 홍보물 카드가 자동으로 만들어져요. 이미 있는 카드 위에 놓으면 그 카드에 첨부돼요. 눌러서 파일을 고를 수도 있어요.'}</span><input type="file" id="fileDropInput" multiple hidden accept="${FILE_EXT.join(',')}"></div>`);
    const zone=main.querySelector('#fileDrop'),input=main.querySelector('#fileDropInput'),ext=name=>(String(name).match(/\.[^.]+$/)||[''])[0].toLowerCase();
    const handle=async(files,cardId)=>{
      const list=[...files];if(!list.length)return;let made=0,attached=0;const failed=[];
      for(const file of list){
        if(!FILE_EXT.includes(ext(file.name))){failed.push(`${file.name} (지원하지 않는 형식)`);continue}
        if(file.size>10*1024*1024){failed.push(`${file.name} (10MB 초과)`);continue}
        try{
          let recordId=cardId;
          if(!recordId){const title=file.name.replace(/\.[^.]+$/,'').slice(0,100)||file.name,saved=await api.saveRecord({module,section,title,recordDate:state.today,amount:null,content:'',details:plan.files?{}:{status:first,channel:'교내 게시'}});recordId=Number(saved.lastInsertRowid);made++}
          else attached++;
          await api.addAttachment({recordId,fileName:file.name,mimeType:file.type,bytes:new Uint8Array(await file.arrayBuffer())});
        }catch(error){failed.push(`${file.name} (${error.message||'오류'})`)}
      }
      const done=[made?`${plan.files?'새 파일':'새 홍보물'} ${made}개`:'',attached?`기존 카드에 ${attached}개 첨부`:''].filter(Boolean).join(' · ');
      if(done)toast(done+'를 추가했어요.');
      if(failed.length)toast(`넣지 못한 파일: ${failed.join(', ')}`,true);
      route(module,section);
    };
    const hasFiles=e=>[...(e.dataTransfer?.types||[])].includes('Files');
    const clearTargets=()=>{zone.classList.remove('over');main.querySelectorAll('.file-target').forEach(c=>c.classList.remove('file-target'))};
    for(const type of ['dragenter','dragover'])main.addEventListener(type,e=>{if(!hasFiles(e))return;e.preventDefault();zone.classList.add('over');const card=e.target.closest?.('[data-board-card]');main.querySelectorAll('.board-item').forEach(c=>c.classList.toggle('file-target',c===card))});
    main.addEventListener('dragleave',e=>{if(!main.contains(e.relatedTarget))clearTargets()});
    main.addEventListener('drop',e=>{if(!hasFiles(e))return;e.preventDefault();const card=e.target.closest?.('[data-board-card]');clearTargets();handle(e.dataTransfer.files,card?Number(card.dataset.boardCard):0)});
    zone.onclick=()=>input.click();zone.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();input.click()}};
    input.onchange=()=>{handle(input.files,0);input.value=''};
    main.querySelectorAll('[data-ft-open],[data-ft-save]').forEach(b=>b.onclick=async e=>{e.stopPropagation();try{const files=await api.listAttachments(Number(b.dataset.ftOpen||b.dataset.ftSave));if(!files[0]){toast('첨부된 파일이 없어요.',true);return}if(b.dataset.ftSave!==undefined)await api.saveAttachmentAs(files[0].id);else await api.openAttachment(files[0].id)}catch(error){toast(error.message||'파일을 열지 못했어요.',true)}});
    main.querySelectorAll('[data-poster-thumb]').forEach(async el=>{
      if(!Number(el.dataset.count))return;
      try{const files=await api.listAttachments(Number(el.dataset.posterThumb)),img=files.find(isImg);
        if(img){const url=await api.attachmentData(img.id);if(url){el.innerHTML='';const tag=new Image();tag.src=url;tag.alt='';el.append(tag)}}
        else if(files[0]){const span=el.querySelector('span'),x=(ext(files[0].file_name).slice(1)||'파일').toLowerCase();el.dataset.ext=x;if(span)span.textContent=x.toUpperCase()}
      }catch{}
    });
  };
  const DUTY_SLOTS=['아침','점심시간','방과 후'], DUTY_DAYS=['월','화','수','목','금'];
  const dutyBody = (rows,esc) => {
    const placed=rows.filter(r=>DUTY_DAYS.includes(parse(r).weekday)&&DUTY_SLOTS.includes(parse(r).slot)), loose=rows.filter(r=>!placed.includes(r));
    const names=[...new Set(rows.map(r=>r.title))].length;
    const chip=row=>`<span class="duty-chip" draggable="true" data-duty="${row.id}">${esc(row.title)}<button type="button" data-duty-del="${row.id}" aria-label="${esc(row.title)} 삭제">×</button></span>`;
    return `<p class="board-hint">칸에 이름을 쓰고 Enter를 누르세요. 이름표를 끌어 다른 칸으로 옮길 수 있어요. 학생 개인정보 입력에 주의하세요. (${names}명 배정)</p><div class="record-table-wrap"><table class="duty-table"><thead><tr><th></th>${DUTY_DAYS.map(d=>`<th>${d}</th>`).join('')}</tr></thead><tbody>${DUTY_SLOTS.map(slot=>`<tr><th>${slot}</th>${DUTY_DAYS.map(day=>`<td data-duty-cell data-weekday="${day}" data-slot="${slot}">${placed.filter(r=>parse(r).weekday===day&&parse(r).slot===slot).map(chip).join('')}<input class="duty-add" placeholder="+ 이름" maxlength="20" aria-label="${day}요일 ${slot} 이름 추가"></td>`).join('')}</tr>`).join('')}</tbody></table></div>${loose.length?`<section class="record-legacy"><h3>요일·시간대 미지정</h3><div class="duty-loose">${loose.map(chip).join('')}</div></section>`:''}`;
  };
  const wirePlanner = (kind,{rows,module,section,api,state,guard,toast,route}) => {
    const root=document.querySelector('#view'), byId=id=>rows.find(r=>r.id===Number(id));
    const save=async(row,patch,message)=>{const details={...parse(row),...(patch.details||{})};const ok=await guard(()=>api.saveRecord({id:row.id,module,section,title:row.title,recordDate:'recordDate' in patch?patch.recordDate:(row.record_date||''),amount:row.amount,content:row.content||'',details}));if(ok){if(message)toast(message);route(module,section)}};
    const dropZone=(el,onDrop)=>{el.addEventListener('dragover',e=>{e.preventDefault();el.classList.add('drop-target')});el.addEventListener('dragleave',()=>el.classList.remove('drop-target'));el.addEventListener('drop',e=>{e.preventDefault();el.classList.remove('drop-target');const id=e.dataTransfer.getData('text/plain');if(id)onDrop(byId(id))})};
    {
      root.querySelectorAll('[data-duty]').forEach(el=>el.addEventListener('dragstart',e=>{e.dataTransfer.setData('text/plain',el.dataset.duty);e.dataTransfer.effectAllowed='move'}));
      root.querySelectorAll('[data-duty-cell]').forEach(cell=>dropZone(cell,row=>{if(row)save(row,{details:{weekday:cell.dataset.weekday,slot:cell.dataset.slot}},`${row.title} → ${cell.dataset.weekday}요일 ${cell.dataset.slot}`)}));
      root.querySelectorAll('.duty-add').forEach(input=>input.addEventListener('keydown',async e=>{if(e.key!=='Enter')return;e.preventDefault();const name=input.value.trim();if(!name)return;const cell=input.closest('[data-duty-cell]');const ok=await guard(()=>api.saveRecord({module,section,title:name,recordDate:'',amount:null,content:'',details:{weekday:cell.dataset.weekday,slot:cell.dataset.slot}}));if(ok)route(module,section)}));
      root.querySelectorAll('[data-duty-del]').forEach(btn=>btn.onclick=async()=>{const row=byId(btn.dataset.dutyDel);if(!row||!(await askConfirm(`${row.title} 학생을 순번표에서 뺄까요?`)))return;if(await guard(()=>api.deleteRecord(row.id,module,section)))route(module,section)});
    }
  };
  async function render({module,section,api,state,esc,guard,toast,empty,route}) {
    section=section||aliases[module];const plan=plans[module]?.[section]||plans[module]?.[aliases[module]];
    if(!plan)return;
    const rows=await guard(()=>api.listRecords(module,module==='memo'?'':section));if(!rows)return;
    const rotation=plan.kind==='timetable'?await rotationEnsure(api,guard,(await guard(()=>api.listRecords('rotation','격주')))||[],rows,state.today):[];
    const selected=state.recordSelectedDate||state.today,month=state.recordMonth||selected.slice(0,7);
    const schedules=module==='calendar'?await guard(()=>api.listMonthSchedules(month)):[];
    const calOn=(state.calLayers??={s:true,e:true,t:true});
    let calEvents=[],calTasks=[];
    if(module==='calendar'){
      const evs=await Promise.all([guard(()=>api.listRecords('events','일반행사')),guard(()=>api.listRecords('events','월간프로그램'))]);
      calEvents=evs.flatMap(x=>x||[]).filter(r=>r.record_date);
      calTasks=((await guard(()=>api.listRecords('journal','일일 업무')))||[]).filter(r=>r.record_date&&!parse(r).archived);
    }
    const calLayers={on:calOn,events:calEvents,tasks:calTasks,show:module==='calendar'};
    const quickMemos=module==='memo'?await guard(()=>api.listMemos()):[];
    if(schedules===undefined||quickMemos===undefined)return;
    const dateLabel=plan.kind==='timetable'?'적용 날짜':plan.kind==='notes'?'작성 날짜':plan.kind==='inventory'?'기록 날짜':'날짜';
    const attachmentField=plan.attachments?`<div class="record-upload"><label for="recordFiles">파일 첨부</label><input id="recordFiles" type="file" multiple accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.hwp,.hwpx,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.md"><small>이미지·PDF·한글·Office 문서, 파일당 10MB 이하. SQLite에 로컬 저장됩니다.</small><div id="recordAttachments" class="record-attachment-list"></div></div>`:'';
    const form=`<form id="recordForm" class="record-form"><input type="hidden" name="id"><div class="record-form-intro"><span>새 기록</span><h3>${esc(section)}</h3><p>${esc(plan.prompt)}</p></div><label class="record-field"><span>제목 *</span><input name="title" required maxlength="120" placeholder="${esc(section)} 이름"></label><label class="record-field"><span>${dateLabel}</span><input name="recordDate" type="date" value="${esc(selected)}"></label><div class="record-field-grid">${plan.fields.map(f=>fieldHtml(f,esc)).join('')}</div><label class="record-field"><span>상세 내용</span><textarea name="content" rows="4" placeholder="필요한 내용을 적으세요."></textarea></label>${attachmentField}<div class="record-form-actions"><button type="submit" class="primary" id="recordSubmit">기록 저장</button><button type="button" class="ghost" id="recordCancel" hidden>수정 취소</button></div><small class="record-local">이 학교의 기록은 이 PC에만 저장됩니다.</small></form>`;
    let body;
    if(plan.kind==='calendar')body=calendar(rows,selected,month,plan,esc,empty,schedules,calLayers);
    else if(plan.kind==='timetable')body=timetable(rows,esc,empty,rotation,state);
    else if(plan.kind==='ledger')body=ledger(rows,plan,esc,empty);
    else if(plan.kind==='inventory')body=inventory(rows,plan,esc,empty);
    else if(plan.kind==='board')body=board(rows,plan,esc,empty);
    else if(plan.kind==='day'){const dayRows=rows.filter(r=>r.record_date===selected||!r.record_date),tab=state.journalStatusTab||'전체',filtered=tab==='전체'?dayRows:dayRows.filter(row=>(parse(row).status||'예정')===tab);body=`<div class="period-filter"><label>살펴볼 날짜 <input id="recordPeriodDate" type="date" value="${esc(selected)}"></label><span>${dayRows.length}건</span></div><div class="journal-tabs" role="tablist" aria-label="업무 진행 상태">${['전체','예정','진행 중','완료'].map(status=>`<button type="button" role="tab" data-journal-tab="${status}" aria-selected="${tab===status}"><span>${status}</span><b>${status==='전체'?dayRows.length:dayRows.filter(row=>(parse(row).status||'예정')===status).length}</b></button>`).join('')}</div>${timeline(filtered,plan,esc,empty,true)}`;}
    else if(plan.kind==='month')body=`<div class="period-filter"><label>살펴볼 달 <input id="recordPeriodMonth" type="month" value="${esc(month)}"></label><span>${rows.filter(r=>r.record_date?.startsWith(month)).length}건</span></div>${timeline(rows.filter(r=>r.record_date?.startsWith(month)||!r.record_date),plan,esc,empty)}`;
    else if(plan.kind==='months')body=monthsBody(rows,state,esc,empty).replace('%TABS%',eventTabs(section,state,esc));
    else if(plan.kind==='tasks')body=tasksBody(rows,state,section,esc,empty);
    else if(plan.kind==='roster')body=rosterBody(rows,state,esc,empty);
    else if(plan.kind==='duty')body=dutyBody(rows,esc);
    else body=cards(rows,plan,esc,empty);
    if(module==='events'&&plan.kind!=='months')body=eventTabs(section,state,esc)+body;
    if(plan.kind==='notes'&&quickMemos.length)body+=`<section class="record-legacy"><h3>홈에서 빠르게 쓴 메모</h3><div class="record-card-grid">${quickMemos.map(row=>`<article class="record-item note-cream"><div class="record-item-top"><time>${esc(row.updated_at||'')}</time><button type="button" class="quick-memo-delete" data-quick-memo="${row.id}">삭제</button></div><p>${esc(row.body)}</p></article>`).join('')}</div></section>`;
    const className=plan.kind==='calendar'?'record-workspace calendar-workspace':`record-workspace ${plan.kind}-workspace`;
    document.querySelector('#view').innerHTML=`<div class="${className}"><div class="workspace-head"><div><span class="workspace-kicker">${esc(module.toUpperCase())} / ${esc(section)}</span><h2>${esc(plan.heading)}</h2><p>${esc(plan.prompt)}</p></div><div class="workspace-count"><strong>${rows.length}</strong><span>개 기록</span></div><button type="button" class="primary" id="recordCreate">+ ${plan.kind==='calendar'?(plan.noun||'일정'):'기록'} 만들기</button></div><div class="workspace-layout"><section class="workspace-main">${body}</section></div></div><dialog class="${className} record-editor-dialog" id="recordEditorDialog"><div class="record-dialog-head"><strong>${plan.kind==='calendar'?(plan.noun||'일정'):'기록'} 만들기</strong><button type="button" data-record-close aria-label="닫기">×</button></div><div class="workspace-editor">${form}</div></dialog>${plan.kind==='calendar'?`<dialog class="${className} calendar-day-dialog" id="calendarDayDialog"><div class="record-dialog-head"><strong id="calendarDayTitle"></strong><button type="button" data-day-close aria-label="닫기">×</button></div><div class="calendar-day-list" id="calendarDayList"></div><button type="button" class="primary" id="calendarDayAdd">+ 새 ${plan.noun||'일정'} 추가</button></dialog>`:''}`;
    if(module==='training'&&section==='연수'&&api.trainingSummary)api.trainingSummary().then(r=>{const head=document.querySelector('.workspace-head');if(!r||!head||document.querySelector('.training-summary'))return;const q=r.required||{},el=document.createElement('div');el.className='training-summary'+(q.missed&&q.missed.length?' warn':'');el.innerHTML=`<strong>${esc(r.year)}년 이수 ${esc(r.hours)}시간</strong><span>이수한 연수 ${esc(r.doneCount)}개 · 필수 ${esc(q.done||0)}/${esc(q.total||0)} 이수</span>${q.missed&&q.missed.length?`<span class="req">놓친 필수: ${q.missed.map(x=>esc(x.title+' ('+Number(x.date.slice(5,7))+'/'+Number(x.date.slice(8,10))+')')).join(', ')}</span>`:''}${q.ahead&&q.ahead.length?`<span>남은 필수: ${q.ahead.map(x=>esc(x.title+' ('+Number(x.date.slice(5,7))+'/'+Number(x.date.slice(8,10))+')')).join(', ')}</span>`:''}`;head.after(el);}).catch(()=>{});
    if(plan.kind==='timetable')wireRotation({rotation,api,state,guard,toast,route,module,section});
    if(plan.kind==='tasks')wireTasks({rows,module,section,api,state,guard,toast,route,esc});
    if(plan.kind==='roster')wireRoster({rows,module,section,api,state,guard,toast,route,esc});
    if(plan.kind==='duty')wirePlanner(plan.kind,{rows,module,section,api,state,guard,toast,route});
    const formEl=document.querySelector('#recordForm');
    const editorDialog=document.querySelector('#recordEditorDialog');
    const openEditor=(row=null,date='')=>{formEl.reset();formEl.elements.namedItem('id').value='';formEl.elements.namedItem('recordDate').value=date||state.recordSelectedDate||selected;document.querySelector('#recordSubmit').textContent='기록 저장';document.querySelector('#recordCancel').hidden=true;document.querySelector('#recordAttachments')?.replaceChildren();if(row){const data={...parse(row),id:row.id,title:row.title,recordDate:row.record_date||'',amount:row.amount??'',content:row.content||''};if(plan.kind==='timetable'&&(data.week==='1주'||data.week==='2주')){data.weekStart=data.week===rotationType(rotation,state.today,state.today)?'이번 주부터':'다음 주부터';data.week='격주'}
      for(const [key,value] of Object.entries(data)){const input=formEl.elements.namedItem(key);if(input)input.value=value}document.querySelector('#recordSubmit').textContent='수정 저장';document.querySelector('#recordCancel').hidden=false;showAttachments(row.id)}editorDialog.querySelector('.record-dialog-head strong').textContent=row?'기록 수정':plan.kind==='calendar'?`${plan.noun||'일정'} 만들기`:'기록 만들기';const weekPick=formEl.elements.namedItem('week'),startBox=formEl.elements.namedItem('weekStart')?.closest('.record-field');if(weekPick&&startBox){startBox.hidden=weekPick.value!=='격주';weekPick.onchange=()=>{startBox.hidden=weekPick.value!=='격주'}}
      editorDialog.showModal();formEl.elements.namedItem('title').focus()};
    document.querySelector('#recordCreate').onclick=()=>openEditor();
    document.querySelectorAll('[data-board-add]').forEach(el=>{const open=()=>{openEditor();const s=formEl.elements.namedItem('status');if(s)s.value=el.dataset.boardAdd};el.onclick=open;el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}}});
    if(plan.kind==='board'&&plan.attachments)wireFileDrop({module,section,api,state,toast,route,plan});
    document.querySelectorAll('[data-month-add]').forEach(button=>button.onclick=()=>openEditor(null,button.dataset.monthAdd+'-01'));
    if(plan.kind==='months'){
      const money=n=>Number(n||0).toLocaleString()+'원',WD='일월화수목금토';
      const openMonthPost=async(key,focusId)=>{
        const [yy,mm]=key.split('-').map(Number),list=rows.filter(r=>r.record_date?.startsWith(key)).sort((a,b)=>a.record_date.localeCompare(b.record_date)||a.id-b.id);
        const files=await Promise.all(list.map(r=>plan.attachments?guard(()=>api.listAttachments(r.id)):[]));if(files.some(f=>f===undefined))return;
        const sum=list.reduce((n,r)=>n+Number(parse(r).budget||0),0);
        const post=(r,i)=>{const d=parse(r),dt=new Date(r.record_date+'T12:00:00'),chips=plan.fields.map(([k,label])=>{let v=d[k];if(!v)return '';if(k==='budget')v=money(v);return `<span class="record-chip"><b>${esc(label)}</b> ${esc(v)}</span>`}).join('');
          return `<article class="mp-post" data-mp="${r.id}"><header><span class="mp-date"><b>${dt.getDate()}</b>${WD[dt.getDay()]}요일</span><h3>${esc(r.title)}</h3></header>${chips?`<div class="record-chips">${chips}</div>`:''}<p class="mp-body ${r.content?'':'none'}">${r.content?esc(r.content):'적힌 내용이 없어요. 수정에서 내용을 적어 보세요.'}</p>${filesHtml(files[i],esc,'data-mp-file')}<footer><button type="button" class="ghost" data-mp-edit="${r.id}">수정</button></footer></article>`};
        const dialog=document.querySelector('#modal');
        document.querySelector('#modalBody').innerHTML=`<div class="mp-wrap" style="--mc:${MONTH_COLORS[mm]}"><div class="mp-head"><div><span class="workspace-kicker">${yy}년 · 행사</span><h2>${mm}월 행사</h2></div><span class="mp-sum"><b>${list.length}</b>개 행사<br>예산 ${money(sum)}</span></div>${list.map(post).join('')||'<p class="mp-empty">아직 등록된 행사가 없어요.</p>'}<div class="mp-foot"><button type="button" class="primary" id="mpAdd">+ ${mm}월 행사 추가</button></div></div>`;
        document.querySelectorAll('[data-mp-file]').forEach(b=>b.onclick=()=>guard(()=>api.openAttachment(Number(b.dataset.mpFile))));
        document.querySelectorAll('[data-mp-edit]').forEach(b=>b.onclick=()=>{dialog.close();document.querySelector(`[data-edit="${b.dataset.mpEdit}"]`)?.click()});
        document.querySelector('#mpAdd').onclick=()=>{dialog.close();openEditor(null,key+'-01')};
        dialog.showModal();loadImgs(document.querySelector('#modalBody'),api);
        const target=focusId&&document.querySelector(`[data-mp="${focusId}"]`);if(target){target.classList.add('focus');target.scrollIntoView({block:'start'})}
      };
      document.querySelectorAll('[data-mo-open]').forEach(sec=>{sec.onclick=e=>{if(e.target.closest('button'))return;openMonthPost(sec.dataset.moOpen,e.target.closest('[data-mo-ev]')?.dataset.moEv)};sec.onkeydown=e=>{if(e.target===sec&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openMonthPost(sec.dataset.moOpen)}}});
    }
    document.querySelectorAll('[data-ev-tab]').forEach(button=>button.onclick=()=>route('events',button.dataset.evTab));
    editorDialog.querySelector('[data-record-close]').onclick=()=>editorDialog.close();
    const showAttachments=async recordId=>{
      const target=document.querySelector('#recordAttachments');if(!target)return;
      const files=await guard(()=>api.listAttachments(recordId));if(!files)return;
      target.innerHTML=files.map(file=>`<div class="record-attachment" data-attachment="${file.id}"><span title="${esc(file.file_name)}">${esc(file.file_name)}</span><small>${Math.ceil(file.size_bytes/1024)}KB</small><button type="button" data-file-open="${file.id}">열기</button><button type="button" data-file-save="${file.id}">사본</button><button type="button" data-file-delete="${file.id}">삭제</button></div>`).join('');
      target.querySelectorAll('[data-file-open]').forEach(button=>button.onclick=()=>guard(()=>api.openAttachment(Number(button.dataset.fileOpen))));
      target.querySelectorAll('[data-file-save]').forEach(button=>button.onclick=()=>guard(()=>api.saveAttachmentAs(Number(button.dataset.fileSave))));
      target.querySelectorAll('[data-file-delete]').forEach(button=>button.onclick=async()=>{if(!(await askConfirm('이 첨부파일을 삭제할까요?')))return;await guard(()=>api.deleteAttachment(Number(button.dataset.fileDelete)));showAttachments(recordId)});
    };
    const openCalendarDay=date=>{
      const dialog=document.querySelector('#calendarDayDialog');if(!dialog)return;
      state.recordSelectedDate=date;document.querySelector('#calendarDayTitle').textContent=new Date(`${date}T12:00:00`).toLocaleDateString('ko-KR',{month:'long',day:'numeric',weekday:'long'});
      const list=dialog.querySelector('#calendarDayList'),all=calItems(date,rows,schedules,{on:{s:true,e:true,t:true},events:calEvents,tasks:calTasks});
      const entry=it=>{
        if(it.src==='rec')return `<article class="calendar-day-entry k-s${it.req?' req':''}"><div><span class="kdot k-s"></span><strong>${esc(it.title)}</strong><span>${esc(it.time||'종일')} ${parse(it.row).endTime?'~ '+esc(parse(it.row).endTime):''}</span></div>${it.row.content?`<p>${esc(it.row.content)}</p>`:''}<div class="record-actions"><button type="button" data-calendar-edit="${it.row.id}">수정</button><button type="button" data-calendar-delete="${it.row.id}">삭제</button></div></article>`;
        if(it.src==='sch')return `<article class="calendar-day-entry k-s"><div><span class="kdot k-s"></span><strong>${esc(it.title)}</strong><span>${esc(it.time||'종일')}</span>${it.row.source==='google'?'<span class="g-tag">Google</span>':it.row.source==='neis'?'<span class="g-tag n-tag">학사</span>':''}</div>${it.row.source?'':`<div class="record-actions"><button type="button" data-sch-delete="${it.row.id}">삭제</button></div>`}</article>`;
        if(it.src==='evt')return `<article class="calendar-day-entry k-e"><div><span class="kdot k-e"></span><strong>${esc(it.title)}</strong><span>행사</span></div><div class="record-actions"><button type="button" data-evt-open>행사 보기</button></div></article>`;
        return `<article class="calendar-day-entry k-t ${it.done?'done':''}"><label class="cal-task"><input type="checkbox" data-cal-task="${it.row.id}" ${it.done?'checked':''}><span class="kdot k-t"></span><strong>${esc(it.title)}</strong></label><span>${esc(it.time||'')}</span></article>`;
      };
      list.innerHTML=all.length?all.map(entry).join(''):empty(plan.noun?`이날 ${plan.noun}${josa(plan.noun,'이','가')} 없어요.`:'이날 등록된 일정·행사·업무가 없어요.');
      const reopen=()=>{state.calReopen=date;route(module,section)};
      list.querySelectorAll('[data-calendar-edit]').forEach(button=>button.onclick=()=>{dialog.close();openEditor(rows.find(row=>row.id===Number(button.dataset.calendarEdit)))});
      list.querySelectorAll('[data-calendar-delete]').forEach(button=>button.onclick=async()=>{if(!(await askConfirm(plan.noun?`이 ${plan.noun}${josa(plan.noun,'을','를')} 삭제할까요?`:'이 일정을 삭제할까요?')))return;if(await guard(()=>api.deleteRecord(Number(button.dataset.calendarDelete),module,section))){toast(plan.noun?`${plan.noun}${josa(plan.noun,'을','를')} 삭제했습니다.`:'일정을 삭제했습니다.');reopen()}});
      list.querySelectorAll('[data-sch-delete]').forEach(button=>button.onclick=async()=>{if(!(await askConfirm('이 일정을 삭제할까요?')))return;if(await guard(()=>api.deleteSchedule(Number(button.dataset.schDelete))))reopen()});
      list.querySelectorAll('[data-evt-open]').forEach(button=>button.onclick=()=>{dialog.close();route('events','일반행사')});
      list.querySelectorAll('[data-cal-task]').forEach(box=>box.onchange=async()=>{await guard(()=>api.toggleTask(Number(box.dataset.calTask)));reopen()});
      if(plan.noun){   // 연수 달력: 빠른 추가(일정·할 일·행사) 대신 연수 추가 버튼만
        const add=dialog.querySelector('#calendarDayAdd');add.textContent=`+ 이날 ${plan.noun} 추가`;add.onclick=()=>{dialog.close();openEditor(null,date)};
        dialog.querySelector('[data-day-close]').onclick=()=>dialog.close();if(!dialog.open)dialog.showModal();return;
      }
      if(!dialog.querySelector('#calDayQuick')){
        dialog.querySelector('#calendarDayAdd').insertAdjacentHTML('beforebegin','<form class="cal-day-quick today-quick" id="calDayQuick" autocomplete="off"><div class="today-kind" role="group" aria-label="추가 종류"><button type="button" class="on" data-quick-kind="sched">일정</button><button type="button" data-quick-kind="task">할 일</button><button type="button" data-quick-kind="event">행사</button></div><input name="title" placeholder="일정 추가 (예: 3시 학부모 상담)" required><button>추가</button></form>');
      }
      const quick=dialog.querySelector('#calDayQuick'),qInput=quick.elements.title;let kind='sched';
      const hints={sched:'일정 추가 (예: 3시 학부모 상담)',task:'할 일 추가 (예: 도서 정리 !높음)',event:'행사 추가 (예: 독서의 달 개막식)'};
      quick.querySelectorAll('[data-quick-kind]').forEach(b=>b.onclick=()=>{kind=b.dataset.quickKind;quick.querySelectorAll('[data-quick-kind]').forEach(x=>x.classList.toggle('on',x===b));qInput.placeholder=hints[kind];qInput.focus()});
      quick.querySelectorAll('[data-quick-kind]').forEach(x=>x.classList.toggle('on',x.dataset.quickKind==='sched'));qInput.value='';qInput.placeholder=hints.sched;
      quick.onsubmit=async e=>{e.preventDefault();const p=parseTaskLine(String(qInput.value||''),state.today),when=p.date||date;if(!p.title)return;let ok;
        if(kind==='sched')ok=await guard(()=>api.saveSchedule({title:p.title,eventDate:when,startTime:p.time||'',endTime:'',kind:'업무',notes:''}));
        else if(kind==='task')ok=await guard(()=>api.saveRecord({module:'journal',section:'일일 업무',title:p.title,recordDate:when,amount:null,content:'',details:{time:p.time||'',priority:p.priority||'없음',category:p.category||'기타',status:'예정'}}));
        else ok=await guard(()=>api.saveRecord({module:'events',section:'일반행사',title:p.title,recordDate:when,amount:null,content:'',details:{status:'기획'}}));
        if(ok!==undefined){toast('추가했어요.');state.calReopen=when;route(module,section)}};
      dialog.querySelector('#calendarDayAdd').textContent='+ 자세히 적어서 추가';
      dialog.querySelector('#calendarDayAdd').onclick=()=>{dialog.close();openEditor(null,date)};
      dialog.querySelector('[data-day-close]').onclick=()=>dialog.close();
      if(!dialog.open)dialog.showModal();
    };
    if(plan.kind==='board'){
      const statuses=(plan.fields.find(field=>field[0]==='status')?.[3]||'').split('|').filter(Boolean);
      const moveStage=async(id,status)=>{
        const row=rows.find(item=>item.id===Number(id));if(!row||!statuses.includes(status))return;
        const details={...parse(row),status};if((parse(row).status||statuses[0])===status)return;
        const saved=await guard(()=>api.saveRecord({id:row.id,module,section,title:row.title,recordDate:row.record_date||'',amount:row.amount,content:row.content||'',details}));
        if(saved){const dialog=document.querySelector('#modal');if(dialog.open)dialog.close();toast(`${status} 단계로 옮겼습니다.`);route(module,section)}
      };
      const openDetail=async id=>{
        const row=rows.find(item=>item.id===Number(id));if(!row)return;
        const details=parse(row),status=details.status||statuses[0],next=statuses[statuses.indexOf(status)+1];
        const files=plan.attachments?await guard(()=>api.listAttachments(row.id)):[];if(files===undefined)return;
        const fields=plan.fields.filter(([key])=>key!=='status').map(([key,label])=>`<div><dt>${esc(label)}</dt><dd>${esc(details[key]||'—')}</dd></div>`).join('');
        const dialog=document.querySelector('#modal');
        document.querySelector('#modalBody').innerHTML=`<div class="record-detail"><span class="workspace-kicker">${esc(section)}${status?' · '+esc(status):''}</span><h2>${esc(row.title)}</h2><dl><div><dt>날짜</dt><dd>${esc(row.record_date||'—')}</dd></div>${fields}</dl><h3>상세 내용</h3><p>${row.content?esc(row.content):'적힌 내용이 없습니다.'}</p>${files.length?`<h3>첨부 파일</h3>${filesHtml(files,esc,'data-detail-file')}`:''}<div class="record-detail-actions">${next?`<button type="button" class="primary" id="detailNext">다음 단계 → ${esc(next)}</button>`:''}<button type="button" class="ghost" id="detailEdit">기록 수정</button></div></div>`;
        document.querySelector('#detailNext')?.addEventListener('click',()=>moveStage(row.id,next));
        document.querySelector('#detailEdit').onclick=()=>{dialog.close();document.querySelector(`[data-edit="${row.id}"]`)?.click()};
        document.querySelectorAll('[data-detail-file]').forEach(button=>button.onclick=()=>guard(()=>api.openAttachment(Number(button.dataset.detailFile))));
        dialog.showModal();loadImgs(document.querySelector('#modalBody'),api);
      };
      document.querySelectorAll('[data-stage-next]').forEach(button=>button.onclick=()=>{const row=rows.find(item=>item.id===Number(button.dataset.stageNext)),current=parse(row).status||statuses[0],next=statuses[statuses.indexOf(current)+1];if(next)moveStage(row.id,next)});
      let draggedId=null;
      document.querySelectorAll('[data-board-card]').forEach(card=>{
        card.onclick=e=>{if(!e.target.closest('button'))openDetail(card.dataset.boardCard)};
        card.onkeydown=e=>{if(e.target===card&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openDetail(card.dataset.boardCard)}};
        card.ondragstart=e=>{draggedId=Number(card.dataset.boardCard);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(draggedId));card.classList.add('board-dragging')};
        card.ondragend=()=>{draggedId=null;document.querySelectorAll('.board-dragging,.board-drop-target').forEach(node=>node.classList.remove('board-dragging','board-drop-target'))};
      });
      document.querySelectorAll('[data-board-stage]').forEach(column=>{
        column.ondragover=e=>{if(!draggedId)return;e.preventDefault();e.dataTransfer.dropEffect='move';column.classList.add('board-drop-target')};
        column.ondragleave=e=>{if(!column.contains(e.relatedTarget))column.classList.remove('board-drop-target')};
        column.ondrop=e=>{e.preventDefault();column.classList.remove('board-drop-target');const id=draggedId||Number(e.dataTransfer.getData('text/plain'));draggedId=null;moveStage(id,column.dataset.boardStage)};
      });
    }
    formEl.onsubmit=async e=>{
      e.preventDefault();const data=new FormData(formEl),details={};for(const [key] of plan.fields)if(key!=='amount')details[key]=String(data.get(key)||'').trim();
      let rotNote='';
      if(plan.kind==='timetable'){const real=rotationType(rotation,state.today,state.today),other=real==='1주'?'2주':'1주';if(details.week==='격주'){details.week=details.weekStart==='다음 주부터'?other:real;
        // 같은 칸에 같은 주 차례의 격주 수업이 이미 있으면, 새 수업은 다른 주 차례로 넣어요(두 주 수업이 한꺼번에 보이지 않게)
        const editId=Number(data.get('id')||0),mate=rows.find(r=>r.id!==editId&&parse(r).weekday===details.weekday&&parse(r).period===details.period&&parse(r).week===details.week);
        if(mate&&!rows.some(r=>r.id!==editId&&parse(r).weekday===details.weekday&&parse(r).period===details.period&&parse(r).week===(details.week==='1주'?'2주':'1주'))){details.week=details.week==='1주'?'2주':'1주';rotNote=` 같은 칸의 "${mate.title}" 수업과 주가 겹쳐서 ${details.week===real?'이번 주':'다음 주'}부터로 넣었어요.`}}
        delete details.weekStart}
      const saved=await guard(()=>api.saveRecord({id:data.get('id')||null,module,section,title:data.get('title'),recordDate:data.get('recordDate'),amount:data.get('amount'),content:data.get('content'),details}));
      if(!saved)return;
      const recordId=Number(data.get('id')||saved.lastInsertRowid);
      const files=Array.from(document.querySelector('#recordFiles')?.files||[]);
      for(const file of files){
        try{await api.addAttachment({recordId,fileName:file.name,mimeType:file.type,bytes:new Uint8Array(await file.arrayBuffer())})}
        catch(error){formEl.elements.namedItem('id').value=recordId;toast(`기록은 저장했지만 첨부 실패: ${error.message}`,true);await showAttachments(recordId);return}
      }
      toast((data.get('id')?'기록을 수정했습니다.':'기록을 저장했습니다.')+rotNote);await route(module,section);
    };
    document.querySelectorAll('[data-edit]').forEach(button=>button.onclick=()=>{const row=rows.find(r=>r.id===Number(button.dataset.edit));if(row)openEditor(row)});
    document.querySelector('#recordCancel').onclick=()=>editorDialog.close();
    document.querySelectorAll('[data-delete]').forEach(button=>button.onclick=async()=>{
      if(!(await askConfirm('이 기록을 삭제할까요? 삭제한 내용은 되돌릴 수 없습니다.')))return;
      const result=await guard(()=>api.deleteRecord(Number(button.dataset.delete),module,section));if(!result)return;toast('기록을 삭제했습니다.');await route(module,section);
    });
    document.querySelectorAll('.week-empty[data-weekday]').forEach(button=>button.onclick=()=>{openEditor();formEl.elements.namedItem('weekday').value=button.dataset.weekday;formEl.elements.namedItem('period').value=button.dataset.period});
    document.querySelectorAll('[data-quick-memo]').forEach(button=>button.onclick=async()=>{if(!(await askConfirm('이 메모를 삭제할까요?')))return;await guard(()=>api.deleteMemo(Number(button.dataset.quickMemo)));await route(module,section)});
    document.querySelectorAll('[data-date]').forEach(button=>button.onclick=()=>openCalendarDay(button.dataset.date));
    document.querySelectorAll('[data-cal-layer]').forEach(button=>button.onclick=()=>{const k=button.dataset.calLayer;state.calLayers[k]=!state.calLayers[k];render({module,section,api,state,esc,guard,toast,empty,route})});
    if(plan.kind==='calendar'&&state.calReopen){const d=state.calReopen;state.calReopen=null;openCalendarDay(d)}
    document.querySelectorAll('[data-calendar-show]').forEach(button=>button.onclick=()=>openCalendarDay(button.dataset.calendarShow));
    document.querySelectorAll('[data-journal-tab]').forEach(button=>button.onclick=()=>{state.journalStatusTab=button.dataset.journalTab;render({module,section,api,state,esc,guard,toast,empty,route})});
    document.querySelectorAll('[data-journal-status]').forEach(input=>input.onchange=async()=>{const row=rows.find(item=>item.id===Number(input.dataset.journalStatus));if(!row)return;const saved=await guard(()=>api.saveRecord({id:row.id,module,section,title:row.title,recordDate:row.record_date||'',amount:row.amount,content:row.content||'',details:{...parse(row),status:input.value}}));if(saved){toast('진행 상태를 바꿨습니다.');render({module,section,api,state,esc,guard,toast,empty,route})}});
    if(plan.kind==='inventory'){
      const {sf,wf,uf}=invFields(plan),saveInv=async(row,patch)=>{const ok=await guard(()=>api.saveRecord({id:row.id,module,section,title:row.title,recordDate:row.record_date||'',amount:row.amount,content:row.content||'',details:{...parse(row),...patch}}));if(ok)render({module,section,api,state,esc,guard,toast,empty,route})};
      document.querySelectorAll('[data-inv-step]').forEach(b=>b.onclick=()=>{const row=rows.find(r=>r.id===Number(b.dataset.invStep));if(row)saveInv(row,{quantity:Math.max(0,Number(parse(row).quantity||0)+Number(b.dataset.d))})});
      document.querySelectorAll('[data-inv-sel]').forEach(s=>s.onchange=()=>{const row=rows.find(r=>r.id===Number(s.dataset.invSel));if(row)saveInv(row,{[s.dataset.key]:s.value})});
      const quick=document.querySelector('#invQuick');
      if(quick){quick.onsubmit=async e=>{e.preventDefault();const text=quick.elements.namedItem('text').value.trim(),where=quick.elements.namedItem('where').value.trim();if(!text)return;
        const m=text.match(/^(.+?)\s+(\d+)\s*([^\d\s]*)$/),title=m?m[1].trim():text,details={};if(m){details.quantity=m[2];if(m[3])details.unit=m[3]}
        if(wf&&where)details[wf[0]]=where;if(sf)details[sf[0]]=sf[3].split('|')[0];
        const ok=await guard(()=>api.saveRecord({module,section,title,recordDate:state.today,amount:null,content:'',details}));
        if(ok){toast(`"${title}"을(를) 추가했어요.`);await render({module,section,api,state,esc,guard,toast,empty,route});document.querySelector('#invQuick input[name=text]')?.focus()}};
        if(!state.invFocusDone){state.invFocusDone=true}quick.elements.namedItem('text').focus()}
    }
    document.querySelectorAll('[data-month]').forEach(button=>button.onclick=()=>{const [y,m]=month.split('-').map(Number),n=new Date(),d=button.dataset.month==='today'?n:new Date(y,m-1+(button.dataset.month==='next'?1:-1),1);state.recordMonth=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;state.recordSelectedDate=button.dataset.month==='today'?`${state.recordMonth}-${String(d.getDate()).padStart(2,'0')}`:`${state.recordMonth}-01`;render({module,section,api,state,esc,guard,toast,empty,route})});
    const periodDate=document.querySelector('#recordPeriodDate');if(periodDate)periodDate.onchange=()=>{state.recordSelectedDate=periodDate.value;state.recordMonth=periodDate.value.slice(0,7);render({module,section,api,state,esc,guard,toast,empty,route})};
    const periodMonth=document.querySelector('#recordPeriodMonth');if(periodMonth)periodMonth.onchange=()=>{state.recordMonth=periodMonth.value;state.recordSelectedDate=`${periodMonth.value}-01`;render({module,section,api,state,esc,guard,toast,empty,route})};
  }
  /* ---- 홈 캘린더 카드: 월간 캘린더와 같은 화면을 홈에서. 폭이 좁으면 '오늘 할 일·일정' 목록으로 전환 ---- */
  const ALL_ON={s:true,e:true,t:true},NARROW=1,NARROW_BACK=2;
  // 좁은 모드에 들어가는 기준(400)과 달력으로 돌아오는 기준(440)을 다르게 해서, 스크롤바 유무로 폭이 조금 흔들려도 번갈아 바뀌지 않게 함
  const hcMode=(el,narrow)=>{if(narrow)return 'today';const w=el.clientWidth;if(w<(el._mini?430:400)){el._mini=true;return 'mini'}el._mini=false;return w<660?'stack':'side'};
  const isNarrow=(el,wasNarrow)=>{const w=el.clientWidth;if(!w)return false;return wasNarrow===true?w<NARROW_BACK:w<NARROW};
  const dayChip=(date,today)=>{if(!date||date===today)return '';return `<span class="dchip ${date<today?'late':'soon'}" title="${date}">${upcomingDday(date,today)}</span>`};
  const dayEntryHtml=(it,esc,today)=>{
    if(it.src==='rec')return `<article class="calendar-day-entry k-s"><div><span class="kdot k-s"></span><strong>${esc(it.title)}</strong><span>${esc(it.time||'종일')}</span></div><div class="record-actions"><button type="button" data-hc-edit>캘린더에서 수정</button><button type="button" data-hc-rec-delete="${it.row.id}">삭제</button></div></article>`;
    if(it.src==='sch')return `<article class="calendar-day-entry k-s"><div><span class="kdot k-s"></span><strong>${esc(it.title)}</strong><span>${esc(it.time||'종일')}</span>${it.row.source==='google'?'<span class="g-tag">Google</span>':it.row.source==='neis'?'<span class="g-tag n-tag">학사</span>':''}</div>${it.row.source?'':`<div class="record-actions"><button type="button" data-hc-sch-delete="${it.row.id}">삭제</button></div>`}</article>`;
    if(it.src==='evt')return `<article class="calendar-day-entry k-e"><div><span class="kdot k-e"></span><strong>${esc(it.title)}</strong><span>행사</span></div><div class="record-actions"><button type="button" data-hc-evt>행사 보기</button></div></article>`;
    return `<article class="calendar-day-entry k-t ${it.done?'done':''}"><label class="cal-task"><input type="checkbox" data-hc-task="${it.row.id}" ${it.done?'checked':''}><span class="kdot k-t"></span><strong>${esc(it.title)}</strong></label><span>${esc(it.time||'')}${dayChip(it.row.record_date,today)}</span></article>`;
  };
  const QUICK_FORM='<form class="cal-day-quick today-quick hc-quick" autocomplete="off"><div class="today-kind" role="group" aria-label="추가 종류"><button type="button" class="on" data-quick-kind="sched">일정</button><button type="button" data-quick-kind="task">할 일</button><button type="button" data-quick-kind="event">행사</button></div><input name="title" placeholder="일정 추가 (예: 3시 학부모 상담)" required><button>추가</button></form>';
  async function homeCalendar({container,api,state,esc,guard,toast,empty,route}){
    const month=state.homeCalMonth||state.today.slice(0,7),on=(state.calLayers??={...ALL_ON});
    const [schedules,evA,evB,tasksAll,recsAll]=await Promise.all([guard(()=>api.listMonthSchedules(month)),guard(()=>api.listRecords('events','일반행사')),guard(()=>api.listRecords('events','월간프로그램')),guard(()=>api.listRecords('journal','일일 업무')),guard(()=>api.listRecords('calendar','월간 캘린더'))]);
    if(!container.isConnected)return;
    const layers={on,events:[...(evA||[]),...(evB||[])].filter(r=>r.record_date),tasks:(tasksAll||[]).filter(r=>r.record_date&&!parse(r).archived),show:true},recs=(recsAll||[]).filter(r=>r.record_date),scheds=schedules||[];
    const openTasks=layers.tasks.filter(r=>r.record_date<=state.today&&parse(r).status!=='완료').length,todaySched=scheds.filter(r=>r.event_date===state.today).length;
    const narrow=isNarrow(container,container._narrow);
    container._narrow=narrow;
    {const card=container.closest('.home-cal');if(card)card.dataset.hcMode=hcMode(container,narrow)}
    const refresh=reopen=>{if(reopen)state.homeCalReopen=reopen;return homeCalendar({container,api,state,esc,guard,toast,empty,route})};
    if(!container._ro&&typeof ResizeObserver!=='undefined'){container._ro=new ResizeObserver(()=>{if(!container.isConnected){container._ro.disconnect();return}clearTimeout(container._roTimer);container._roTimer=setTimeout(()=>{if(!container.isConnected)return;const n=isNarrow(container,container._narrow);if(n!==container._narrow){refresh();return}const card=container.closest('.home-cal');if(card)card.dataset.hcMode=hcMode(container,n)},150)});container._ro.observe(container)}
    const ctx={recs,scheds,layers};
    // ---- 공통: 목록 안의 버튼/체크박스/빠른 추가 동작 ----
    const wireList=(root,date,again)=>{
      root.querySelectorAll('[data-hc-rec-delete]').forEach(b=>b.onclick=async()=>{if(!(await askConfirm('이 일정을 삭제할까요?')))return;if(await guard(()=>api.deleteRecord(Number(b.dataset.hcRecDelete),'calendar','월간 캘린더')))again()});
      root.querySelectorAll('[data-hc-sch-delete]').forEach(b=>b.onclick=async()=>{if(!(await askConfirm('이 일정을 삭제할까요?')))return;if(await guard(()=>api.deleteSchedule(Number(b.dataset.hcSchDelete))))again()});
      root.querySelectorAll('[data-hc-task]').forEach(box=>box.onchange=async()=>{await guard(()=>api.toggleTask(Number(box.dataset.hcTask)));again()});
      root.querySelectorAll('[data-hc-edit]').forEach(b=>b.onclick=()=>{root.closest?.('dialog')?.close();state.recordMonth=date.slice(0,7);state.recordSelectedDate=date;route('calendar','월간 캘린더')});
      root.querySelectorAll('[data-hc-evt]').forEach(b=>b.onclick=()=>{root.closest?.('dialog')?.close();route('events','일반행사')});
      const quick=root.querySelector('.hc-quick'),input=quick.elements.title;let kind='sched';const hints={sched:'일정 추가 (예: 3시 학부모 상담)',task:'할 일 추가 (예: 도서 정리 !높음)',event:'행사 추가 (예: 독서의 달 개막식)'};
      quick.querySelectorAll('[data-quick-kind]').forEach(b=>{b.classList.toggle('on',b.dataset.quickKind==='sched');b.onclick=()=>{kind=b.dataset.quickKind;quick.querySelectorAll('[data-quick-kind]').forEach(x=>x.classList.toggle('on',x===b));input.placeholder=hints[kind];input.focus()}});
      input.value='';input.placeholder=hints.sched;
      quick.onsubmit=async e=>{e.preventDefault();const p=parseTaskLine(String(input.value||''),state.today),when=p.date||date;if(!p.title)return;let ok;
        if(kind==='sched')ok=await guard(()=>api.saveSchedule({title:p.title,eventDate:when,startTime:p.time||'',endTime:'',kind:'업무',notes:''}));
        else if(kind==='task')ok=await guard(()=>api.saveRecord({module:'journal',section:'일일 업무',title:p.title,recordDate:when,amount:null,content:'',details:{time:p.time||'',priority:p.priority||'없음',category:p.category||'기타',status:'예정'}}));
        else ok=await guard(()=>api.saveRecord({module:'events',section:'일반행사',title:p.title,recordDate:when,amount:null,content:'',details:{status:'기획'}}));
        if(ok!==undefined){toast('추가했어요.');again(when)}};
    };
    // ---- 오늘 목록(밀린 일 + 오늘 + 앞으로 7일): 달력 옆 / 아래 / 아주 좁을 땐 이것만 ----
    const today=state.today,allOn={on:ALL_ON,events:layers.events,tasks:layers.tasks},plus7=(()=>{const x=new Date(today+'T12:00:00');x.setDate(x.getDate()+7);return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`})();
    const todayPanel=()=>{
      const mk=r=>({k:'t',src:'task',row:r,title:r.title,time:parse(r).time||'',done:false});
      const overdue=layers.tasks.filter(r=>r.record_date<today&&parse(r).status!=='완료').sort((a,b)=>a.record_date.localeCompare(b.record_date)).map(mk);
      const later=layers.tasks.filter(r=>r.record_date>today&&r.record_date<=plus7&&parse(r).status!=='완료').sort((a,b)=>a.record_date.localeCompare(b.record_date)).map(mk);
      const body=[...overdue,...calItems(today,recs,scheds,allOn)].map(it=>dayEntryHtml(it,esc,today)).join('')+(later.length?`<div class="today-sep">앞으로 7일</div>`+later.map(it=>dayEntryHtml(it,esc,today)).join(''):'');
      return `<div class="hc-panel-head"><strong>오늘</strong><span>할 일 <b>${openTasks}</b>개 남음 · 일정 <b>${todaySched}</b>건</span></div><details class="hc-add"><summary>＋ 추가</summary>${QUICK_FORM}</details><div class="hc-list calendar-day-list">${body||empty('오늘 할 일과 일정이 없어요.')}</div>`;
    };
    if(narrow){
      container.innerHTML=`<div class="hc-inline">${todayPanel()}</div>`;
      wireList(container.querySelector('.hc-inline'),today,()=>refresh());
      return;
    }
    // ---- 넓을 때: 월간 캘린더 + 옆(좁으면 아래)에 오늘 목록 ----
    container.innerHTML=calendar(recs,state.today,month,{kind:'calendar'},esc,empty,scheds,layers);
    {const side=container.querySelector('.month-aside');if(side){side.classList.add('hc-side');side.innerHTML=todayPanel();wireList(side,today,()=>refresh())}}
    container.querySelectorAll('[data-month]').forEach(b=>b.onclick=()=>{const [y,m]=month.split('-').map(Number),d=b.dataset.month==='today'?new Date():new Date(y,m-1+(b.dataset.month==='next'?1:-1),1);state.homeCalMonth=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;refresh()});
    container.querySelectorAll('[data-cal-layer]').forEach(b=>b.onclick=()=>{on[b.dataset.calLayer]=!on[b.dataset.calLayer];refresh()});
    const openDay=date=>{
      let dlg=document.querySelector('#homeDayDialog');
      if(!dlg){document.body.insertAdjacentHTML('beforeend','<dialog class="calendar-day-dialog record-editor-dialog" id="homeDayDialog"><div class="record-dialog-head"><strong id="homeDayTitle"></strong><button type="button" data-day-close aria-label="닫기">×</button></div>'+QUICK_FORM+'<div class="calendar-day-list hc-list" id="homeDayList"></div></dialog>');dlg=document.querySelector('#homeDayDialog')}
      dlg.querySelector('#homeDayTitle').textContent=new Date(`${date}T12:00:00`).toLocaleDateString('ko-KR',{month:'long',day:'numeric',weekday:'long'});
      const list=dlg.querySelector('#homeDayList'),items=calItems(date,recs,scheds,{on:ALL_ON,events:layers.events,tasks:layers.tasks});
      list.innerHTML=items.length?items.map(it=>dayEntryHtml(it,esc,state.today)).join(''):empty('이날 등록된 일정·행사·업무가 없어요.');
      wireList(dlg,date,when=>{dlg.close();refresh(when||date)});
      dlg.querySelector('[data-day-close]').onclick=()=>dlg.close();
      if(!dlg.open)dlg.showModal();
    };
    container.querySelectorAll('[data-date]').forEach(b=>b.onclick=()=>openDay(b.dataset.date));
    container.querySelector('[data-hc-today]')?.addEventListener('click',()=>openDay(state.today));
    if(state.homeCalReopen){const d=state.homeCalReopen;state.homeCalReopen=null;openDay(d)}
  }
  return {render,plans,parseTaskLine,homeCalendar};
})();
