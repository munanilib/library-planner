/* Three local note collections with purpose-built entry flows. */
window.MemoPages=(()=>{
  const tabs=['매년','교과별 도서목록','자유 메모'];
  const COLORS=[['크림','#ffe99a'],['민트','#bfe6cf'],['라벤더','#d8cdf5'],['하늘','#c4e0f7']];
  const syncMemoColor=form=>{if(!form)return;const v=form.elements.namedItem('color').value||'크림';form.dataset.color=v;form.querySelectorAll('[data-memo-color]').forEach(b=>b.classList.toggle('on',b.dataset.memoColor===v))};
  document.addEventListener('click',e=>{const b=e.target.closest?.('[data-memo-color]');if(!b)return;const f=b.closest('form');f.elements.namedItem('color').value=b.dataset.memoColor;syncMemoColor(f)});
  document.addEventListener('reset',e=>{if(e.target.id==='memoFreeForm')setTimeout(()=>syncMemoColor(e.target))},true);
  const parse=row=>{try{return JSON.parse(row.details||'{}')}catch{return {}}};
  const navigation=(section,esc)=>`<div class="memo-tabs" role="tablist" aria-label="메모 종류">${tabs.map(label=>`<button type="button" role="tab" aria-selected="${section===label}" data-memo-tab="${esc(label)}">${esc(label)}</button>`).join('')}</div>`;
  const cardActions=row=>`<div class="memo-actions"><button type="button" data-memo-edit="${row.id}">수정</button><button type="button" data-memo-delete="${row.id}">삭제</button></div>`;
  /* 자유 메모: 보드 위에서 스티커 메모를 끌어 옮기기. 위치는 '메모위치' 기록 하나에 저장해요. */
  const BOARD_SEC='메모위치',CARD=210,PAD=14,GAP=20;
  async function enhanceBoard(api,guard,state){
    const board=document.querySelector('.memo-free-board');if(!board)return;
    const cards=[...board.querySelectorAll('.memo-free-card[data-memo-key]')];if(!cards.length)return;
    const rec=((await guard(()=>api.listRecords('appearance',BOARD_SEC)))||[])[0];
    let pos={};try{pos=JSON.parse(rec?.details||'{}').pos||{}}catch{}
    let recId=rec?.id||null,zTop=Object.values(pos).reduce((m,p)=>Math.max(m,p.z||0),cards.length);
    const width=Math.max(board.clientWidth,CARD+PAD*2),perRow=Math.max(1,Math.floor((width-PAD)/(CARD+GAP)));
    board.classList.add('free');
    cards.forEach((card,i)=>{const p=pos[card.dataset.memoKey]||{x:PAD+(i%perRow)*(CARD+GAP),y:PAD+Math.floor(i/perRow)*(CARD+GAP),z:i+1};card.style.left=p.x+'px';card.style.top=p.y+'px';card.style.zIndex=p.z||1});
    // 새 메모는 위 입력 메모에서 날아와 챡 붙고, 고친 메모는 살짝 눌렸다 붙어요
    const fly=state?.memoFly,flash=state?.memoFlash;if(state){state.memoFly=null;state.memoFlash=null}
    const settle=(card,frames,ms)=>{if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;card.animate(frames,{duration:ms,easing:'cubic-bezier(.22,.9,.3,1)'})};
    if(fly){const card=cards.find(c=>c.dataset.memoKey===fly.key);if(card){const cs=getComputedStyle(card),base=cs.transform,shadow=cs.boxShadow,r=card.getBoundingClientRect(),dx=fly.from.left+fly.from.width/2-(r.left+r.width/2),dy=fly.from.top+fly.from.height/2-(r.top+r.height/2);card.style.zIndex=++zTop;
      settle(card,[{transform:`translate(${dx}px,${dy}px) rotate(-14deg) scale(.55)`,opacity:.2,boxShadow:'0 50px 50px -10px #0008',offset:0},{transform:`translate(${dx*.12}px,${dy*.12-34}px) rotate(7deg) scale(1.12)`,opacity:1,boxShadow:'0 40px 44px -12px #0007',offset:.62},{transform:'translate(0,7px) rotate(-1.5deg) scale(.95)',boxShadow:'0 3px 4px -2px #0008',offset:.8},{transform:base==='none'?'none':base,boxShadow:shadow,offset:1}],760)}}
    else if(flash){const card=cards.find(c=>c.dataset.memoKey===flash);if(card){const cs=getComputedStyle(card),base=cs.transform==='none'?'none':cs.transform;card.style.zIndex=++zTop;settle(card,[{transform:'scale(1.1) rotate(-3deg)',offset:0},{transform:'scale(.95)',offset:.55},{transform:base,offset:1}],380)}}
    const fit=()=>{const bottom=cards.reduce((m,c)=>Math.max(m,(parseFloat(c.style.top)||0)+CARD),0);board.style.height=Math.max(440,bottom+PAD*2)+'px'};fit();
    const save=async()=>{const next={};cards.forEach(c=>{next[c.dataset.memoKey]={x:Math.round(parseFloat(c.style.left)),y:Math.round(parseFloat(c.style.top)),z:Number(c.style.zIndex)||1}});
      const r=await guard(()=>api.saveRecord({id:recId||undefined,module:'appearance',section:BOARD_SEC,title:'메모 위치',recordDate:'',amount:null,content:'',details:{pos:next}}));if(r&&!recId&&r.lastInsertRowid)recId=Number(r.lastInsertRowid)};
    cards.forEach(card=>{card.onpointerdown=e=>{
      if(e.button!==0||e.target.closest('button,textarea,input,form,a'))return;
      e.preventDefault();card.setPointerCapture(e.pointerId);
      const startX=e.clientX,startY=e.clientY,ox=parseFloat(card.style.left)||0,oy=parseFloat(card.style.top)||0,maxX=Math.max(0,board.clientWidth-CARD);let moved=false;
      card.style.zIndex=++zTop;card.classList.add('dragging');
      const move=ev=>{const dx=ev.clientX-startX,dy=ev.clientY-startY;if(!moved&&Math.hypot(dx,dy)<4)return;moved=true;card.style.left=Math.min(maxX,Math.max(0,ox+dx))+'px';card.style.top=Math.max(0,oy+dy)+'px';fit()};
      const up=()=>{card.removeEventListener('pointermove',move);card.classList.remove('dragging');if(moved)save()};
      card.addEventListener('pointermove',move);card.addEventListener('pointerup',up,{once:true});card.addEventListener('pointercancel',up,{once:true});
    }});
  }
  async function render({section,api,state,esc,guard,toast,empty,route}){
    if(!tabs.includes(section))section='매년';
    const savedSection=section==='자유 메모'?'전체 메모':section;
    const rows=await guard(()=>api.listRecords('memo',savedSection));if(!rows)return;
    const quick=section==='자유 메모'?await guard(()=>api.listMemos()):[];if(!quick)return;
    const month=Number(state.memoMonth||new Date().getMonth()+1);
    let content='';
    if(section==='매년'){
      const chosen=rows.filter(row=>Number(parse(row).month)===month);
      content=`<p class="memo-help">월을 정해 두면 해가 바뀌어도 같은 달 화면에서 다시 볼 수 있습니다. 메모를 누르면 바로 수정할 수 있습니다.</p><form id="memoAnnualAdd" class="memo-annual-add"><select name="month" aria-label="메모 월">${Array.from({length:12},(_,i)=>`<option value="${i+1}" ${month===i+1?'selected':''}>${i+1}월</option>`).join('')}</select><input name="body" maxlength="2000" placeholder="${month}월에 기억할 일을 적어 주세요" required><button type="submit">추가</button></form><div class="memo-annual-list">${chosen.length?chosen.map(row=>`<article class="memo-annual-item"><div><span>${month}월</span>${cardActions(row)}</div><p>${esc(row.content||row.title)}</p><form data-annual-edit="${row.id}" hidden><textarea name="body" maxlength="2000" rows="3" required>${esc(row.content||row.title)}</textarea><button type="submit">수정 저장</button><button type="button" data-annual-cancel="${row.id}">취소</button></form></article>`).join(''):empty(`${month}월 메모가 없습니다.`)}</div>`;
    }else if(section==='교과별 도서목록'){
      const subjects=[...new Set(rows.map(row=>parse(row).subject||'미분류'))].sort();
      content=`<p class="memo-help">교과별로 필요한 책을 모아두세요. 이 목록은 학교별로 이 PC에 저장됩니다.</p><form id="memoBookForm" class="memo-book-form"><input name="id" type="hidden"><label>교과 <input name="subject" maxlength="50" placeholder="국어, 과학…" required></label><label>학년 <input name="grade" maxlength="30" placeholder="2학년"></label><label>도서명 <input name="title" maxlength="120" required></label><label>저자 <input name="author" maxlength="100"></label><label>ISBN <input name="isbn" maxlength="30"></label><label>메모 <input name="content" maxlength="500"></label><button type="submit" id="memoBookSubmit">도서 추가</button><button type="button" id="memoBookCancel" hidden>취소</button></form><div class="memo-book-groups">${subjects.length?subjects.map(subject=>`<section><h3>${esc(subject)} <small>${rows.filter(row=>(parse(row).subject||'미분류')===subject).length}권</small></h3><div class="memo-book-table"><table><thead><tr><th>학년</th><th>도서명</th><th>저자</th><th>ISBN·메모</th><th></th></tr></thead><tbody>${rows.filter(row=>(parse(row).subject||'미분류')===subject).map(row=>{const d=parse(row);return `<tr><td>${esc(d.grade||'—')}</td><td><strong>${esc(row.title)}</strong></td><td>${esc(d.author||'—')}</td><td><small>${esc(d.isbn||'')}</small>${row.content?`<span>${esc(row.content)}</span>`:''}</td><td>${cardActions(row)}</td></tr>`}).join('')}</tbody></table></div></section>`).join(''):empty('등록된 도서가 없습니다.')}</div>`;
    }else{
      content=`<p class="memo-help">짧게 적고 색으로 구분하세요. 홈에서 빠르게 쓴 메모도 아래에 보여요. 메모를 끌어서 원하는 자리에 놓을 수 있어요.</p><form id="memoFreeForm" class="memo-free-form" data-color="크림"><input name="id" type="hidden"><textarea name="body" maxlength="4000" rows="3" placeholder="생각을 자유롭게 적어 주세요" required></textarea><input type="hidden" name="color" value="크림"><div class="memo-swatches" role="group" aria-label="메모 색 고르기">${COLORS.map(([n,c])=>`<button type="button" class="memo-sw${n==='크림'?' on':''}" data-memo-color="${n}" style="--sw:${c}" aria-label="${n}" title="${n}"></button>`).join('')}</div><button type="submit" id="memoFreeSubmit">메모 추가</button><button type="button" id="memoFreeCancel" hidden>취소</button></form><div class="memo-free-board">${rows.map(row=>`<article class="memo-free-card ${{'크림':'cream','민트':'mint','라벤더':'lilac','하늘':'sky'}[parse(row).color]||'cream'}" data-memo-key="r${row.id}"><div><small>${esc(row.record_date||'')}</small>${cardActions(row)}</div><p>${esc(row.content||row.title)}</p><form class="memo-quick-edit memo-rec-edit" data-rec-edit="${row.id}" hidden><input type="hidden" name="color" value="${parse(row).color||'크림'}"><textarea name="body" maxlength="4000" required>${esc(row.content||row.title)}</textarea><div class="memo-edit-row"><span class="memo-swatches">${COLORS.map(([n,c])=>`<button type="button" class="memo-sw ${n===(parse(row).color||'크림')?'on':''}" data-memo-color="${n}" style="--sw:${c}" aria-label="${n}"></button>`).join('')}</span><span class="memo-edit-btns"><button type="submit">저장</button><button type="button" data-rec-cancel="${row.id}">취소</button></span></div></form></article>`).join('')}${quick.map(row=>`<article class="memo-free-card ${['cream','mint','lilac','sky'].includes(row.color)?row.color:'cream'}" data-memo-key="q${row.id}"><div><small>홈에서 작성 · ${esc(row.updated_at||'')}</small><span class="memo-actions"><button type="button" data-quick-memo-edit-button="${row.id}">수정</button><button type="button" data-quick-memo="${row.id}">삭제</button></span></div><p data-quick-memo-text="${row.id}">${esc(row.body)}</p><form class="memo-quick-edit" data-quick-memo-edit="${row.id}" hidden><textarea name="body" maxlength="4000" rows="3" required>${esc(row.body)}</textarea><div><button type="submit">수정 저장</button><button type="button" data-quick-memo-cancel="${row.id}">취소</button></div></form></article>`).join('')}</div>${!rows.length&&!quick.length?empty('아직 메모가 없습니다.'):''}`;
    }
    document.querySelector('#view').innerHTML=`<div class="memo-workspace"><div class="memo-heading"><span>내 기록 · 학교별 로컬 저장</span><h2>메모</h2></div>${navigation(section,esc)}${content}</div>`;
    document.querySelectorAll('[data-memo-tab]').forEach(button=>button.onclick=()=>route('memo',button.dataset.memoTab));
    document.querySelectorAll('[data-memo-delete]').forEach(button=>button.onclick=async()=>{if(!(await askConfirm('이 메모를 삭제할까요?')))return;await guard(()=>api.deleteRecord(Number(button.dataset.memoDelete),'memo',savedSection));route('memo',section)});
    document.querySelectorAll('[data-quick-memo]').forEach(button=>button.onclick=async()=>{if(!(await askConfirm('이 메모를 삭제할까요?')))return;await guard(()=>api.deleteMemo(Number(button.dataset.quickMemo)));route('memo',section)});
    document.querySelectorAll('[data-quick-memo-edit-button]').forEach(button=>button.onclick=()=>{const id=button.dataset.quickMemoEditButton,form=document.querySelector(`[data-quick-memo-edit="${id}"]`);form.hidden=false;document.querySelector(`[data-quick-memo-text="${id}"]`).hidden=true;form.querySelector('textarea').focus()});
    document.querySelectorAll('[data-quick-memo-cancel]').forEach(button=>button.onclick=()=>{const id=button.dataset.quickMemoCancel;document.querySelector(`[data-quick-memo-edit="${id}"]`).hidden=true;document.querySelector(`[data-quick-memo-text="${id}"]`).hidden=false});
    document.querySelectorAll('[data-quick-memo-edit]').forEach(form=>form.onsubmit=async e=>{e.preventDefault();const id=Number(form.dataset.quickMemoEdit),body=form.elements.namedItem('body').value;if(await guard(()=>api.updateMemo(id,body))){toast('메모를 수정했습니다.');route('memo',section)}});
    if(section==='매년'){
      document.querySelector('#memoAnnualAdd select').onchange=e=>{state.memoMonth=Number(e.target.value);route('memo','매년')};
      document.querySelector('#memoAnnualAdd').onsubmit=async e=>{e.preventDefault();const form=new FormData(e.target),body=String(form.get('body')||'').trim();if(await guard(()=>api.saveRecord({module:'memo',section:'매년',title:body.slice(0,120),recordDate:state.today,content:body,details:{month:String(month)}}))){toast('매년 메모를 저장했습니다.');route('memo','매년')}};
      document.querySelectorAll('[data-memo-edit]').forEach(button=>button.onclick=()=>{const form=document.querySelector(`[data-annual-edit="${button.dataset.memoEdit}"]`);form.hidden=false;form.querySelector('textarea').focus()});
      document.querySelectorAll('[data-annual-cancel]').forEach(button=>button.onclick=()=>{document.querySelector(`[data-annual-edit="${button.dataset.annualCancel}"]`).hidden=true});
      document.querySelectorAll('[data-annual-edit]').forEach(form=>form.onsubmit=async e=>{e.preventDefault();const row=rows.find(x=>x.id===Number(form.dataset.annualEdit)),body=form.elements.namedItem('body').value.trim();if(await guard(()=>api.saveRecord({id:row.id,module:'memo',section:'매년',title:body.slice(0,120),recordDate:row.record_date,content:body,details:{month:String(month)}}))){toast('메모를 수정했습니다.');route('memo','매년')}});
    }else if(section==='교과별 도서목록'){
      const form=document.querySelector('#memoBookForm');
      form.onsubmit=async e=>{e.preventDefault();const f=new FormData(form),x=Object.fromEntries(f);if(await guard(()=>api.saveRecord({id:x.id||null,module:'memo',section,title:x.title,recordDate:state.today,content:x.content,details:{subject:x.subject,grade:x.grade,author:x.author,isbn:x.isbn}}))){toast('도서를 저장했습니다.');route('memo',section)}};
      document.querySelectorAll('[data-memo-edit]').forEach(button=>button.onclick=()=>{const row=rows.find(x=>x.id===Number(button.dataset.memoEdit)),d=parse(row);for(const [key,value] of Object.entries({id:row.id,title:row.title,content:row.content||'',...d})){const input=form.elements.namedItem(key);if(input)input.value=value}document.querySelector('#memoBookSubmit').textContent='수정 저장';document.querySelector('#memoBookCancel').hidden=false;form.scrollIntoView({behavior:'smooth',block:'start'})});
      document.querySelector('#memoBookCancel').onclick=()=>{form.reset();form.elements.namedItem('id').value='';document.querySelector('#memoBookSubmit').textContent='도서 추가';document.querySelector('#memoBookCancel').hidden=true};
    }else{
      const form=document.querySelector('#memoFreeForm');
      enhanceBoard(api,guard,state);
      form.onsubmit=async e=>{e.preventDefault();const f=new FormData(form),body=String(f.get('body')||'').trim();const isNew=!f.get('id'),saved=await guard(()=>api.saveRecord({id:f.get('id')||null,module:'memo',section:'전체 메모',title:body.slice(0,120),recordDate:state.today,content:body,details:{color:f.get('color')}}));if(saved){if(isNew&&saved.lastInsertRowid)state.memoFly={key:'r'+Number(saved.lastInsertRowid),from:form.getBoundingClientRect()};toast('메모를 저장했습니다.');route('memo',section)}};
      document.querySelectorAll('[data-memo-edit]').forEach(button=>button.onclick=()=>{const card=button.closest('.memo-free-card'),editForm=card?.querySelector('.memo-rec-edit');if(!editForm)return;card.classList.add('editing');editForm.hidden=false;card.querySelector('p').hidden=true;const ta=editForm.querySelector('textarea');ta.focus();ta.setSelectionRange(ta.value.length,ta.value.length)});
      document.querySelectorAll('[data-rec-cancel]').forEach(b=>b.onclick=()=>{const card=b.closest('.memo-free-card');card.classList.remove('editing');card.querySelector('.memo-rec-edit').hidden=true;card.querySelector('p').hidden=false});
      document.querySelectorAll('.memo-rec-edit').forEach(f=>{
        const card=f.closest('.memo-free-card');
        f.querySelectorAll('[data-memo-color]').forEach(b=>b.addEventListener('click',()=>{card.classList.remove('cream','mint','lilac','sky');card.classList.add({'크림':'cream','민트':'mint','라벤더':'lilac','하늘':'sky'}[b.dataset.memoColor])}));
        f.onsubmit=async e=>{e.preventDefault();const id=Number(f.dataset.recEdit),row=rows.find(x=>x.id===id),body=f.elements.namedItem('body').value.trim();if(!row||!body)return;
          if(await guard(()=>api.saveRecord({id,module:'memo',section:'전체 메모',title:body.slice(0,120),recordDate:row.record_date||state.today,content:body,details:{...parse(row),color:f.elements.namedItem('color').value}}))){state.memoFlash='r'+id;toast('저장했어요.');route('memo',section)}}});
      document.querySelector('#memoFreeCancel').onclick=()=>{form.reset();form.elements.namedItem('id').value='';document.querySelector('#memoFreeSubmit').textContent='메모 추가';document.querySelector('#memoFreeCancel').hidden=true};
    }
  }
  return {render};
})();
