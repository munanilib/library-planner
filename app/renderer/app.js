/* 자체 확인 창: 시스템 confirm()은 Windows Electron에서 입력칸이 먹통이 되는 문제가 있어 사용하지 않는다. */
/* ---- 격주(1주/2주) 수업 ---- */
const rotMonday=d=>{const x=new Date(`${d}T12:00:00`);x.setDate(x.getDate()-((x.getDay()+6)%7));return x};
const rotYmd=x=>`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;
const rotShift=(d,days)=>{const x=new Date(`${d}T12:00:00`);x.setDate(x.getDate()+days);return rotYmd(x)};
function rotationType(rotation,date,today){const anchor=rotation?.[0]?.record_date||rotYmd(rotMonday(today)),weeks=Math.round((rotMonday(date)-rotMonday(anchor))/(7*864e5));return ((weeks%2)+2)%2===0?'1주':'2주'}
const rotationShows=(week,type)=>!week||week==='매주'||week===type;
const rotationUsed=rows=>rows.some(r=>{try{const w=JSON.parse(r.details||'{}').week;return w==='1주'||w==='2주'}catch{return false}});
async function rotationSetThisWeek(api,guard,rotation,today,type){
  const monday=rotYmd(rotMonday(today)),payload={module:'rotation',section:'격주',title:'격주 기준',recordDate:type==='1주'?monday:rotShift(monday,-7),amount:null,content:'',details:{}};
  if(rotation?.[0])payload.id=rotation[0].id;
  return guard(()=>api.saveRecord(payload));
}
async function rotationEnsure(api,guard,rotation,entries,today){
  if(rotation?.length||!rotationUsed(entries))return rotation||[];
  await rotationSetThisWeek(api,guard,[],today,'1주');
  return (await guard(()=>api.listRecords('rotation','격주')))||[];
}
/* ---- 로고 꾸미기: 글자·색 또는 내 이미지 (사이드바와 제목줄에 함께 적용) ---- */
const LOGO_COLORS=['#1d2940','#465ec6','#218a8a','#2f9e63','#bb5d82','#7664ac','#c76745','#3b3b3b'];
function applyLogo(){
  const l=state.logo;
  document.querySelectorAll('.brand-mark,.titlebar-mark').forEach(el=>{
    if(el.dataset.def===undefined)el.dataset.def=el.innerHTML;
    if(!l){el.innerHTML=el.dataset.def;el.style.background='';el.style.padding='';el.style.letterSpacing='';return}
    if(l.mode==='image'&&l.image){el.textContent='';const img=new Image();img.src=l.image;img.alt='';img.className='logo-img';el.append(img);el.style.background='transparent';el.style.padding='0'}
    else{el.textContent=l.text||'L';el.style.background=l.color||'';el.style.padding='0';el.style.letterSpacing='0';el.style.color='#fff'}
  });
}
async function loadLogo(){
  const rows=(await guard(()=>api.listRecords('appearance','로고')))||[],r=rows[0];state.logoRec=r?.id||null;
  let d={};try{d=JSON.parse(r?.details||'{}')||{}}catch{}
  state.logo=r?{mode:d.mode==='image'&&d.image?'image':'text',text:d.text||'L',color:d.color||LOGO_COLORS[0],image:d.image||''}:null;
  applyLogo();
}
async function saveLogo(patch){
  const cur=state.logo||{mode:'text',text:'L',color:LOGO_COLORS[0],image:''},next={...cur,...patch};
  const ok=await guard(()=>api.saveRecord({id:state.logoRec||undefined,module:'appearance',section:'로고',title:'로고',recordDate:'',amount:null,content:'',details:next}));
  if(ok)await loadLogo();return ok;
}
async function logoFromFile(file){
  const bitmap=await createImageBitmap(file);
  for(const size of [96,72,56]){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=size;const g=canvas.getContext('2d'),side=Math.min(bitmap.width,bitmap.height);
    g.drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,size,size);
    let url=canvas.toDataURL('image/webp',0.85);if(!url.startsWith('data:image/webp'))url=canvas.toDataURL('image/jpeg',0.85);
    if(url.length<15000)return url;
  }
  throw new Error('이미지가 너무 복잡해요. 더 단순한 이미지를 골라 주세요.');
}
/* ---- 전체 검색 ---- */
const SEARCH_EXTRA=[['memo','매년'],['memo','교과별 도서목록'],['memo','전체 메모']];
let searchData=null;
async function loadSearchData(){
  const items=[],add=(module,section,r,extra={})=>{let d={};try{d=JSON.parse(r.details||'{}')||{}}catch{}
    const hay=[r.title,r.content,r.body,...Object.values(d).filter(v=>typeof v==='string'||typeof v==='number')].filter(Boolean).join(' · ');
    items.push({module,section,id:r.id,title:r.title||String(r.body||'').slice(0,40)||'(제목 없음)',date:r.record_date||'',hay,...extra})};
  const pairs=[];for(const [m,secs] of Object.entries(window.RecordPages?.plans||{}))for(const s of Object.keys(secs))pairs.push([m,s]);
  for(const p of SEARCH_EXTRA)if(!pairs.some(x=>x[0]===p[0]&&x[1]===p[1]))pairs.push(p);
  await Promise.all(pairs.map(async([m,s])=>{try{for(const r of (await api.listRecords(m,s))||[])add(m,s,r)}catch{}}));
  try{for(const r of (await api.listMemos())||[])add('memo','전체 메모',r)}catch{}
  try{for(const r of (await api.listAlarms())||[])items.push({module:'alarm',section:'',id:r.id,title:r.title||'알람',date:'',hay:[r.title,r.voice_text].filter(Boolean).join(' · ')})}catch{}
  try{const n=new Date();for(let i=-6;i<=12;i++){const d=new Date(n.getFullYear(),n.getMonth()+i,1),mk=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;for(const r of (await api.listMonthSchedules(mk))||[])items.push({module:'calendar',section:'월간 캘린더',id:'s'+r.id,title:r.title,date:r.event_date,hay:[r.title,r.notes].filter(Boolean).join(' · ')})}}catch{}
  return items;
}
function searchSnippet(hay,term){const i=hay.toLowerCase().indexOf(term);if(i<0)return esc(hay.slice(0,70));const a=Math.max(0,i-20),b=Math.min(hay.length,i+term.length+44);return (a?'…':'')+esc(hay.slice(a,i))+'<mark>'+esc(hay.slice(i,i+term.length))+'</mark>'+esc(hay.slice(i+term.length,b))+(b<hay.length?'…':'')}
function searchRender(){
  const box=$('#searchResults'),q=$('#searchInput').value.trim().toLowerCase();
  if(!searchData){box.innerHTML='<p class="sr-note">검색 준비 중…</p>';return}
  if(!q){box.innerHTML='<p class="sr-note">행사·일정·메모·수업·알람 등 기록에 적은 모든 글에서 찾아요.<br>찾은 항목을 누르면 그 화면으로 이동합니다.</p>';return}
  const terms=q.split(/\s+/).filter(Boolean),hits=searchData.filter(it=>{const h=(it.title+' '+it.hay).toLowerCase();return terms.every(t=>h.includes(t))}).sort((a,b)=>(b.date||'').localeCompare(a.date||''));
  state.searchHits=hits.slice(0,80);
  box.innerHTML=hits.length?state.searchHits.map((it,i)=>`<button type="button" class="sr-item" data-sr="${i}"><span class="sr-where">${esc(it.module==='alarm'?'알람':(moduleLabels[it.module]||it.module)+' · '+it.section)}${it.date?` · ${esc(it.date)}`:''}</span><strong>${searchSnippet(it.title,terms[0])}</strong>${it.hay&&it.hay!==it.title?`<small>${searchSnippet(it.hay,terms[0])}</small>`:''}</button>`).join('')+(hits.length>80?`<p class="sr-note">${hits.length}건 중 80건만 보여 드려요. 단어를 더 적어 좁혀 보세요.</p>`:''):'<p class="sr-note">찾는 내용이 없어요.</p>';
  box.querySelectorAll('[data-sr]').forEach(b=>b.onclick=()=>goSearch(state.searchHits[Number(b.dataset.sr)]));
}
async function goSearch(it){
  $('#searchDialog').close();
  if(it.module==='calendar'&&it.date){state.recordMonth=it.date.slice(0,7);state.recordSelectedDate=it.date}
  await route(it.module,it.module==='memo'&&it.section==='전체 메모'?'자유 메모':it.section);
  const needle=String(it.title||'').toLowerCase().slice(0,30);
  for(let i=0;i<14;i++){
    await new Promise(r=>setTimeout(r,120));
    const q=sel=>document.querySelector(sel);let el=null;
    if(it.module==='events'&&(el=q(`[data-mo-ev="${it.id}"]`)))return el.click();
    if((el=q(`[data-board-card="${it.id}"]`)))return el.click();
    if(it.module==='calendar'&&it.date&&(el=q(`[data-date="${it.date}"]`)))return el.click();
    if(needle){const w=document.createTreeWalker($('#view'),NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode())){if(n.nodeValue.toLowerCase().includes(needle)){const t=n.parentElement.closest('article,li,tr,.row,.card')||n.parentElement;t.scrollIntoView({block:'center',behavior:'smooth'});t.classList.add('search-flash');setTimeout(()=>t.classList.remove('search-flash'),2600);return}}}
  }
  toast('그 화면에서 위치를 찾지 못했어요. 목록에서 직접 확인해 주세요.',true);
}
function openSearch(){
  let dlg=$('#searchDialog');
  if(!dlg){
    document.body.insertAdjacentHTML('beforeend','<dialog id="searchDialog" aria-label="전체 검색"><div class="sr-box"><div class="sr-input"><span aria-hidden="true">🔍</span><input id="searchInput" type="search" placeholder="아무 단어나 검색 (예: 독서, 3월, 포스터)" autocomplete="off"><button type="button" id="searchClose" aria-label="닫기">×</button></div><div id="searchResults" class="sr-results"></div></div></dialog>');
    dlg=$('#searchDialog');let timer;
    $('#searchInput').oninput=()=>{clearTimeout(timer);timer=setTimeout(searchRender,120)};
    $('#searchInput').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('#searchResults .sr-item')?.click()}};
    $('#searchClose').onclick=()=>dlg.close();
    dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close()});
  }
  if(!dlg.open)dlg.showModal();
  {const r=$('#searchOpen')?.getBoundingClientRect();if(r)dlg.style.left=Math.max(8,Math.min(r.left,innerWidth-dlg.offsetWidth-8))+'px'}
  searchData=null;searchRender();$('#searchInput').select();
  loadSearchData().then(rows=>{searchData=rows;searchRender()});
}
document.querySelector('.titlebar-spacer')?.insertAdjacentHTML('afterend','<button type="button" id="searchOpen" class="titlebar-search" title="전체 검색 (Ctrl+K)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg><span>기록 검색</span><kbd>Ctrl K</kbd></button><span class="titlebar-spacer"></span>');
document.querySelector('#searchOpen')?.addEventListener('click',openSearch);
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(state.setupComplete)openSearch()}});
/* ---- 계절 테마: 겨울·봄·가을 (색 + 배경 + 떨어지는 효과) ---- */
const SKINS=[['default','기본','🔷','#465ec6','#f2f3f5'],['spring','봄','🌸','#d9648b','#fbe0e9'],['summer','여름','🌊','#0e9fc2','#bfe8f3'],['autumn','가을','🍂','#c8692a','#f1dfc8'],['winter','겨울','❄️','#2f7fc0','#d6e6f4'],['ocean','바다','🐋','#0b66a3','#cfe6f3'],['space','우주','🚀','#8b7bff','#171a45']];
const SKIN_FX={winter:{label:'눈',shape:'dot'},spring:{label:'꽃잎',shape:'petal'},autumn:{label:'낙엽',shape:'leaf'},summer:{label:'물방울',shape:'bubble'},ocean:{label:'물방울·물고기',shape:'bubble',fish:true},space:{label:'별',shape:'star'}};
let skinCfg=(()=>{try{return JSON.parse(localStorage.getItem('skinCfg')||'null')||{skin:'default',fx:'off'}}catch{return {skin:'default',fx:'off'}}})();
let fxRaf=0,fxCanvas=null,fxResizeBound=false;
function applySkin(cfg){
  skinCfg={skin:SKINS.some(s=>s[0]===cfg?.skin)?cfg.skin:'default',fx:['off','soft','normal'].includes(cfg?.fx)?cfg.fx:'off'};   // 예전 true 값은 '끔'으로
  const root=document.documentElement;if(skinCfg.skin==='default')delete root.dataset.skin;else root.dataset.skin=skinCfg.skin;
  if(skinCfg.skin==='space'){if(root.dataset.mode!=='dark'||!root.dataset.prevMode)root.dataset.prevMode=root.dataset.mode==='dark'?(root.dataset.prevMode||'dark'):'light';root.dataset.mode='dark'}else if(root.dataset.prevMode){root.dataset.mode=root.dataset.prevMode;delete root.dataset.prevMode}
  try{localStorage.setItem('skinCfg',JSON.stringify(skinCfg))}catch{}
  startSkinFx();
}
function startSkinFx(){
  cancelAnimationFrame(fxRaf);
  const kind=SKIN_FX[skinCfg.skin];
  if(!kind||skinCfg.fx==='off'||window.matchMedia('(prefers-reduced-motion: reduce)').matches){fxCanvas?.remove();fxCanvas=null;return}
  if(!fxCanvas){fxCanvas=document.createElement('canvas');fxCanvas.id='skinFxCanvas';fxCanvas.setAttribute('aria-hidden','true');document.body.append(fxCanvas)}
  const c=fxCanvas,g=c.getContext('2d'),size=()=>{c.width=innerWidth;c.height=innerHeight};size();
  if(!fxResizeBound){fxResizeBound=true;window.addEventListener('resize',()=>{if(fxCanvas){fxCanvas.width=innerWidth;fxCanvas.height=innerHeight}})}
  let fishN=0;const soft=skinCfg.fx==='soft',make0=init=>({x:Math.random()*c.width,y:init?Math.random()*c.height:(kind.shape==='bubble'?c.height+14:-12),r:soft?1.1+Math.random()*1.5:1.6+Math.random()*3.4,vy:kind.shape==='star'?(Math.random()-.5)*.12:(kind.shape==='bubble'?-1:1)*(soft?.22+Math.random()*.38:.45+Math.random()*1.0),vx:kind.shape==='star'?(Math.random()-.5)*.1:(Math.random()-.5)*(soft?.25:.5),ph:Math.random()*6.28,rot:Math.random()*6.28,vr:(Math.random()-.5)*.05,hue:Math.random()}),make=init=>{const o=make0(init);o.fish=false;if(kind.fish&&fishN<(soft?2:4)&&(fishN<(soft?1:2)||Math.random()<.1)){fishN++;o.fish=true;o.dir=Math.random()<.5?1:-1;o.vx=o.dir*(.15+Math.random()*.25);o.vy=0;o.y=c.height*(.12+Math.random()*.7);o.x=init?Math.random()*c.width:(o.dir>0?-18:c.width+18);o.r=soft?5+Math.random()*3:6+Math.random()*4;o.rot=0;o.vr=0}return o};
  const parts=Array.from({length:soft?Math.round(Math.min(16,Math.max(8,innerWidth/90))):Math.round(Math.min(70,Math.max(24,innerWidth/18)))},()=>make(true));
  const draw=p=>{
    if(p.fish){g.save();g.globalAlpha=soft?.5:.72;g.translate(p.x,p.y);g.scale(p.dir,1);const r=p.r,w=Math.sin(p.ph*4)*.3,body=p.hue>.66?'#ff8f8f':p.hue>.33?'#ffd36b':'#ffa8d1';g.fillStyle=body;g.beginPath();g.moveTo(-r*1.2,0);g.lineTo(-r*2.1,-r*.8+w*r);g.lineTo(-r*2.1,r*.8+w*r);g.closePath();g.fill();g.beginPath();g.ellipse(0,0,r*1.3,r,0,0,6.283);g.fill();g.fillStyle='rgba(255,255,255,.35)';g.beginPath();g.ellipse(-r*.1,-r*.35,r*.7,r*.28,0,0,6.283);g.fill();g.fillStyle='#fff';g.beginPath();g.arc(r*.6,-r*.2,r*.28,0,6.283);g.fill();g.fillStyle='#24344d';g.beginPath();g.arc(r*.68,-r*.2,r*.14,0,6.283);g.fill();g.fillStyle='rgba(255,120,150,.55)';g.beginPath();g.arc(r*.55,r*.3,r*.2,0,6.283);g.fill();g.restore();return}
    g.save();g.globalAlpha=soft?.5:1;g.translate(p.x,p.y);g.rotate(p.rot);
    if(kind.shape==='dot'){g.beginPath();g.arc(0,0,p.r,0,6.283);g.fillStyle='rgba(255,255,255,.95)';g.shadowColor='rgba(80,140,205,.6)';g.shadowBlur=5;g.fill()}
    else if(kind.shape==='petal'){g.beginPath();g.ellipse(0,0,p.r*1.9,p.r*1.1,0,0,6.283);g.fillStyle=p.hue>.5?'rgba(255,184,204,.9)':'rgba(255,214,225,.92)';g.fill()}
    else if(kind.shape==='bubble'){g.beginPath();g.arc(0,0,p.r*1.6,0,6.283);g.strokeStyle='rgba(255,255,255,.85)';g.lineWidth=1.2;g.shadowColor='rgba(10,140,180,.5)';g.shadowBlur=4;g.stroke();g.beginPath();g.arc(-p.r*.5,-p.r*.5,p.r*.35,0,6.283);g.fillStyle='rgba(255,255,255,.9)';g.fill()}
    else if(kind.shape==='star'){const tw=.35+.65*Math.abs(Math.sin(p.ph*1.6)),r=p.r*.55;g.globalAlpha=(soft?.55:.95)*tw;g.beginPath();g.arc(0,0,r,0,6.283);g.fillStyle=p.hue>.8?'rgb(190,200,255)':p.hue>.55?'rgb(255,236,200)':'rgb(255,255,255)';g.shadowColor='rgba(170,180,255,.9)';g.shadowBlur=6;g.fill();if(r>1.7){g.lineWidth=.8;g.strokeStyle=g.fillStyle;g.beginPath();g.moveTo(-r*2.6,0);g.lineTo(r*2.6,0);g.moveTo(0,-r*2.6);g.lineTo(0,r*2.6);g.stroke()}}
    else{g.beginPath();g.ellipse(0,0,p.r*2.1,p.r*1.15,0,0,6.283);g.fillStyle=p.hue>.66?'rgba(206,92,38,.88)':p.hue>.33?'rgba(226,150,48,.88)':'rgba(176,72,36,.85)';g.fill()}
    g.restore();
  };
  let shoot=null;
  const tick=()=>{
    if(!document.hidden){g.clearRect(0,0,c.width,c.height);for(const p of parts){p.ph+=.02;p.x+=p.vx+(kind.shape==='star'||p.fish?0:Math.sin(p.ph)*.45);p.y+=p.vy+(p.fish?Math.sin(p.ph*.8)*.18:0);p.rot+=p.vr;if((kind.shape==='bubble'?p.y<-16:p.y>c.height+14)||p.x<-24||p.x>c.width+24){if(p.fish)fishN--;Object.assign(p,make(false))}draw(p)}
      if(kind.shape==='star'&&!soft){if(!shoot&&Math.random()<.004)shoot={x:c.width*(.35+Math.random()*.6),y:Math.random()*c.height*.35,l:0};if(shoot){shoot.x-=13;shoot.y+=6;shoot.l++;const gr=g.createLinearGradient(shoot.x,shoot.y,shoot.x+90,shoot.y-41);gr.addColorStop(0,'rgba(255,255,255,.95)');gr.addColorStop(1,'rgba(255,255,255,0)');g.save();g.strokeStyle=gr;g.lineWidth=1.6;g.beginPath();g.moveTo(shoot.x,shoot.y);g.lineTo(shoot.x+90,shoot.y-41);g.stroke();g.restore();if(shoot.l>60)shoot=null}}}
    fxRaf=requestAnimationFrame(tick);
  };
  tick();
}
async function saveSkin(){const rec=((await guard(()=>api.listRecords('appearance','테마')))||[])[0];await guard(()=>api.saveRecord({id:rec?.id||undefined,module:'appearance',section:'테마',title:'테마',recordDate:'',amount:null,content:'',details:{...skinCfg}}))}
async function loadSkin(){const rec=((await guard(()=>api.listRecords('appearance','테마')))||[])[0];if(!rec)return;let d={};try{d=JSON.parse(rec.details||'{}')||{}}catch{}applySkin({skin:d.skin,fx:d.fx})}
applySkin(skinCfg);
function askText(message,{placeholder='',multiline=false,okText='저장',value='',password=false}={}){return new Promise(resolve=>{const d=document.createElement('dialog');d.className='confirm-dialog';d.innerHTML='<form class="confirm-box"><p></p>'+(multiline?'<textarea rows="6"></textarea>':'<input type="'+(password?'password':'text')+'" autocomplete="off" maxlength="120">')+'<div class="confirm-actions"><button type="button" class="ghost" data-no>취소</button><button type="submit" class="primary" data-yes></button></div></form>';d.querySelector('p').textContent=message;const field=d.querySelector('textarea,input');field.placeholder=placeholder;field.value=value;d.querySelector('[data-yes]').textContent=okText;document.body.append(d);const done=v=>{d.close();d.remove();resolve(v)};d.querySelector('form').onsubmit=e=>{e.preventDefault();done(field.value.trim()||null)};d.querySelector('[data-no]').onclick=()=>done(null);d.addEventListener('cancel',e=>{e.preventDefault();done(null)});d.showModal();field.focus()})}
function askConfirm(message,okText='확인'){return new Promise(resolve=>{const d=document.createElement('dialog');d.className='confirm-dialog';d.innerHTML='<div class="confirm-box"><p></p><div class="confirm-actions"><button type="button" class="ghost" data-no>취소</button><button type="button" class="primary" data-yes></button></div></div>';d.querySelector('p').textContent=message;d.querySelector('[data-yes]').textContent=okText;document.body.append(d);const done=v=>{d.close();d.remove();resolve(v)};d.querySelector('[data-yes]').onclick=()=>done(true);d.querySelector('[data-no]').onclick=()=>done(false);d.addEventListener('cancel',e=>{e.preventDefault();done(false)});d.addEventListener('keydown',e=>{if(e.key==='Enter'&&document.activeElement?.dataset?.no===undefined){e.preventDefault();done(true)}});d.showModal();d.querySelector('[data-no]').focus()})}
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const api = window.planner;
const localDate = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
let state = { today: localDate(new Date()), activeSchoolId:null, schools:[] };

const menu = [
  ['home','⌂','홈',[]], ['journal','✎','업무일지',[]], ['calendar','▦','캘린더',[]], ['training','🎓','연수',['연수','공문·제출 마감']],
  ['events','★','행사',['일반행사','월간프로그램','홍보물']], ['classes','▤','수업',['시간표','수업달력','차시계획','도서관 예약','자료함']],
  ['housekeeping','⌘','살림',['시설·비품','구입·정리']], ['budget','₩','예산',['도서관운영비','도서구입비','외부 예산','연도별 예산 기록','이전 예산 기록']],
  ['alarm','♬','알람',[]], ['memo','▱','메모',['매년','교과별 도서목록','자유 메모']],
  ['info','ⓘ','정보함',['사이트 계정','외부 웹앱','계획서','법령']], ['tools','⏱','도구',['타이머','랜덤 뽑기','QR 코드']], ['settings','⚙','설정',[]]
];
const moduleLabels = Object.fromEntries(menu.map(x=>[x[0],x[2]]));

function toast(message, bad=false){ const t=$('#toast');t.textContent=message;t.style.background=bad?'#963d49':'#1d2940';t.classList.add('show');clearTimeout(t._x);t._x=setTimeout(()=>t.classList.remove('show'),2600); }
async function guard(fn){ try{return await fn()}catch(e){toast(e.message||'처리하지 못했습니다.',true)} }

const navSvg=p=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const NAV_ICONS={
  home:navSvg('<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/><path d="M10 19.5v-5h4v5"/>'),
  journal:navSvg('<rect x="5" y="4.5" width="14" height="16.5" rx="2"/><path d="M9 4.5h6V7H9z"/><path d="m9 13.5 2 2 4-4.5"/>'),
  calendar:navSvg('<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
  training:navSvg('<path d="M2.5 9 12 4.5 21.5 9 12 13.5z"/><path d="M6.5 11v4.5c1.5 1.6 3.4 2.4 5.5 2.4s4-.8 5.5-2.4V11"/><path d="M21.5 9v5"/>'),
  events:navSvg('<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>'),
  classes:navSvg('<path d="M3.5 5.5c3-1 6-.8 8.5 1 2.5-1.8 5.5-2 8.5-1v13c-3-1-6-.8-8.5 1-2.5-1.8-5.5-2-8.5-1z"/><path d="M12 6.5v13"/>'),
  housekeeping:navSvg('<path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9"/>'),
  budget:navSvg('<rect x="3" y="6.5" width="18" height="13" rx="2.5"/><path d="M3 10.5h18"/><circle cx="16.5" cy="14.8" r="1.2"/>'),
  alarm:navSvg('<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 21h4"/>'),
  memo:navSvg('<path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5"/><path d="M8.5 9h7M8.5 12.5h4"/>'),
  info:navSvg('<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/><circle cx="12" cy="15.5" r="1.1"/>'),
  tools:navSvg('<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V10M9.5 3.5h5M18 7l1.5-1.5"/>'),
  settings:navSvg('<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8"/>')
};
function drawNav(){
  const profile=state.setupProfile;
  const visible=menu.filter(([id])=>id!=='alarm')// 알람 메뉴는 숨김(저장된 알람은 그대로 울려요)
    .filter(([id])=>!profile||['home','settings'].includes(id)||(id==='classes'?profile.classTab:(id==='events'?profile.tabs.events||profile.tabs.monthlyProgram:profile.tabs[id]!==false))).map(([id,icon,label,children],index)=>{
    if(profile&&id==='events')children=children.filter(x=>x==='월간프로그램'?profile.tabs.monthlyProgram:profile.tabs.events);
    if(profile&&id==='housekeeping')children=[...children,'재고'];
    return [id,NAV_ICONS[id]||icon,label,children];
  });
  $('#nav').innerHTML=visible.map(([id,icon,label,children])=>`<div class="nav-group" data-group="${id}"><button data-page="${id}" data-section="" title="${label}"><span class="icon">${icon}</span><span>${label}</span>${children.length?'<span class="chev">⌄</span>':''}</button>${children.length?`<div class="nav-children">${children.map(x=>`<button data-page="${id}" data-section="${esc(x)}">${esc(x)}</button>`).join('')}</div>`:''}</div>`).join('');
  $('#nav').onclick=e=>{const b=e.target.closest('button[data-page]');if(!b)return;const g=b.closest('.nav-group');if(!b.dataset.section&&g.querySelector('.nav-children')){g.classList.toggle('open');return} route(b.dataset.page,b.dataset.section||(b.dataset.page==='calendar'?'월간 캘린더':''))};
}
function ddayLabel(date){
  const profile=state.setupProfile;
  if(!profile||profile.dday.mode==='hidden')return '';
  let target='',label='D-day';
  if(profile.dday.mode==='custom')target=profile.dday.customDate;
  else {
    const candidates=[['여름방학식',profile.academicDates.summerBreak],['겨울방학식',profile.academicDates.winterBreak]].filter(([,d])=>d&&d>=date).sort((a,b)=>a[1].localeCompare(b[1]));
    if(candidates.length)[label,target]=candidates[0];
  }
  if(!target)return 'D-day 날짜 미설정';
  const days=Math.round((new Date(target+'T12:00:00')-new Date(date+'T12:00:00'))/86400000);
  return `${label} ${days===0?'D-day':days>0?'D-'+days:'D+'+Math.abs(days)}`;
}
function tick(){const n=new Date();$('#clock').textContent=n.toLocaleTimeString('ko-KR',{hour12:false});$('#dateLabel').textContent=n.toLocaleDateString('ko-KR',{year:'numeric',month:'long',day:'numeric',weekday:'long'});const day=localDate(n);$('#dday').textContent=ddayLabel(day);if(day!==state.today){state.today=day;route('home','')}}
function updateTitlebar(setupMode=false){
  $('#titlebarName').textContent=state.setupProfile?.bookName||'사서교사 교무수첩';
  const school=state.schools?.find(item=>item.id===state.activeSchoolId);
  $('#titlebarSchool').textContent=setupMode||!state.setupComplete?'처음 설정':school?.name||'학교 미설정';
}
function setHeader(page,section){updateTitlebar();$('#crumb').textContent=`${state.academicYear}학년도 · ${moduleLabels[page]||page}${section?' · '+section:''}`;$('#pageTitle').textContent=page==='home'?'오늘의 대시보드':section||moduleLabels[page];document.querySelectorAll('[data-page]').forEach(x=>x.classList.toggle('active',x.dataset.page===page&&x.dataset.section===section));}
async function route(page='home',section=''){if(!state.setupComplete)return renderSetup();if(window.Extras&&!(await window.Extras.gate(page,section)))return;document.body.classList.remove('setup-mode');$('#view').classList.remove('dashboard-editing');window.scrollTo(0,0);state.currentPage=page;state.currentSection=section;setHeader(page,section);if(page==='home')return renderHome();if(page==='alarm')return renderAlarms();if(page==='settings')return renderSettings();if(page==='journal')return renderDayJournal();if(page==='classes'&&section==='시간표')return renderClassTimetable();if(page==='budget')return window.BudgetPages.render({section:section||'도서관운영비',api,state,esc,guard,toast,empty,route,renderRecords});if(page==='info'&&section==='사이트 계정')return renderAccounts();if(page==='tools')return window.ToolPages.render({section:section||'타이머',api,state,esc,guard,toast});if(page==='info'&&section==='외부 웹앱')return renderLinks();if(page==='memo')return window.MemoPages.render({section:section||'매년',api,state,esc,guard,toast,empty,route});return renderRecords(page,section||moduleLabels[page]);}

let wizard = null;
let wizardStep = 0;
const setupSteps = ['기본 정보', '한 해의 날짜', '수업 사용', '메뉴 구성', '화면 색상', '구글 캘린더 (선택)'];
const setupDescriptions = [
  '수첩의 이름과 근무하는 학교를 적어 주세요.',
  '학년도에 필요한 날짜만 골라 기록하세요.',
  '수업을 담당한다면 시간표 메뉴를 켜 주세요.',
  '자주 쓰는 도구만 남겨 작업 공간을 정리하세요.',
  '눈에 편한 색을 골라 보세요.',
  '구글 캘린더 일정을 함께 보고 싶다면 연결하세요. 쓰지 않으면 건너뛰어도 돼요. 설정에서 나중에 할 수도 있어요.'
];
const levels = {elementary:'초등학교',middle:'중학교',high:'고등학교'};
const loanMethods = {weekday:'요일별',weekdayTime:'요일·시간대별',weekly:'주차별 순번',roster:'당번 없음 (명단만)'};
const tabChoices = [
  ['journal','업무일지','하루 할 일과 타임테이블'],['calendar','캘린더','행사와 메모를 달력으로'],['training','연수','연수 달력·필수 연수·이수 시간·공문 마감 알림'],
  ['events','행사','행사 준비·포스터·홍보물'],['monthlyProgram','└ 월간 프로그램','매달 반복하는 프로그램 (행사 탭 안)'],
  ['housekeeping','살림','장바구니·상품 관리·상품 기록·비품'],['budget','예산','도서관운영비·도서구입비·외부 예산'],
  ['memo','메모','매년 메모·교과별 도서목록·자유 메모'],
  ['info','정보함','계정·연락처·문서번호·운영규정·회의록·법적근거']
];
const themes = [['blue','잉크 블루','#465ec6'],['orange','테라코타','#c76745'],['purple','라일락','#7664ac'],['green','바다색','#218a8a'],['pink','베리','#bb5d82']];

function applyTheme(name){document.documentElement.dataset.theme=name||'blue'}
function applyAppearance(mode){const r=document.documentElement;if(r.dataset.skin==='space'){r.dataset.prevMode=mode==='dark'?'dark':'light';r.dataset.mode='dark';return}r.dataset.mode=mode==='dark'?'dark':'light'}
function gcalPanelHtml(st,mode){
  const fmt=v=>{try{return new Date(v).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}catch{return ''}};
  const wizardMode=mode==='wizard';
  const status=wizardMode?'':(st?.connected?`<div class="gcal-status ok">✓ 연결됨${st.name?' · '+esc(st.name):''} · 일정 ${st.count}건 · ${st.fetchedAt?'마지막 갱신 '+fmt(st.fetchedAt):'아직 갱신 전'}</div>${st.error?`<div class="gcal-status err">${esc(st.error)}</div>`:''}`:'<div class="gcal-status">아직 연결하지 않았어요. 연결하지 않아도 앱은 그대로 쓸 수 있어요.</div>');
  return `<div class="gcal-box"><p class="gcal-help">구글 캘린더의 일정을 이 앱 달력과 오늘 목록에 가져와서 <b>보여줘요</b>(보기만 가능, 앱에서 고치지는 않아요). 쓰고 싶은 분만 연결하세요.</p><ol class="gcal-steps"><li>아래 <b>구글 캘린더 설정 열기</b>를 눌러 로그인해요.</li><li>왼쪽에서 가져올 캘린더를 고르고 <b>캘린더 통합</b>으로 가요.</li><li><b>iCal 형식의 비공개 주소</b>를 복사해서 아래 칸에 붙여넣어요.</li></ol><div class="gcal-links"><button type="button" class="ghost" data-gcal-open="https://calendar.google.com/calendar/u/0/r/settings">구글 캘린더 설정 열기 ↗</button><button type="button" class="ghost" data-gcal-open="https://support.google.com/calendar/answer/37648?hl=ko">주소 찾는 방법 ↗</button></div><div class="gcal-input"><input id="gcalUrl" type="password" autocomplete="off" spellcheck="false" placeholder="${st?.connected?'다른 주소로 바꾸려면 새 주소를 붙여넣고 연결을 누르세요':'https://calendar.google.com/calendar/ical/…/basic.ics'}" aria-label="구글 캘린더 비공개 주소">${wizardMode?'':'<button type="button" class="primary" id="gcalSave">연결</button>'}</div>${status}${!wizardMode&&st?.connected?'<div class="gcal-actions"><button type="button" class="ghost" id="gcalSync">지금 새로고침</button><button type="button" class="ghost" id="gcalClear">연결 끊기</button></div>':''}<small class="gcal-warn">이 주소를 아는 사람은 내 일정을 볼 수 있어요. 남에게 알려주지 마세요. 앱 안에는 암호화해서 저장해요. 학교 계정은 관리자가 막아 두면 주소가 보이지 않을 수 있어요.</small></div>`;
}
// 대출증 분실 신고 알림: 내 Apps Script 주소가 '건수'만 알려 주면, 새 신고가 생길 때 캐릭터가 알려요. 저장한 주소는 다시 보여 주지 않아요
// 분실 신고 시트 양식(빈 양식). 사본을 만들면 각자 자기 구글 계정에 시트가 생겨요
// 알림 전용 Apps Script: 열쇠는 이 PC에서 만들어 코드에 넣고, 주소를 저장할 때 ?key= 로 붙여요
const lostKey=()=>{let k=localStorage.getItem('lostAlertKey');if(!k){const b=crypto.getRandomValues(new Uint8Array(18));k=btoa(String.fromCharCode(...b)).replace(/[+/=]/g,'').slice(0,24);localStorage.setItem('lostAlertKey',k)}return k};
const lostCode=(k,sheet)=>`// 교무수첩 알림 전용: 분실 신고 '건수'만 알려 줘요(학생 이름·바코드는 보내지 않아요)
// 학생 행사 웹앱과는 따로 배포해요. 배포 → 새 배포 → 웹 앱(실행: 나, 액세스: 모든 사용자)
// 고칠 곳은 없어요. Ctrl+A → Ctrl+V → Ctrl+S 하고 배포하세요
const SHEET_URL = '${sheet}';
const KEY = '${k}';   // 비밀 열쇠: 다른 사람에게 알려 주지 마세요

function doGet(e) {
  const out = (o) => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  if (!e || !e.parameter || e.parameter.key !== KEY) return out({ error: 'key' });
  const sh = SpreadsheetApp.openByUrl(SHEET_URL).getSheetByName('분실');
  if (!sh) return out({ error: 'sheet' });
  const rows = sh.getDataRange().getValues(), head = rows.shift() || [];
  let done = head.findIndex((h) => String(h).indexOf('재발급') >= 0); if (done < 0) done = 6;
  const filled = rows.filter((r) => r.slice(0, 6).some((v) => v !== '' && v !== null));
  return out({ total: filled.length, open: filled.filter((r) => r[done] !== true).length });
}
`;
const lostSheetUrl=v=>{const m=/^https:\/\/docs\.google\.com\/spreadsheets\/(?:u\/\d+\/)?d\/([\w-]{20,})/.exec(String(v||'').trim());return m?`https://docs.google.com/spreadsheets/d/${m[1]}/edit`:''};
const LOST_CARDS=30;
function showLostManual(start=1){let i=start;const d=document.createElement('dialog');d.className='confirm-dialog';d.setAttribute('aria-label','분실 신고 알림 사용설명서');d.style.width='min(620px,calc(100vw - 32px))';document.body.append(d);const close=()=>{d.close();d.remove()};const draw=()=>{d.innerHTML=`<div class="confirm-box" style="display:flex;flex-direction:column;gap:10px;align-items:center;max-width:none"><b>📖 분실 신고 알림 사용설명서 (${i}/${LOST_CARDS})</b><img src="../assets/lost-guide/${i}.png" alt="사용설명서 ${i}번째 장" style="width:min(560px,72vh,100%);height:auto;border-radius:14px"><div style="display:flex;gap:10px"><button type="button" class="ghost" data-prev ${i>1?'':'disabled'}>◀ 앞 장</button><button type="button" class="primary" data-next>${i<LOST_CARDS?'다음 장 ▶':'다 봤어요'}</button><button type="button" class="ghost" data-close>닫기</button></div></div>`;d.querySelector('[data-prev]').onclick=()=>{i--;draw()};d.querySelector('[data-next]').onclick=()=>{if(i<LOST_CARDS){i++;draw()}else close()};d.querySelector('[data-close]').onclick=close;d.querySelector('[data-next]').focus()};d.onkeydown=e=>{if(e.key==='ArrowRight'&&i<LOST_CARDS){i++;draw()}else if(e.key==='ArrowLeft'&&i>1){i--;draw()}};d.oncancel=e=>{e.preventDefault();close()};draw();d.showModal()}
// 분실 신고 알림 켜기: 한 화면에 한 가지씩 4단계. 그림은 app/assets/lost-guide (build/lost-guide/cards.html 에서 만들어요)
function showLostWizard(done){
  const img=n=>`<img src="../assets/lost-guide/${n}.png" alt="안내 그림 ${n}" style="width:min(400px,55vh);height:auto;border-radius:14px">`;
  const big='class="primary" style="font-size:1.1em;padding:12px 22px"';
  const PICS=[[6,9],[10,15],[16,26],[27,28],[29,30]];   // 단계별 카드 번호 범위
  const picBox=()=>{const [a,b]=PICS[step],n=a+pic;return `${img(n)}<div style="display:flex;gap:10px;align-items:center;justify-content:center"><button type="button" class="ghost" id="lwPicPrev" ${pic?'':'disabled'}>◀ 앞 그림</button><span>그림 ${pic+1} / ${b-a+1}</span><button type="button" class="ghost" id="lwPicNext" ${n<b?'':'disabled'}>다음 그림 ▶</button></div>`};
  let step=0,pic=0,sheet=lostSheetUrl(localStorage.getItem('lostSheetDraft')||'')?localStorage.getItem('lostSheetDraft'):'',url='';
  const fill=async()=>{try{const c=await api.lostClip();if(step===0&&c.sheet&&!$('#lwSheet').value){$('#lwSheet').value=c.sheet;sheet=c.sheet}if(step===3&&c.url&&!$('#lwUrl').value){$('#lwUrl').value=c.url;url=c.url;toast('복사한 주소를 넣었어요. [연결]을 누르세요.')}}catch{}};
  const screens=[
    ()=>`<h2>1단계 · 분실 신고 시트 주소</h2><p>크롬에서 분실 신고 시트를 열고, 맨 위 <b>주소를 복사</b>해서 여기에 붙여넣어요.<br>복사하고 이 창으로 돌아오면 저절로 들어가요.</p><div class="field" style="width:100%"><input id="lwSheet" autocomplete="off" placeholder="https://docs.google.com/spreadsheets/d/…" aria-label="분실 신고 시트 주소" value="${esc(sheet)}"></div><p><button type="button" class="ghost" id="lwTpl">시트가 아직 없어요 → 양식 사본 만들기 ↗</button></p>${picBox()}`,
    ()=>`<h2>2단계 · 코드 붙여넣기</h2><p>아래 버튼을 누르면 크롬에 빈 코드 화면이 열려요.<br>거기서 <b>Ctrl+A → Ctrl+V → Ctrl+S</b> 세 번만 누르세요.</p><p style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><button type="button" id="lwCode" ${big}>코드 복사하고 열기 ↗</button><button type="button" class="ghost" id="lwManual">📖 사용설명서</button></p>${picBox()}`,
    ()=>`<h2>3단계 · 배포하기</h2><p>구글 화면에서 그림대로 하나씩 눌러요. 한 장 하고 <b>[다음 그림 ▶]</b>.</p>${picBox()}`,
    ()=>`<h2>4단계 · 주소 붙여넣고 연결</h2><p>배포가 끝나면 <b>웹 앱 URL 옆 [복사]</b>를 누르고 이 창으로 돌아오세요.<br>주소가 저절로 들어가요.</p><div class="field" style="width:100%"><input id="lwUrl" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec" aria-label="분실 신고 알림 주소" value="${esc(url)}"></div><p><button type="button" id="lwSave" ${big}>연결</button></p>${picBox()}`,
    ()=>`<h2>다 됐어요! 🎉</h2><p>이제 학생이 분실 신고를 하면 캐릭터가 알려 줘요. (3분마다 확인해요)</p>${picBox()}`
  ];
  const draw=()=>{
    $('#modalBody').innerHTML=`<div class="lost-wizard" style="display:flex;flex-direction:column;gap:10px;align-items:center;text-align:center;max-width:600px">${screens[step]()}<div style="display:flex;gap:10px;margin-top:6px">${step>0&&step<4?'<button type="button" class="ghost" id="lwPrev">← 이전</button>':''}${step<3?'<button type="button" class="primary" id="lwNext">다음 →</button>':''}${step===4?'<button type="button" class="primary" id="lwClose">닫기</button>':''}</div></div>`;
    const on=(id,f)=>{const e=$('#'+id);if(e)e.onclick=f};
    on('lwPrev',()=>{step--;draw()});on('lwClose',()=>$('#modal').close());
    on('lwNext',()=>{if(step===0){sheet=$('#lwSheet').value.trim();if(!lostSheetUrl(sheet)){toast('시트 주소(https://docs.google.com/spreadsheets/d/…)를 붙여넣어 주세요.',true);$('#lwSheet').focus();return}localStorage.setItem('lostSheetDraft',sheet)}step++;pic=0;draw()});
    on('lwTpl',()=>guard(()=>api.openExternal(LOST_TEMPLATE,'chrome')));
    on('lwCode',async()=>{try{await navigator.clipboard.writeText(lostCode(lostKey(),lostSheetUrl(sheet)))}catch{toast('복사하지 못했어요. 다시 눌러 주세요.',true);return}toast('코드를 복사했어요. 열린 크롬 화면에서 Ctrl+A → Ctrl+V → Ctrl+S');guard(()=>api.openExternal('https://script.new','chrome'))});
    on('lwManual',()=>showLostManual(10));on('lwPicPrev',()=>{pic--;draw()});on('lwPicNext',()=>{pic++;draw()});
    on('lwSave',async()=>{url=$('#lwUrl').value.trim();if(!url){toast('주소를 먼저 붙여넣어 주세요.',true);return}const k=localStorage.getItem('lostAlertKey');let u=url;if(k&&!/[?&]key=/.test(u))u+=(u.includes('?')?'&':'?')+'key='+encodeURIComponent(k);const b=$('#lwSave');b.disabled=true;b.textContent='확인 중…';const st=await guard(()=>api.lostSave({url:u,sheet:lostSheetUrl(sheet)}));b.disabled=false;b.textContent='연결';if(st){step=4;draw();done?.()}});
    const inp=$('#lwSheet')||$('#lwUrl');if(inp){inp.oninput=()=>{if(step===0)sheet=inp.value.trim();else url=inp.value.trim()};inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();($('#lwSave')||$('#lwNext'))?.click()}};inp.focus()}else $('#lwNext,#lwClose')?.focus();
    fill();
  };
  const onFocus=()=>{if($('#modal').open)fill();else window.removeEventListener('focus',onFocus)};
  window.addEventListener('focus',onFocus);
  draw();$('#modal').showModal();
}
const LOST_TEMPLATE='https://docs.google.com/spreadsheets/d/1IIoXjEk2In1_yCY7B4FBWZYjyRWJik0cWZlZ0O7Av3k/copy';
function lostPanelHtml(st){
  const fmt=v=>{try{return new Date(v).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}catch{return ''}};
  const note='<p class="set-note">주소는 이 PC에만 암호화해서 저장돼요. 앱은 신고 \'건수\'만 받고, 학생 이름·바코드는 받지 않아요.</p>';
  if(st?.connected)return `<div class="gcal-box"><div class="gcal-status ok">✓ 연결됨 · 재발급 기다리는 신고 ${st.open??0}건${st.checkedAt?' · 마지막 확인 '+fmt(st.checkedAt):''}</div>${st.error?`<div class="gcal-status err">${esc(st.error)}</div>`:''}<div class="gcal-links"><button type="button" class="ghost" id="lostSync">지금 확인</button>${st.hasSheet?'<button type="button" class="ghost" id="lostOpen">분실 목록 열기 ↗</button>':''}<button type="button" class="ghost" id="lostSetup">다시 설정</button><button type="button" class="ghost" id="lostManual">📖 사용설명서</button><button type="button" class="ghost" id="lostClear">연결 끊기</button></div>${note}</div>`;
  return `<div class="gcal-box"><div class="gcal-status">학생이 분실 신고를 하면 캐릭터가 알려 줘요. 버튼을 누르고 그림대로 따라 하면 돼요(처음 한 번, 5분). 안 써도 앱은 그대로 쓸 수 있어요.</div><div class="gcal-links"><button type="button" class="primary" id="lostSetup">🔔 분실 신고 알림 켜기</button><button type="button" class="ghost" id="lostManual">📖 사용설명서</button></div>${note}</div>`;
}
function wireLost(root,refresh){
  const setup=root.querySelector('#lostSetup');
  if(setup)setup.onclick=()=>showLostWizard(refresh);
  const manual=root.querySelector('#lostManual');
  if(manual)manual.onclick=()=>showLostManual();
  const sync=root.querySelector('#lostSync');
  if(sync)sync.onclick=async()=>{sync.disabled=true;const st=await guard(()=>api.lostSync());sync.disabled=false;if(st){toast(st.error||`확인했어요. 재발급 기다리는 신고 ${st.open}건`);refresh?.()}};
  const open=root.querySelector('#lostOpen');
  if(open)open.onclick=()=>guard(()=>api.lostOpen());
  const clear=root.querySelector('#lostClear');
  if(clear)clear.onclick=async()=>{if(!(await askConfirm('분실 신고 알림 연결을 끊을까요? 저장한 주소가 이 PC에서 지워져요. (구글 시트는 그대로예요.)','연결 끊기')))return;if(await guard(()=>api.lostClear())){toast('연결을 끊었어요.');refresh?.()}};
}
function wireGcal(root,{mode,refresh}={}){
  root.querySelectorAll('[data-gcal-open]').forEach(b=>b.onclick=()=>guard(()=>api.openExternal(b.dataset.gcalOpen)));
  const input=root.querySelector('#gcalUrl');
  if(mode==='wizard'){if(input&&wizard?.gcalUrl)input.value=wizard.gcalUrl;return}
  const save=root.querySelector('#gcalSave');
  if(save)save.onclick=async()=>{const url=input.value.trim();if(!url){toast('붙여넣을 주소를 먼저 입력하세요.');return}save.disabled=true;save.textContent='가져오는 중…';const st=await guard(()=>api.gcalSave(url));save.disabled=false;save.textContent='연결';if(st){toast('구글 캘린더를 연결했어요. 일정 '+st.count+'건을 가져왔어요.');refresh?.()}};
  const sync=root.querySelector('#gcalSync');
  if(sync)sync.onclick=async()=>{sync.disabled=true;const st=await guard(()=>api.gcalSync());sync.disabled=false;if(st){toast(st.error||('새로고침했어요. 일정 '+st.count+'건'));refresh?.()}};
  const clear=root.querySelector('#gcalClear');
  if(clear)clear.onclick=async()=>{if(!(await askConfirm('구글 캘린더 연결을 끊을까요? 가져온 구글 일정이 앱에서 사라져요. (구글 캘린더의 일정은 그대로예요.)','연결 끊기')))return;if(await guard(()=>api.gcalClear())){toast('연결을 끊었어요.');refresh?.()}};
}
function captureWizardStep(){
  if(!wizard)return;
  if(wizardStep===0){
    wizard.bookName=$('#setupBookName')?.value.trim()||'교무수첩';
    wizard.alias=$('#setupAlias')?.value.trim()||'';
    wizard.schools.forEach((school,index)=>{
      const typed=$(`[data-school-name="${index}"]`)?.value.trim()||'';
      if(school.neis&&typed!==school.name)delete school.neis;
      school.name=typed;
      const inputs=document.querySelectorAll(`[data-school-classes="${index}"]`);
      school.classes=Array.from(inputs,x=>Number(x.value)||0);
    });
  }
  if(wizardStep===1){
    wizard.academicYear=Number($('#setupAcademicYear')?.value)||wizard.academicYear;
    for(const key of ['springStart','summerBreak','fallStart','winterBreak'])wizard.academicDates[key]=$(`[data-academic-date="${key}"]`)?.value||'';
    wizard.dday.customDate=$('#setupCustomDate')?.value||'';
  }
  if(wizardStep===5)wizard.gcalUrl=$('#gcalUrl')?.value.trim()||'';
}
function optionButtons(values,selected,attr){return Object.entries(values).map(([key,label])=>`<button type="button" class="setup-choice ${selected===key?'selected':''}" ${attr}="${key}">${esc(label)}</button>`).join('')}
function setupSchoolHtml(school,index){
  const count=school.level==='elementary'?6:3;
  return `<div class="setup-school"><div class="setup-school-grid"><div class="field"><label>학교 이름${wizard.schools.length>1?` · ${index+1}학교`:''}</label><div class="neis-find"><input data-school-name="${index}" maxlength="100" value="${esc(school.name)}" placeholder="학교 이름을 적고 찾기 (예: ○○중학교)" autocomplete="off"><button type="button" class="neis-btn" data-neis-find="${index}">학교 찾기</button></div><div data-neis-state="${index}">${school.neis?`<div class="neis-card"><span class="neis-check" aria-hidden="true">✓</span><div class="neis-info"><b>${esc(school.name)}</b><small>${esc(school.neis.address||'')}</small></div><span class="neis-tag">NEIS 연결됨</span></div>`:'<p class="neis-hint">학교를 찾아 고르면 급식·학사일정이 바로 연결돼요.</p>'}</div><div class="neis-results" data-neis-results="${index}"></div></div><div class="field"><label>학교급</label><div class="setup-options">${Object.entries(levels).map(([key,label])=>`<button type="button" class="setup-choice ${school.level===key?'selected':''}" data-level="${index}:${key}">${label}</button>`).join('')}</div></div></div><div class="field"><label>학년별 학급 수</label><div class="setup-grades">${Array.from({length:count},(_,i)=>`<label>${i+1}학년 <input type="number" min="0" max="50" data-school-classes="${index}" value="${Number(school.classes[i])||''}"> 반</label>`).join('')}</div></div><div class="field"><label>도서부 당번 방식</label><div class="setup-options">${optionButtons(loanMethods,school.loanMethod,`data-loan="${index}" data-loan-value`)}</div></div></div>`;
}
function setupStepHtml(){
  if(wizardStep===0)return `<div class="setup-two"><div class="field"><label>교무수첩 이름</label><input id="setupBookName" maxlength="40" value="${esc(wizard.bookName)}"></div><div class="field"><label>내 이름·별명</label><input id="setupAlias" maxlength="80" value="${esc(wizard.alias)}"></div></div>${wizard.schools.map(setupSchoolHtml).join('')}`;
  if(wizardStep===1)return `<p class="setup-hint"><input id="setupAcademicYear" type="number" min="2000" max="2100" value="${wizard.academicYear}">학년도 날짜예요. 날짜를 저장하고 화면 위 D-day에 사용해요. 모르는 날은 비워 두세요.</p><div class="setup-dates">${[['springStart','1학기 개학식'],['summerBreak','여름방학식'],['fallStart','2학기 개학식'],['winterBreak','겨울방학식']].map(([key,label])=>`<div class="field"><label>${label}</label><input type="date" data-academic-date="${key}" value="${esc(wizard.academicDates[key]||'')}"></div>`).join('')}</div><div class="field"><label>화면 위 D-day</label><div class="setup-options">${optionButtons({nextVacation:'다음 방학식',custom:'직접 정하기',hidden:'안 보기'},wizard.dday.mode,'data-dday')}</div></div>${wizard.dday.mode==='custom'?`<div class="field"><label>직접 정한 날짜</label><input id="setupCustomDate" type="date" value="${esc(wizard.dday.customDate||'')}"></div>`:''}`;
  if(wizardStep===2)return `<div class="setup-center"><h2>수업 탭이 필요하신가요?</h2><p>내 시간표, 반별 진도표, 차시 계획, 협력수업·도서관 이용 예약, 수업 자료함을 쓸 수 있어요. 시간표는 업무일지에도 같이 보여요.</p><button type="button" id="setupClassToggle" class="setup-switch ${wizard.classTab?'on':''}" aria-pressed="${wizard.classTab}">${wizard.classTab?'ON':'OFF'}</button></div>`;
  if(wizardStep===3)return `<div class="setup-tab-list">${tabChoices.map(([key,label,detail])=>`<div class="setup-tab-row"><div><strong>${label}</strong><small>${detail}</small></div><button type="button" class="setup-switch ${wizard.tabs[key]?'on':''}" data-tab="${key}" aria-pressed="${wizard.tabs[key]}">${wizard.tabs[key]?'ON':'OFF'}</button></div>`).join('')}</div>`;
  if(wizardStep===5)return gcalPanelHtml(null,'wizard');
  return `<div class="field"><label>포인트 색상</label><div class="setup-options setup-themes">${themes.map(([key,label])=>`<button type="button" class="setup-theme ${wizard.theme===key?'selected':''}" data-theme="${key}"><span class="swatch-${key}"></span>${label}</button>`).join('')}</div></div>`;
}
function renderWizard(){
  document.body.classList.add('setup-mode');
  applyTheme(wizard.theme);
  $('#view').innerHTML=`<div class="setup-stage"><aside class="setup-aside"><div class="setup-aside-top"><span class="setup-emblem">L<span>.</span></span><span>LIBRARY TEACHER<br>PLANNER</span></div><div class="setup-aside-art" aria-hidden="true"><span></span><span></span><span></span></div><p class="setup-aside-title">학교의 하루를<br>나답게 정리하세요.</p><ol class="setup-steps">${setupSteps.map((step,i)=>`<li class="${i===wizardStep?'current':i<wizardStep?'done':''}"><span>${String(i+1).padStart(2,'0')}</span>${esc(step)}</li>`).join('')}</ol><small class="setup-aside-foot">개인 기록은 이 PC에 저장됩니다.</small></aside><div class="setup-shell"><div class="setup-head"><span class="setup-eyebrow">처음 설정 / ${String(wizardStep+1).padStart(2,'0')} — ${String(setupSteps.length).padStart(2,'0')}</span><h1>${esc(setupSteps[wizardStep])}</h1><p>${esc(setupDescriptions[wizardStep])}</p></div><div class="setup-content" tabindex="0" aria-label="설정 항목">${setupStepHtml()}</div><div class="setup-footer">${wizardStep<5?'<button type="button" class="setup-link" id="setupSkip">이 단계 건너뛰기</button>':'<span></span>'}<div>${wizardStep>0?'<button type="button" class="setup-link" id="setupPrev">← 이전</button>':''}<button type="button" class="primary" id="setupNext">${wizardStep===5?'내 수첩 열기':'다음 →'}</button></div></div></div></div>`;
  document.querySelectorAll('[data-school-count]').forEach(button=>button.onclick=()=>{captureWizardStep();const count=Number(button.dataset.schoolCount);if(count===2&&wizard.schools.length===1)wizard.schools.push({name:'',level:'middle',classes:[0,0,0],loanMethod:'weekday'});if(count===1)wizard.schools=wizard.schools.slice(0,1);renderWizard()});
  document.querySelectorAll('[data-neis-find]').forEach(button=>button.onclick=()=>neisFind(Number(button.dataset.neisFind)));
  document.querySelectorAll('[data-school-name]').forEach(input=>input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();neisFind(Number(input.dataset.schoolName))}});
  document.querySelectorAll('[data-level]').forEach(button=>button.onclick=()=>{captureWizardStep();const [index,level]=button.dataset.level.split(':');wizard.schools[Number(index)].level=level;renderWizard()});
  document.querySelectorAll('[data-loan]').forEach(button=>button.onclick=()=>{captureWizardStep();wizard.schools[Number(button.dataset.loan)].loanMethod=button.dataset.loanValue;renderWizard()});
  document.querySelectorAll('[data-dday]').forEach(button=>button.onclick=()=>{captureWizardStep();wizard.dday.mode=button.dataset.dday;renderWizard()});
  document.querySelectorAll('[data-tab]').forEach(button=>button.onclick=()=>{wizard.tabs[button.dataset.tab]=!wizard.tabs[button.dataset.tab];renderWizard()});
  document.querySelectorAll('#view button[data-theme]').forEach(button=>button.onclick=()=>{wizard.theme=button.dataset.theme;renderWizard()});
  if($('#setupClassToggle'))$('#setupClassToggle').onclick=()=>{wizard.classTab=!wizard.classTab;renderWizard()};
  if(wizardStep===5)wireGcal($('#view'),{mode:'wizard'});
  if($('#setupSkip'))$('#setupSkip').onclick=()=>{wizardStep++;renderWizard()};
  if($('#setupPrev'))$('#setupPrev').onclick=()=>{captureWizardStep();wizardStep--;renderWizard()};
  $('#setupNext').onclick=async()=>{
    captureWizardStep();
    if(wizardStep===0)await neisAutoLink();
    if(wizardStep<5){wizardStep++;renderWizard();return}
    const gcalUrl=wizard.gcalUrl;delete wizard.gcalUrl;
    const result=await guard(()=>api.completeSetup(wizard));
    if(!result){wizard.gcalUrl=gcalUrl;return}
    if(gcalUrl){const g=await guard(()=>api.gcalSave(gcalUrl));toast(g?'구글 캘린더를 연결했어요. 일정 '+g.count+'건을 가져왔어요.':'구글 캘린더는 연결하지 못했어요. 설정에서 다시 해 보세요.')}
    state={...state,...result};wizard=null;wizardStep=0;
    applyTheme(state.setupProfile.theme);applyAppearance(state.appearanceMode);document.title=state.setupProfile.bookName;$('.brand small').textContent=state.setupProfile.bookName;drawNav();route('home','');
  };
}
/* ---- 처음 설정: 학교를 NEIS에서 찾아 바로 연결 ---- */
const NEIS_LEVEL={'초등학교':'elementary','중학교':'middle','고등학교':'high'};
function neisLink(index,row){
  const school=wizard.schools[index];
  school.name=String(row.SCHUL_NM||'').trim();
  school.neis={officeCode:row.ATPT_OFCDC_SC_CODE,schoolCode:row.SD_SCHUL_CODE,address:row.ORG_RDNMA||''};
  const level=NEIS_LEVEL[row.SCHUL_KND_SC_NM];
  if(level&&level!==school.level){school.level=level;const n=level==='elementary'?6:3;school.classes=Array.from({length:n},(_,i)=>Number(school.classes?.[i])||0)}
}
async function neisFind(index){
  captureWizardStep();
  const name=wizard.schools[index]?.name||'';
  const box=$(`[data-neis-results="${index}"]`);
  if(name.length<2){toast('학교 이름을 두 글자 이상 적어 주세요.',true);return}
  box.innerHTML='<p class="neis-hint">찾는 중…</p>';
  const rows=await guard(()=>api.neisSearch(name));
  if(!rows){box.innerHTML='<p class="neis-hint">NEIS에 연결하지 못했어요. 인터넷을 확인하고 다시 찾아 주세요.</p>';return}
  if(!rows.length){box.innerHTML='<p class="neis-hint">찾는 학교가 없어요. 정식 이름(예: ○○중학교)으로 적어 보세요.</p>';return}
  box.innerHTML=rows.slice(0,8).map((x,i)=>`<button type="button" class="neis-row" data-neis-pick="${i}"><span class="neis-row-top"><b>${esc(x.SCHUL_NM)}</b>${x.SCHUL_KND_SC_NM?`<span class="neis-kind">${esc(x.SCHUL_KND_SC_NM)}</span>`:''}</span><small>${esc(x.ORG_RDNMA||x.LCTN_SC_NM||'')}</small></button>`).join('')+(rows.length>8?'<p class="neis-hint">결과가 더 있어요. 이름을 더 자세히 적어 보세요.</p>':'');
  box.querySelectorAll('[data-neis-pick]').forEach(b=>b.onclick=()=>{neisLink(index,rows[Number(b.dataset.neisPick)]);renderWizard();toast(`${wizard.schools[index].name}을(를) NEIS에 연결했어요.`)});
}
async function neisAutoLink(){
  for(const [index,school] of wizard.schools.entries()){
    if(school.neis||String(school.name||'').length<2)continue;
    try{const rows=await api.neisSearch(school.name);const same=(rows||[]).filter(x=>String(x.SCHUL_NM).trim()===school.name);if(same.length===1){neisLink(index,same[0]);toast(`${school.name}을(를) NEIS에 자동으로 연결했어요.`)}}catch{}
  }
}
function renderSetup(){updateTitlebar(true);if(!wizard){wizard=structuredClone(state.setupProfile);wizardStep=0}renderWizard()}
function calendarHtml(date,dots=new Map()){const d=new Date(date+'T12:00:00'),y=d.getFullYear(),m=d.getMonth(),first=new Date(y,m,1).getDay(),last=new Date(y,m+1,0).getDate();let cells=['일','월','화','수','목','금','토'].map((x,i)=>`<span class="dow ${i===0?'sun':i===6?'sat':''}">${x}</span>`);for(let i=0;i<first;i++)cells.push('<span></span>');for(let x=1;x<=last;x++){const key=`${date.slice(0,7)}-${String(x).padStart(2,'0')}`,wd=(first+x-1)%7;cells.push(`<span class="cal-day ${x===d.getDate()?'today':''} ${wd===0?'sun':wd===6?'sat':''} ${dots.get(key)?.s?'ev-s':''} ${dots.get(key)?.t?'ev-t':''}" title="${(()=>{const i=dots.get(key);return i?[i.s?`일정 ${i.s}건`:'',i.t?`업무 ${i.t}건`:''].filter(Boolean).join(' · '):''})()}">${x}</span>`)}return cells.join('')}
async function calDotsFor(month){
  const map=new Map(),bump=(date,kind)=>{if(!date||!String(date).startsWith(month))return;const i=map.get(date)||{s:0,t:0};i[kind]++;map.set(date,i)};
  try{
    for(const x of (await api.listMonthSchedules(month))||[])bump(x.event_date,'s');
    for(const [mod,sec] of [['calendar','월간 캘린더'],['events','일반행사'],['events','월간프로그램']])for(const r of (await api.listRecords(mod,sec))||[])bump(r.record_date,'s');
    for(const r of (await api.listRecords('journal','일일 업무'))||[]){let d={};try{d=JSON.parse(r.details||'{}')||{}}catch{}if(d.status!=='완료'&&!d.archived)bump(r.record_date,'t')}
  }catch{}
  return map;
}
document.addEventListener('click',e=>{const cell=e.target.closest('.calendar-card .cal-day');if(cell){const day=String(parseInt(cell.textContent,10)).padStart(2,'0'),month=state.today.slice(0,7);state.recordMonth=month;state.recordSelectedDate=`${month}-${day}`;state.calReopen=`${month}-${day}`;route('calendar','월간 캘린더');return}if(e.target.closest('.calendar-card .card-head'))route('calendar','월간 캘린더')});
const empty = t => `<div class="empty">${t}</div>`;
async function renderPeriodsPanel(){
  const rows=await guard(()=>api.listPeriods());if(!rows)return;
  const first=rows[0],last=rows[rows.length-1],range=first?`${esc(first.label)} ${esc(first.startTime)} ~ ${esc(last.label)} ${esc(last.endTime)}`:'아직 없음';
  $('#view').insertAdjacentHTML('afterbegin',`<details class="period-panel period-fold"><summary><span class="pf-title">⏱ 교시 시간</span><span class="pf-range">${range}</span><button type="button" class="ghost" id="editPeriodsInline">시간 편집</button></summary><div class="period-summary">${rows.map(x=>`<span><strong>${esc(x.label)}</strong> ${esc(x.startTime)}~${esc(x.endTime)}</span>`).join('')}</div></details>`);
  $('#editPeriodsInline').onclick=e=>{e.preventDefault();e.stopPropagation();renderPeriodEditor()};
}
async function renderDayJournal(){await renderRecords('journal','일일 업무');await renderPeriodsPanel()}
async function renderClassTimetable(){await renderRecords('classes','시간표');await renderPeriodsPanel();await window.Extras?.ttChanges($('#view'))}
async function renderPeriodEditor(){
  let rows=await guard(()=>api.listPeriods());if(!rows)return;
  const dialog=$('#periodDialog');
  const current=state.schools.find(x=>x.id===state.activeSchoolId);
  const level=state.setupProfile.schools.find(x=>x.name===current?.name)?.level||'middle';
  const collect=()=>{rows=Array.from(document.querySelectorAll('.period-edit-row'),row=>({label:row.querySelector('[data-field="label"]').value,startTime:row.querySelector('[data-field="startTime"]').value,endTime:row.querySelector('[data-field="endTime"]').value}))};
  const draw=()=>{
    $('#periodDialogBody').innerHTML=`<div class="period-editor"><div class="period-editor-head"><div><h2>교시 시간</h2><p>${state.academicYear}학년도 교시 시간이에요. 수업 시간표와 일일 업무 화면에 이 시간을 보여줘요.</p></div></div><div class="period-editor-list"><h3>${levels[level]} <small>${esc(current?.name||'')}</small></h3>${rows.map((row,index)=>`<div class="period-edit-row"><input data-field="label" aria-label="교시 이름" maxlength="40" value="${esc(row.label)}" placeholder="교시 이름"><input data-field="startTime" aria-label="시작 시간" type="time" value="${esc(row.startTime)}"><span>~</span><input data-field="endTime" aria-label="끝 시간" type="time" value="${esc(row.endTime)}"><button type="button" class="period-remove" data-remove="${index}">빼기</button></div>`).join('')}<button type="button" class="ghost" id="periodAdd">줄 추가</button></div><div class="period-editor-footer"><button type="button" class="ghost" id="periodCancel">닫기</button><button type="button" class="primary" id="periodSave">저장</button></div></div>`;
    document.querySelectorAll('[data-remove]').forEach(button=>button.onclick=()=>{collect();rows.splice(Number(button.dataset.remove),1);draw()});
    $('#periodAdd').onclick=()=>{collect();rows.push({label:'',startTime:'',endTime:''});draw();document.querySelectorAll('.period-edit-row input')[rows.length*3-3]?.focus()};
    $('#periodCancel').onclick=()=>dialog.close();
    $('#periodSave').onclick=async()=>{collect();const saved=await guard(()=>api.savePeriods(rows));if(!saved)return;dialog.close();toast('교시 시간을 저장했습니다.');if(state.currentPage==='classes'||state.currentPage==='journal')route(state.currentPage,state.currentSection)};
  };
  draw();dialog.showModal();
}
const dashboardDefaults = [
  /* 1줄: 큰 캘린더 */ {key:'calendar',label:'캘린더',width:12},
  /* 2줄 */ {key:'dayTimetable',label:'오늘 시간표',width:4},{key:'weekEvents',label:'이번 주 행사',width:4},{key:'meal',label:'오늘 급식',width:4},
  /* 3줄 */ {key:'memo',label:'빠른 메모',width:4},{key:'links',label:'외부 웹앱',width:4},{key:'dday',label:'D-Day 카운터',width:4},
  /* 아래는 기본으로 숨김 — 대시보드 꾸미기에서 켤 수 있어요 */
  {key:'tasks',label:'오늘 할 일·일정',width:8,visible:false},
  {key:'upcoming',label:'다가오는 업무',width:4,visible:false},
  /* 아래 4개는 기본으로 숨김 — 대시보드 꾸미기에서 켤 수 있어요 */
  {key:'alarms',label:'다음 알람',width:4,visible:false},{key:'monthChart',label:'월별 행사 수',width:4,visible:false},{key:'academic',label:'학사일정',width:4,visible:false},
  {key:'journal',label:'업무일지',width:4,visible:false},{key:'events',label:'행사',width:4,visible:false},
  {key:'classes',label:'수업',width:4,visible:false},{key:'housekeeping',label:'살림',width:4,visible:false},
  {key:'budget',label:'예산',width:4,visible:false},{key:'school',label:'학교',width:4,visible:false},
  {key:'memoBoard',label:'메모 모음',width:4,visible:false},{key:'info',label:'정보함',width:4,visible:false},
  {key:'settings',label:'설정',width:4,visible:false},{key:'weather',label:'날씨',width:4,visible:false}
];
const GRID_COLS=12,ROW_PX=24,MIN_ROWS=6,MAX_ROWS=80;
const dashDefaultRows={calendar:32},dashMin=key=>key==='calendar'?11:MIN_ROWS;
const dashOverlap=(a,b)=>a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.rows&&b.y<a.y+a.rows;
const dashFirstFree=(placed,width,rows)=>{for(let y=0;y<600;y++)for(let x=0;x<=GRID_COLS-width;x++){const c={x,y,width,rows};if(!placed.some(p=>dashOverlap(c,p)))return {x,y}}return {x:0,y:0}};
const dashGeo=i=>Number.isInteger(i?.x)&&i.x>=0&&i.x<=9&&Number.isInteger(i.y)&&i.y>=0&&i.y<=600&&Number.isInteger(i.rows)&&i.rows>=MIN_ROWS&&i.rows<=MAX_ROWS?{x:i.x,y:i.y,rows:i.rows}:{};
/* 자유 배치: 보이는 카드마다 칸 위치(x,y)와 크기(width,rows)를 정하고, 서로 겹치면 가장 가까운 빈자리로 옮김 */
const normalizeFree=(layout,pinKey)=>{const out=layout.map(i=>({...i})),placed=[];
  const geo=out.filter(i=>i.visible&&Number.isInteger(i.rows)&&Number.isInteger(i.x)&&Number.isInteger(i.y)).sort((a,b)=>(b.key===pinKey)-(a.key===pinKey)||a.y-b.y||a.x-b.x);
  for(const i of geo){i.rows=Math.max(i.rows,dashMin(i.key));i.x=Math.max(0,Math.min(i.x,GRID_COLS-i.width));
    if(pinKey&&i.key!==pinKey){let hit;while((hit=placed.find(p=>dashOverlap(i,p))))i.y=hit.y+hit.rows}   /* 옮긴 카드가 우선, 겹친 카드는 아래로 밀림 */
    else if(placed.some(p=>dashOverlap(i,p))){const f=dashFirstFree(placed,i.width,i.rows);i.x=f.x;i.y=f.y}placed.push(i)}
  for(const i of out)if(i.visible&&!placed.includes(i)){i.rows=Number.isInteger(i.rows)?i.rows:(dashDefaultRows[i.key]||18);const f=dashFirstFree(placed,i.width,i.rows);i.x=f.x;i.y=f.y;placed.push(i)}
  /* 위로 올리기: 위가 비면 그 카드만 위로 (좌우는 그대로) */
  for(const i of [...placed].sort((a,b)=>a.y-b.y||a.x-b.x)){while(i.y>0&&!placed.some(p=>p!==i&&dashOverlap({...i,y:i.y-1},p)))i.y--}
  return out};
function cleanDashboardLayout(saved){
  if(!Array.isArray(saved))return dashboardDefaults.map(x=>({...x,height:0,visible:x.visible!==false}));
  const known=new Map(dashboardDefaults.map(x=>[x.key,x])),seen=new Set(),ordered=[];
  for(const item of saved){const base=known.get(item?.key);if(!base||seen.has(base.key))continue;seen.add(base.key);ordered.push({...base,width:Number.isInteger(item.width)&&item.width>=3&&item.width<=12?item.width:base.width,height:Number.isInteger(item.height)&&item.height>=260&&item.height<=820?item.height:0,visible:item.visible!==false,...dashGeo(item)})}
  const fresh=dashboardDefaults.filter(x=>!seen.has(x.key)).map(x=>({...x,height:0,visible:x.visible!==false})),lead=fresh.filter(x=>['weekEvents','dday','monthChart','dayTimetable'].includes(x.key));
  return lead.concat(ordered,fresh.filter(x=>!lead.includes(x)));
}
const memoColors=['cream','lilac','mint','sky'];
const memoColor=value=>memoColors.includes(value)?value:'cream';
function memoUpdatedLabel(value){
  if(!value)return '날짜 정보 없음';
  if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
  const date=new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)?value.replace(' ','T')+'Z':value);
  return Number.isNaN(date.getTime())?value:new Intl.DateTimeFormat('ko-KR',{year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'}).format(date);
}
function openMemoNote(row,editImmediately=false){
  const dialog=$('#memoDialog'),color=memoColor(row.color);
  dialog.innerHTML=`<div class="sticky-note ${color}"><div class="sticky-top"><div class="sticky-palette" aria-label="메모 색상">${memoColors.map((name,index)=>`<button type="button" data-sticky-color="${name}" aria-label="${['크림','라벤더','민트','하늘'][index]}" aria-pressed="${name===color}"></button>`).join('')}</div><div class="sticky-tools"><button type="button" id="stickyEdit" aria-label="메모 수정" title="수정">✎</button><button type="button" id="stickyDelete" aria-label="메모 삭제" title="삭제">▤</button><button type="button" id="stickyClose" aria-label="닫기" title="닫기">×</button></div></div><div class="sticky-content"><p id="stickyText">${esc(row.body)}</p><textarea id="stickyInput" maxlength="4000" aria-label="메모 내용 수정" hidden>${esc(row.body)}</textarea><div class="sticky-edit-actions" id="stickyEditActions" hidden><button type="button" id="stickySave">저장</button><button type="button" id="stickyCancel">취소</button></div></div><footer>수정됨: ${esc(memoUpdatedLabel(row.updated_at))}</footer></div>`;
  const refreshTimestamp=async()=>{const latest=(await guard(()=>api.listMemos()))?.find(item=>item.id===row.id);if(latest){row.updated_at=latest.updated_at;dialog.querySelector('footer').textContent=`수정됨: ${memoUpdatedLabel(row.updated_at)}`}};
  dialog.querySelector('#stickyClose').onclick=()=>dialog.close();
  dialog.querySelector('#stickyEdit').onclick=()=>{dialog.querySelector('#stickyText').hidden=true;dialog.querySelector('#stickyInput').hidden=false;dialog.querySelector('#stickyEditActions').hidden=false;dialog.querySelector('#stickyInput').focus()};
  dialog.querySelector('#stickyCancel').onclick=()=>{dialog.querySelector('#stickyText').hidden=false;dialog.querySelector('#stickyInput').hidden=true;dialog.querySelector('#stickyEditActions').hidden=true;dialog.querySelector('#stickyInput').value=row.body};
  dialog.querySelector('#stickySave').onclick=async()=>{const body=dialog.querySelector('#stickyInput').value;if(await guard(()=>api.updateMemo(row.id,body))){row.body=body.trim();dialog.querySelector('#stickyText').textContent=row.body;dialog.querySelector('#stickyCancel').click();await refreshTimestamp();toast('메모를 수정했습니다.')}};
  dialog.querySelector('#stickyDelete').onclick=async()=>{if(!(await askConfirm('이 메모를 삭제할까요?')))return;if(await guard(()=>api.deleteMemo(row.id))){dialog.close();toast('메모를 삭제했습니다.')}};
  dialog.querySelectorAll('[data-sticky-color]').forEach(button=>button.onclick=async()=>{if(await guard(()=>api.setMemoColor(row.id,button.dataset.stickyColor))){row.color=button.dataset.stickyColor;dialog.querySelector('.sticky-note').className=`sticky-note ${row.color}`;dialog.querySelectorAll('[data-sticky-color]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));await refreshTimestamp()}});
  dialog.onclose=()=>{if(state.currentPage==='home')renderHome()};
  dialog.showModal();
  if(editImmediately)dialog.querySelector('#stickyEdit').click();
}
function upcomingDday(date,today){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))return '날짜 미정';
  const days=Math.round((Date.UTC(...date.split('-').map((part,index)=>Number(part)-(index===1?1:0)))-Date.UTC(...today.split('-').map((part,index)=>Number(part)-(index===1?1:0))))/86400000);
  return days===0?'D-day':days>0?`D-${days}`:`D+${-days}`;
}
const dashboardModuleWidgets={
  journal:{page:'journal',sections:['일일 업무'],description:'하루와 이번 달의 업무를 살펴보세요.'},
  events:{page:'events',sections:['일반행사','월간프로그램','홍보물'],description:'준비 중인 행사와 홍보물을 확인하세요.'},
  classes:{page:'classes',sections:['시간표','수업달력','차시계획','도서관 예약','자료함'],description:'수업 시간표와 자료를 열어보세요.'},
  housekeeping:{page:'housekeeping',sections:['시설·비품','구입·정리'],description:'시설과 비품 기록을 살펴보세요.'},
  budget:{page:'budget',sections:['도서관운영비','도서구입비','외부 예산','연도별 예산 기록'],description:'학교별 예산과 지출을 확인하세요.'},
  school:{page:'classes',sections:['시간표'],description:'시간표를 열어보세요.'},
  memoBoard:{page:'memo',sections:['매년','교과별 도서목록','자유 메모'],description:'월별 메모와 도서목록을 열어보세요.'},
  info:{page:'info',sections:['사이트 계정','외부 웹앱','계획서','법령'],description:'저장한 계정과 바로가기를 확인하세요.'},
  settings:{page:'settings',sections:[],description:'화면과 학교 설정을 관리하세요.'}
};
function dashboardModuleCard(key,rows,d){
  const config=dashboardModuleWidgets[key],profile=state.setupProfile;
  const enabled=key==='settings'||(key==='classes'?profile.classTab:(key==='events'?profile.tabs.events||profile.tabs.monthlyProgram:profile.tabs[config.page]!==false));
  const sections=key==='events'?config.sections.filter(section=>section==='월간프로그램'?profile.tabs.monthlyProgram:profile.tabs.events):key==='housekeeping'?[...config.sections,'재고']:config.sections;
  const title=dashboardDefaults.find(item=>item.key===key).label;
  const count=key==='info'?`${rows.length}개 계정`:key==='memoBoard'?`${rows.length+d.memos.length}개 메모`:key==='settings'?state.appearanceMode==='dark'?'어두운 화면':'밝은 화면':`${rows.length}개 기록`;
  const recent=rows.slice(0,2).map(row=>`<div class="widget-recent"><span>${esc(row.section||'기록')}</span><strong>${esc(row.title||row.site_name||'이름 없음')}</strong></div>`).join('');
  return `<article class="card widget-module" data-dash="${key}"><div class="card-head"><h2>${esc(title)}</h2><small>${esc(count)}</small></div><p>${esc(enabled?config.description:'처음 설정에서 이 메뉴가 꺼져 있습니다.')}</p>${enabled?`${recent||'<div class="widget-module-empty">아직 기록이 없습니다.</div>'}<div class="widget-shortcuts">${sections.map(section=>`<button type="button" data-widget-page="${config.page}" data-widget-section="${esc(section)}">${esc(section)}</button>`).join('')||`<button type="button" data-widget-page="settings" data-widget-section="">설정 열기</button>`}</div>`:`<div class="widget-shortcuts"><button type="button" data-widget-page="settings" data-widget-section="">설정에서 켜기</button></div>`}</article>`;
}
const dashboardStylePresets={
  paper:{backgroundColor:'#f4f3ef',cardColor:'#fffefa',textColor:'#202a36',accentColor:'#465ec6'},
  ink:{backgroundColor:'#1a1e23',cardColor:'#292f38',textColor:'#f3f5f7',accentColor:'#75a9f4'},
  mint:{backgroundColor:'#e8f5ed',cardColor:'#fffefa',textColor:'#183d35',accentColor:'#218a78'},
  lavender:{backgroundColor:'#f0ecf9',cardColor:'#fffefa',textColor:'#332b4b',accentColor:'#7664ac'},
  peach:{backgroundColor:'#f9eee7',cardColor:'#fffefa',textColor:'#523226',accentColor:'#c76745'}
};
const defaultDashboardStyle=()=>({preset:'paper',...dashboardStylePresets.paper,active:false,opacity:100,blur:0,radius:9,gap:16,fontScale:100,shadow:true,backgroundImage:''});
function cleanDashboardStyle(saved){const base=defaultDashboardStyle();if(!saved||typeof saved!=='object')return base;const next={...base,...saved};if(!dashboardStylePresets[next.preset]&&next.preset!=='custom')next.preset='paper';for(const key of ['backgroundColor','cardColor','textColor','accentColor'])if(!/^#[0-9a-fA-F]{6}$/.test(next[key]))next[key]=base[key];return next}
function applyDashboardStyle(style,active){
  const view=$('#view');view.classList.toggle('dash-style-active',!!active);
  if(!active){view.style.removeProperty('background-image');return}
  for(const [key,value] of Object.entries({'--dash-bg':style.backgroundColor,'--dash-card':style.cardColor,'--dash-text':style.textColor,'--dash-accent':style.accentColor,'--dash-opacity':`${style.opacity}%`,'--dash-blur':`${style.blur}px`,'--dash-radius':`${style.radius}px`,'--dash-gap':`${style.gap}px`,'--dash-font':style.fontScale/100,'--dash-shadow':style.shadow?'0 12px 28px -18px #17213b55':'none'}))view.style.setProperty(key,value);
  view.style.backgroundImage=style.backgroundImage?`url("${style.backgroundImage}")`:'';
}
function dashboardStyleHtml(style){
  const slider=(key,label,min,max,unit)=>`<label class="style-range"><span>${label} <output data-style-output="${key}">${style[key]}${unit}</output></span><input type="range" data-style-field="${key}" min="${min}" max="${max}" value="${style[key]}"></label>`;
  const color=(key,label)=>`<label class="style-color">${label}<input type="color" data-style-field="${key}" value="${style[key]}"></label>`;
  return `<div class="dashboard-style-panel" ${state.dashboardEditorTab==='style'?'':'hidden'}><h3>화면 분위기</h3><div class="style-presets">${Object.entries(dashboardStylePresets).map(([key,colors])=>`<button type="button" data-style-preset="${key}" aria-pressed="${style.preset===key}"><span></span>${{paper:'밝은 종이',ink:'짙은 잉크',mint:'민트',lavender:'라벤더',peach:'살구'}[key]}</button>`).join('')}</div><h3>카드 모양</h3>${slider('opacity','카드 불투명도',55,100,'%')}${slider('blur','카드 뒤 흐림',0,20,'px')}${slider('radius','둥근 모서리',0,24,'px')}${slider('gap','카드 간격',8,28,'px')}${slider('fontScale','글씨 크기',85,130,'%')}<button type="button" class="style-check" id="styleShadow" role="switch" aria-checked="${style.shadow}">그림자 <span>${style.shadow?'ON':'OFF'}</span></button><h3>색상</h3><div class="style-colors">${color('backgroundColor','배경')}${color('cardColor','카드')}${color('textColor','글자')}${color('accentColor','포인트')}</div><h3>배경 이미지</h3><input type="file" id="dashboardBackgroundImage" accept="image/png,image/jpeg,image/webp"><small>이 PC에만 저장합니다. PNG·JPG·WebP, 1MB 이하.</small><button type="button" class="ghost" id="dashboardBackgroundClear" ${style.backgroundImage?'':'disabled'}>이미지 지우기</button><button type="button" class="ghost" id="dashboardStyleReset">스타일 초기화</button></div>`;
}
const weatherDescription=code=>({0:'맑음',1:'대체로 맑음',2:'구름 조금',3:'흐림',45:'안개',48:'안개',51:'이슬비',61:'비',63:'비',65:'강한 비',71:'눈',73:'눈',75:'강한 눈',80:'소나기',53:'이슬비',55:'이슬비',56:'어는 이슬비',57:'어는 이슬비',66:'어는 비',67:'어는 비',77:'눈',81:'소나기',82:'강한 소나기',85:'눈 소나기',86:'눈 소나기',96:'뇌우·우박',99:'뇌우·우박',95:'뇌우'}[code]||'날씨 정보');
const dustGrade=(v,t)=>Number.isFinite(v)?(v<=t[0]?['좋음','good']:v<=t[1]?['보통','ok']:v<=t[2]?['나쁨','bad']:['매우나쁨','worse']):null;
const dustInfo=f=>[['미세먼지',dustGrade(Number(f?.pm10),[30,80,150]),f?.pm10],['초미세먼지',dustGrade(Number(f?.pm2_5),[15,35,75]),f?.pm2_5]].filter(x=>x[1]);
const dustHtml=f=>{const d=dustInfo(f);return d.length?`<div class="dust-row">${d.map(([n,g,v])=>`<span class="dust-pill ${g[1]}" title="${n} ${Math.round(Number(v))}㎍/㎥"><b>${n}</b> ${g[0]}</span>`).join('')}</div>`:''};
const dustChip=f=>{const d=dustInfo(f);return d.length?`<span class="dust-chip">${d.map(([n,g])=>`<i class="dust-dot ${g[1]}"></i>${n==='미세먼지'?'미세':'초미세'} ${g[0]}`).join(' · ')}</span>`:''};
function weatherWidget(data){
  const config=data?.config,forecast=data?.forecast;
  return `<article class="card widget-module weather-widget" data-dash="weather"><div class="card-head"><h2>날씨</h2><small>${esc(config?.city||'지역 미설정')}</small></div>${forecast?`<div class="weather-reading"><strong>${Math.round(Number(forecast.temperature_2m))}°</strong><span>${esc(weatherDescription(forecast.weather_code))}<br>습도 ${Math.round(Number(forecast.relative_humidity_2m))}%</span></div>${dustHtml(forecast)}`:`<div class="widget-module-empty">${esc(config?.enabled?data?.error||'날씨를 불러오지 못했습니다.':'지역을 선택해 날씨를 켜세요.')}</div>`}<p>${config?.enabled?`홈을 열어두면 ${config.interval}분마다 갱신 · 지역 좌표만 Open-Meteo에 전송`:'날씨 조회는 직접 켠 뒤에만 시작됩니다.'}</p><div class="widget-shortcuts"><button type="button" data-weather-settings>지역·갱신 설정</button>${config?.enabled?'<button type="button" data-weather-refresh>지금 갱신</button>':''}</div></article>`;
}
function openWeatherSettings(data){
  const dialog=$('#weatherDialog');let selected=data?.config?{...data.config}:{city:'',latitude:0,longitude:0,interval:30,enabled:false};
  dialog.innerHTML=`<div class="weather-settings"><div class="weather-settings-head"><div><span>선택 기능</span><h2>날씨 설정</h2></div><button type="button" id="weatherClose" aria-label="닫기">×</button></div><p>지역 검색 시 입력한 이름이, 날씨를 켜면 선택한 지역의 좌표가 Open-Meteo로 전송됩니다. 업무 기록은 전송되지 않습니다.</p><label>지역 검색<input id="weatherQuery" value="${esc(selected.city)}" placeholder="예: 진주"></label><button type="button" id="weatherSearch">지역 찾기</button><div id="weatherResults" role="listbox"></div><span class="weather-chosen">선택한 지역: <strong id="weatherChosen">${esc(selected.city||'없음')}</strong></span><fieldset><legend>갱신 주기</legend>${[15,30,60].map(value=>`<button type="button" data-weather-interval="${value}" aria-pressed="${selected.interval===value}">${value===60?'1시간':value+'분'}</button>`).join('')}</fieldset><button type="button" class="widget-toggle ${selected.enabled?'on':''}" id="weatherEnabled" role="switch" aria-checked="${selected.enabled}">${selected.enabled?'ON':'OFF'}</button><span>날씨 조회 켜기</span><div class="weather-settings-actions"><button type="button" class="ghost" id="weatherCancel">취소</button><button type="button" class="primary" id="weatherSave">저장</button></div></div>`;
  dialog.querySelector('#weatherClose').onclick=dialog.querySelector('#weatherCancel').onclick=()=>dialog.close();
  dialog.querySelector('#weatherSearch').onclick=async()=>{const results=await guard(()=>api.weatherSearch(dialog.querySelector('#weatherQuery').value));if(!results)return;const box=dialog.querySelector('#weatherResults');box.innerHTML=results.length?results.map((row,index)=>`<button type="button" data-weather-result="${index}" role="option">${esc(row.name)}${row.region?' · '+esc(row.region):''}${row.country?' · '+esc(row.country):''}</button>`).join(''):'검색 결과가 없습니다.';box.querySelectorAll('[data-weather-result]').forEach(button=>button.onclick=()=>{const row=results[Number(button.dataset.weatherResult)];selected={...selected,city:[row.name,row.region].filter(Boolean).join(' · '),latitude:row.latitude,longitude:row.longitude};dialog.querySelector('#weatherChosen').textContent=selected.city})};
  dialog.querySelectorAll('[data-weather-interval]').forEach(button=>button.onclick=()=>{selected.interval=Number(button.dataset.weatherInterval);dialog.querySelectorAll('[data-weather-interval]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)))});
  dialog.querySelector('#weatherEnabled').onclick=e=>{selected.enabled=!selected.enabled;e.currentTarget.classList.toggle('on',selected.enabled);e.currentTarget.setAttribute('aria-checked',String(selected.enabled));e.currentTarget.textContent=selected.enabled?'ON':'OFF'};
  dialog.querySelector('#weatherSave').onclick=async()=>{if(selected.enabled&&!selected.city){toast('먼저 지역을 검색해 선택하세요.',true);return}if(await guard(()=>api.weatherSave(selected))){state.weatherLastAttempt=0;dialog.close();renderHome()}};
  dialog.showModal();
}
/* ---- 홈 보강: 분류 탭 · 위젯 패널 정리 · D-Day · 할 일 빠른 입력 ---- */
const HOME_CATS={'일정':['weekEvents','dday','monthChart','dayTimetable','calendar','academic','upcoming','alarms'],'업무':['tasks','journal','events','classes','housekeeping','budget','school'],'정보':['meal','weather','memo','memoBoard','info','links'],'관리':['settings']};
const HOME_ICONS={weekEvents:'🎉',dday:'🎯',monthChart:'📊',dayTimetable:'📋',tasks:'✅',timetable:'🗓️',calendar:'📅',meal:'🍱',academic:'🏫',memo:'📝',upcoming:'⏳',alarms:'🔔',links:'🔗',journal:'✏️',events:'🎉',classes:'📚',housekeeping:'🧰',budget:'💰',school:'🏫',memoBoard:'🗒️',info:'ℹ️',settings:'⚙️',weather:'⛅'};
function homeTabs(){
  const view=$('#view'),bar=view.querySelector('.dashboard-toolbar');if(!bar)return;
  const tabs=['전체',...Object.keys(HOME_CATS)];state.homeTab ||= '전체';
  bar.insertAdjacentHTML('afterend',`<div class="home-tabs" role="tablist" aria-label="홈 분류">${tabs.map(t=>`<button type="button" role="tab" data-home-tab="${t}" aria-selected="${t===state.homeTab}">${t}</button>`).join('')}</div>`);
  const apply=()=>{const t=state.homeTab;view.querySelectorAll('.dashboard [data-dash]').forEach(c=>c.classList.toggle('home-hidden',t!=='전체'&&!HOME_CATS[t].includes(c.dataset.dash)));view.querySelectorAll('[data-home-tab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.homeTab===t)))};
  view.querySelectorAll('[data-home-tab]').forEach(b=>b.onclick=()=>{state.homeTab=b.dataset.homeTab;apply()});
  homeTabs.apply=apply;apply();
}
function groupEditor(){
  const list=$('#view .dashboard-editor-list');if(!list||list.dataset.grouped)return;list.dataset.grouped='1';
  // The shortcut cards (default OFF) only duplicate the side menu, so they stay out of the list unless someone already turned one on.
  const SHORTCUTS=['journal','events','classes','housekeeping','budget','school','memoBoard','info','settings'];
  list.querySelectorAll('.dashboard-editor-row').forEach(r=>{if(SHORTCUTS.includes(r.dataset.layoutKey)&&!r.querySelector('.widget-toggle.on'))r.remove()});
  const rows=[...list.querySelectorAll('.dashboard-editor-row')],byKey=new Map(rows.map(r=>[r.dataset.layoutKey,r])),frag=document.createDocumentFragment(),used=new Set();
  for(const [cat,keys] of Object.entries(HOME_CATS)){const mine=keys.map(k=>byKey.get(k)).filter(Boolean);if(!mine.length)continue;const title=document.createElement('div');title.className='dash-group-title';title.textContent=cat;frag.append(title);mine.forEach(r=>{used.add(r);frag.append(r)})}
  rows.filter(r=>!used.has(r)).forEach(r=>frag.append(r));
  rows.forEach(r=>{const n=r.querySelector('.dashboard-editor-name');if(n&&!n.querySelector('.dash-ico'))n.insertAdjacentHTML('afterbegin',`<span class="dash-ico">${HOME_ICONS[r.dataset.layoutKey]||'▫️'}</span>`)});
  list.replaceChildren(frag);
}
const ddayNum=(date,today)=>Math.round((new Date(`${date}T12:00:00`)-new Date(`${today}T12:00:00`))/864e5);
const ddLabel=n=>n===0?'D-Day':n>0?`D-${n}`:`D+${-n}`;
const DDAY_ICONS=['🎉','🏖️','✈️','📌','📚','🎓','⭐','🎂'];
function ddayHtml(rows,today){
  const items=rows.filter(r=>r.record_date).map(r=>({r,n:ddayNum(r.record_date,today)})).sort((a,b)=>(a.n<0)-(b.n<0)||Math.abs(a.n)-Math.abs(b.n));
  const icon=r=>{try{return JSON.parse(r.details||'{}').icon||'📌'}catch{return '📌'}};
  return `<div class="wb-dday-card"><button type="button" class="dd-add" id="ddAdd">+ D-Day 추가</button><form class="dd-form" id="ddForm" hidden><select name="icon" aria-label="아이콘">${DDAY_ICONS.map(i=>`<option>${i}</option>`).join('')}</select><input name="title" placeholder="이름 (예: 겨울방학)" maxlength="30" required><input name="date" type="date" required><button class="primary">저장</button></form><div class="dd-list">${items.map(({r,n})=>`<div class="dd-item ${n<0?'past':''}"><span class="dd-ico">${icon(r)}</span><div class="dd-main"><strong>${esc(r.title)}</strong><small>${esc(r.record_date)}</small></div><b class="dd-n">${ddLabel(n)}</b><button type="button" class="dd-del" data-dday-del="${r.id}" aria-label="${esc(r.title)} 삭제">×</button></div>`).join('')||'<p class="wb-none">방학·시험·행사처럼 기다리는 날을 추가해 보세요.</p>'}</div></div>`;
}
function wireDday(){
  const add=$('#ddAdd'),form=$('#ddForm');if(!add||!form)return;
  add.onclick=()=>{form.hidden=!form.hidden;if(!form.hidden)form.elements.title.focus()};
  form.onsubmit=async e=>{e.preventDefault();const f=new FormData(form);const ok=await guard(()=>api.saveRecord({module:'dday',section:'D-Day',title:String(f.get('title')).trim(),recordDate:f.get('date'),amount:null,content:'',details:{icon:f.get('icon')}}));if(ok){toast('D-Day를 추가했습니다.');renderHome()}};
  document.querySelectorAll('[data-dday-del]').forEach(b=>b.onclick=async()=>{if(!(await askConfirm('이 D-Day를 삭제할까요?')))return;if(await guard(()=>api.deleteRecord(Number(b.dataset.ddayDel),'dday','D-Day')))renderHome()});
}
function parseQuickTask(text,today){
  let title=String(text||'').trim(),dueDate=today,priority=0;
  const add=n=>{const d=new Date(`${today}T12:00:00`);d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
  title=title.replace(/!(높음|보통|낮음)/g,(m,k)=>{priority={높음:3,보통:2,낮음:1}[k];return ''});
  title=title.replace(/(^|\s)(오늘|내일|모레|글피)(?=\s|$)/,(m,sp,w)=>{dueDate=add({오늘:0,내일:1,모레:2,글피:3}[w]);return sp});
  title=title.replace(/(^|\s)(\d{1,2})\/(\d{1,2})(?=\s|$)/,(m,sp,mo,da)=>{dueDate=`${today.slice(0,4)}-${String(mo).padStart(2,'0')}-${String(da).padStart(2,'0')}`;return sp});
  title=title.replace(/\s+/g,' ').trim()||String(text||'').trim();
  return {title,dueDate,priority};
}
async function homeWeather(){
  const slot=$('#view .dashboard-toolbar>span');if(!slot)return;
  const emoji=code=>({0:'☀️',1:'🌤️',2:'⛅',3:'☁️',45:'🌫️',48:'🌫️',51:'🌦️',61:'🌧️',63:'🌧️',65:'🌧️',71:'🌨️',73:'🌨️',75:'❄️',80:'🌦️',53:'🌦️',55:'🌦️',56:'🌧️',57:'🌧️',66:'🌧️',67:'🌧️',77:'🌨️',81:'🌦️',82:'⛈️',85:'🌨️',86:'🌨️',96:'⛈️',99:'⛈️',95:'⛈️'}[code]||'🌡️');
  const data=await guard(()=>api.weather());if(!slot.isConnected)return;
  const f=data?.forecast,c=data?.config;
  slot.innerHTML=f&&c?.enabled?`<button type="button" class="home-weather" title="날씨 설정"><span>${emoji(f.weather_code)}</span><strong>${Math.round(Number(f.temperature_2m))}°C</strong><span>습도 ${Math.round(Number(f.relative_humidity_2m))}%</span>${dustChip(f)}<span>${esc(weatherDescription(f.weather_code))}</span><small>${esc(c.city)}</small></button>`:'<button type="button" class="home-weather off">⛅ 날씨 켜기</button>';
  slot.querySelector('.home-weather').onclick=()=>openWeatherSettings(data||{config:null});
}
/* 홈 위젯: 이번 주 행사 · D-Day 카운터 · 월별 행사 수 (다른 카드와 똑같이 이동·숨김·순서 변경) */
function wireDayTt(){document.querySelectorAll('[data-tt-day]').forEach(b=>b.onclick=()=>{state.ttOffset=(state.ttOffset||0)+Number(b.dataset.ttDay);renderHome()});document.querySelector('[data-tt-today]')?.addEventListener('click',()=>{state.ttOffset=0;renderHome()});
  // 겹친 격주 수업 고르기: 고른 수업은 그 주 차례, 나머지는 다른 주 차례로 바꿔요
  document.querySelectorAll('[data-tt-pick]').forEach(b=>b.onclick=async()=>{const r=await guard(()=>api.timetablePickWeek(Number(b.dataset.ttPick),b.dataset.ttDate));if(r){toast(r.changed?`격주를 정리했어요. 이 주는 ${b.textContent}, 다음 주는 나머지 수업이 보여요.`:'이미 그렇게 되어 있어요.');renderHome()}});
  document.querySelectorAll('[data-tt-clash-ok]').forEach(b=>b.onclick=()=>{localStorage.setItem(b.dataset.ttClashOk,'1');renderHome()})}
async function infoCardsHtml(){
  const rows=(await guard(()=>api.listRecords('events','일반행사')))||[],dd=(await guard(()=>api.listRecords('dday','D-Day')))||[],periods=(await guard(()=>api.listPeriods()))||[],cls=(await guard(()=>api.listRecords('classes','시간표')))||[];
  const rotation=await rotationEnsure(api,guard,(await guard(()=>api.listRecords('rotation','격주')))||[],cls,state.today);
  const today=state.today,pad=n=>String(n).padStart(2,'0'),ymd=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  const base=new Date(`${today}T12:00:00`),shift=(base.getDay()+6)%7,mon=new Date(base);mon.setDate(base.getDate()-shift);const sun=new Date(mon);sun.setDate(mon.getDate()+6);
  const from=ymd(mon),to=ymd(sun),dated=rows.filter(r=>r.record_date).sort((a,b)=>a.record_date.localeCompare(b.record_date));
  const week=dated.filter(r=>r.record_date>=from&&r.record_date<=to),next=dated.find(r=>r.record_date>=today);
  const startYear=base.getMonth()+1>=3?base.getFullYear():base.getFullYear()-1;
  const months=Array.from({length:12},(_,i)=>{const m=((i+2)%12)+1,y=m>=3?startYear:startYear+1,key=`${y}-${pad(m)}`;return {m,key,n:dated.filter(r=>r.record_date.startsWith(key)).length}});
  const max=Math.max(1,...months.map(x=>x.n)),curKey=today.slice(0,7),md=s=>`${Number(s.slice(5,7))}/${Number(s.slice(8,10))}`;
  const place=r=>{try{const v=JSON.parse(r.details||'{}');return v.place?' · '+esc(v.place):''}catch{return ''}};
  const nextHtml=next?`<div class="wb-next"><strong class="wb-dday">${esc(upcomingDday(next.record_date,today))}</strong><div><div class="wb-title">${esc(next.title)}</div><small>${esc(next.record_date)}${place(next)}</small></div></div>`:'<div class="wb-next"><div><div class="wb-title muted">예정된 행사가 없어요</div><small>행사 메뉴에서 일정을 추가하면 여기에 D-day가 떠요.</small></div></div>';
  const weekHtml=week.length?`<ul class="wb-week">${week.map(r=>`<li class="${r.record_date===today?'today':''}"><time>${md(r.record_date)}</time><span>${esc(r.title)}</span></li>`).join('')}</ul>`:'<p class="wb-none">이번 주에는 등록된 행사가 없습니다.</p>';
  const ttDay=new Date(base);ttDay.setDate(base.getDate()+(state.ttOffset||0));
  const ttWd='일월화수목금토'[ttDay.getDay()],ttOff=state.ttOffset||0,nowD=new Date(),nowHM=`${pad(nowD.getHours())}:${pad(nowD.getMinutes())}`;
  const ttHue=s=>{let h=0;for(const c of String(s||''))h=(h*31+c.charCodeAt(0))%360;return h};
  const ttDet=r=>{try{return JSON.parse(r.details||'{}')||{}}catch{return {}}};
  const ttType=rotationType(rotation,ymd(ttDay),today),ttHasRot=rotationUsed(cls),ttChg=((await guard(()=>api.listRecords('ttchange','변동')))||[]).filter(r=>r.record_date===ymd(ttDay)).map(r=>({r,v:ttDet(r)}));
  const ttRows=periods.map(p=>{
    const chg=ttChg.find(c=>c.v.period===p.label)||ttChg.find(c=>c.v.period==='*');
    const hits=chg?(chg.v.action==='replace'?(chg.v.classes||[]).map(c=>({title:c.title||'',details:JSON.stringify({group:c.group||''})})):[]):cls.filter(r=>{const v=ttDet(r);return v.weekday===ttWd&&v.period===p.label&&rotationShows(v.week,ttType)}),isNow=ttOff===0&&p.startTime&&p.endTime&&nowHM>=p.startTime&&nowHM<p.endTime;
    // 학급(색 칩)과 제목이 같으면 칩만 그려요(같은 글자가 두 번 나오지 않게)
    const ttSame=(a,b)=>String(a||'').replace(/\s+/g,'')===String(b||'').replace(/\s+/g,'');
    const ttName=(h,v)=>v.group&&!ttSame(v.group,h.title)?`${v.group} ${h.title||''}`.trim():(v.group||h.title||'수업');
    // 한 칸에 수업이 둘 이상이면 격주 주차가 겹친 거예요: 이 날 수업을 고르면 나머지는 다른 주로 옮겨요
    const clashKey='ttClashOk:'+hits.map(h=>h.id).sort().join(','),clash=!chg&&hits.length>1&&hits.every(h=>h.id)&&!localStorage.getItem(clashKey);
    const clashHtml=clash?`<div class="tt-clash"><small>격주 주차가 겹쳐 있어요. ${ttOff===0?'오늘':md(ymd(ttDay))} 수업을 골라 주세요</small>${hits.map(h=>`<button type="button" data-tt-pick="${h.id}" data-tt-date="${ymd(ttDay)}">${esc(ttName(h,ttDet(h)))}</button>`).join('')}<button type="button" class="tt-clash-ok" data-tt-clash-ok="${esc(clashKey)}" title="같이 하는 수업이면 그대로 둬요">둘 다 맞아요</button></div>`:'';
    return `<div class="tt-row ${isNow?'now':''}"><b>${esc(p.label)}</b><div class="tt-cells">${hits.map(h=>{const v=ttDet(h);return `<span class="tt-class" style="--tc:${ttHue(v.group||h.title)}">${esc(v.group||h.title||'수업')}</span>${v.group&&h.title&&!ttSame(v.group,h.title)?`<span class="tt-sub">${esc(h.title)}</span>`:''}`}).join('')||`<span class="tt-free">${chg?'수업 없음':'공강'}</span>`}${chg?`<span class="tt-chg" title="${esc(chg.v.note||'변동 시간표')}">변동</span>`:''}${clashHtml}</div></div>`}).join('');
  const ttHtml=`<article class="card info-card tt-card" data-dash="dayTimetable"><div class="card-head"><h2>${ttOff===0?'오늘':md(ymd(ttDay))} 시간표${ttHasRot?`<span class="tt-week">격주 반영</span>`:''}</h2><div class="tt-nav"><button type="button" data-tt-day="-1" aria-label="전날">‹</button><span>${ttWd}요일</span><button type="button" data-tt-day="1" aria-label="다음날">›</button>${ttOff?'<button type="button" class="tt-today" data-tt-today>오늘</button>':''}</div></div>${'월화수목금'.includes(ttWd)?(ttRows||'<p class="wb-none">교시 시간을 설정하면 시간표가 나와요.</p>'):'<p class="wb-none">주말에는 수업이 없어요.</p>'}</article>`;
  return `<article class="card info-card wk-card" data-dash="weekEvents"><div class="card-head"><h2>이번 주 행사</h2><small>${md(from)} ~ ${md(to)}</small></div>${nextHtml}${weekHtml}</article>`+
    `<article class="card info-card dd-card" data-dash="dday"><div class="card-head"><h2>D-Day 카운터</h2><small>${dd.filter(r=>r.record_date).length}개</small></div>${ddayHtml(dd,today)}</article>`+
    `<article class="card info-card mc-card" data-dash="monthChart"><div class="card-head"><h2>월별 행사 수</h2><small>${startYear}학년도 · 총 ${months.reduce((n,x)=>n+x.n,0)}건</small></div><div class="wb-bars">${months.map(x=>`<div class="wb-bar ${x.key===curKey?'cur':''}" title="${x.m}월 ${x.n}건"><span class="wb-n">${x.n||''}</span><i style="height:${Math.round(x.n/max*100)}%"></i><em>${x.m}</em></div>`).join('')}</div></article>`+ttHtml;
}
/* 홈 '오늘' 카드: 오늘 할 일(업무일지) + 오늘 일정을 시간순 한 목록으로 */
function todayCardHtml(d){
  const actions=(editAttr,delAttr,id,title)=>`<span class="dashboard-row-actions"><button type="button" ${editAttr}="${id}" aria-label="${esc(title)} 수정" title="수정">✎</button><button type="button" ${delAttr}="${id}" aria-label="${esc(title)} 삭제" title="삭제">×</button></span>`;
  const dayChip=date=>{if(!date||date===state.today)return '';return `<span class="dchip ${date<state.today?'late':'soon'}" title="${esc(date)}">${upcomingDday(date,state.today)}</span>`};
  const taskRow=x=>`<div class="row dashboard-edit-row" data-task-row="${x.id}"><input type="checkbox" data-task="${x.id}" ${x.completed?'checked':''}>${x.priority?`<i class="prio prio-${x.priority}" title="우선순위"></i>`:''}<span class="task-title ${x.completed?'done':''}">${esc(x.title)}</span>${x.pinned?'<span>📌</span>':''}${x.time?`<span class="pill">${esc(x.time)}</span>`:''}${dayChip(x.due_date)}${actions('data-task-edit','data-task-delete',x.id,x.title)}</div>`;
  const schedRow=x=>`<div class="row dashboard-edit-row sched" data-schedule-row="${x.id}"><span class="today-ico" title="일정" aria-label="일정">🕒</span><span class="task-title">${esc(x.title)}</span><span class="pill">${esc(x.start_time||'종일')}</span>${x.kind?`<span class="pill">${esc(x.kind)}</span>`:''}${x.source==='google'?'<span class="pill pill-g">Google</span>':x.source?'':actions('data-schedule-edit','data-schedule-delete',x.id,x.title)}</div>`;
  const items=[...d.tasks.map(x=>({k:'t',x,time:x.time||'',done:!!x.completed,prio:x.priority||0})),...d.schedule.map(x=>({k:'s',x,time:x.start_time||'',done:false,prio:0}))];
  const later=i=>i.k==='t'&&String(i.x.due_date||'')>state.today,rank=i=>i.done?4:later(i)?3:(i.time?0:(i.k==='s'?1:2));   // 시간 있는 것 → 종일 일정 → 시간 없는 할 일 → 끝낸 것
  items.sort((a,b)=>rank(a)-rank(b)||(rank(a)===0?a.time.localeCompare(b.time):0)||(rank(a)===3?String(a.x.due_date).localeCompare(String(b.x.due_date)):0)||b.prio-a.prio||String(a.x.due_date||'').localeCompare(String(b.x.due_date||''))||a.x.id-b.x.id);
  const open=d.tasks.filter(x=>!x.completed&&String(x.due_date||'')<=state.today).length;
  return `<article class="card big tasks" data-dash="tasks"><div class="card-head"><h2>오늘</h2><small class="task-count"><strong>${open}</strong><span>개 남음</span>${d.schedule.length?`<span class="task-dot">·</span><span>일정 ${d.schedule.length}건</span>`:''}</small></div><form class="quick today-quick" id="todayQuick"><div class="today-kind" role="group" aria-label="추가 종류"><button type="button" class="on" data-today-kind="task">할 일</button><button type="button" data-today-kind="sched">일정</button></div><input name="title" placeholder="할 일 추가 (예: 내일 회의 !높음)" required autocomplete="off"><button>추가</button></form><div>${items.length?items.map((i,n)=>(later(i)&&!i.done&&!(items[n-1]&&later(items[n-1])&&!items[n-1].done)?'<div class="today-sep">앞으로 7일</div>':'')+(i.k==='t'?taskRow(i.x):schedRow(i.x))).join(''):empty('오늘 할 일과 일정이 없어요.')}</div></article>`;
}
async function renderHome(){const [d,saved,savedStyle,calDots]=await Promise.all([guard(()=>api.dashboard(state.today)),guard(()=>api.dashboardLayout()),guard(()=>api.dashboardStyle()),calDotsFor(state.today.slice(0,7))]);if(!d)return;let layout=cleanDashboardLayout(saved),style=cleanDashboardStyle(savedStyle);
  try{const flag='dashTidy8_'+(state.activeSchoolId||0);if(!localStorage.getItem(flag)){localStorage.setItem(flag,'1');const keepOn=['dayTimetable','calendar','weekEvents','meal','memo','links','dday'],tidy=cleanDashboardLayout(null).map(x=>({...x,height:0,visible:keepOn.includes(x.key)}));if(await guard(()=>api.saveDashboardLayout(tidy))){layout=tidy;toast('홈 맨 위에 큰 캘린더를 넣었어요. 월간 캘린더 화면처럼 일정·행사·업무가 보이고, 날짜를 누르면 그날 상세가 열려요.')}}}catch{}
if(state.dashUnlocked===undefined)state.dashUnlocked=false;
state.dashboardEditorTab ||= 'layout';
  $('#view').innerHTML=`<div class="dashboard-toolbar"><span>자주 보는 정보만 골라 배치하세요.</span><div class="dashboard-toolbar-actions"><button type="button" class="ghost" id="appearanceToggle">${state.appearanceMode==='dark'?'밝은 화면':'어두운 화면'}</button><button type="button" class="ghost" id="dashLock" aria-pressed="${!!state.dashUnlocked}" title="${state.dashUnlocked?'카드를 옮기고 크기를 바꿀 수 있어요. 누르면 고정':'카드 위치·크기가 고정돼 있어요. 누르면 수정'}">${state.dashUnlocked?'🔓 배치 수정 중':'🔒 배치 고정'}</button><button type="button" class="ghost" id="dashboardCustomize" aria-expanded="${!!state.dashboardEditing}">${state.dashboardEditing?'꾸미기 닫기':'대시보드 꾸미기'}</button></div></div>
  <section class="dashboard-editor" id="dashboardEditor" ${state.dashboardEditing?'':'hidden'} aria-label="대시보드 배치 설정"><div class="dashboard-editor-head"><div><strong>위젯 꾸미기</strong><small>카드 왼쪽 위의 점 여섯 개를 끌어 원하는 자리로 옮기고, 가장자리(위·아래·좌·우·모서리)를 끌어 크기를 조절하세요. 바꾼 카드만 움직이고, 다른 카드와는 겹치지 않아요. 눈 아이콘으로 숨길 수 있어요.</small></div><div class="dashboard-editor-head-actions"><button type="button" class="ghost" id="dashboardReset">기본 배치</button><button type="button" class="ghost" id="dashboardEditorClose" aria-label="꾸미기 닫기">×</button></div></div><div class="dashboard-editor-tabs" role="tablist" aria-label="대시보드 꾸미기"><button type="button" data-editor-tab="layout" role="tab" aria-selected="${state.dashboardEditorTab==='layout'}">위젯 구성</button><button type="button" data-editor-tab="style" role="tab" aria-selected="${state.dashboardEditorTab==='style'}">스타일</button></div><div class="dashboard-editor-list" ${state.dashboardEditorTab==='layout'?'':'hidden'}>${layout.map((item,index)=>`<div class="dashboard-editor-row" data-layout-key="${item.key}"><span class="dashboard-editor-name">${esc(item.label)}</span><button type="button" class="widget-toggle ${item.visible?'on':''}" data-layout-visible="${item.key}" role="switch" aria-checked="${item.visible}" aria-label="${esc(item.label)} 표시">${item.visible?'ON':'OFF'}</button></div>`).join('')}</div>${dashboardStyleHtml(style)}</section>
  <div class="dashboard">
  ${todayCardHtml(d)}
  <article class="card home-cal" data-dash="calendar"><div class="card-head"><h2>캘린더</h2></div><div id="homeCalendar"></div></article>
  <article class="card meal" data-dash="meal"><div class="card-head"><h2>급식</h2><div class="meal-nav ui-seg"><button type="button" data-meal-step="-1" aria-label="이전 날 급식">‹</button><button type="button" data-meal-step="0" class="on" id="mealDayBtn" title="오늘로">오늘</button><button type="button" data-meal-step="1" aria-label="다음 날 급식">›</button></div><button class="ghost meal-sync" id="neisSync" title="급식 새로고침" aria-label="급식 새로고침">↻</button></div><div class="meal-body">${state.mealDate&&state.mealDate!==state.today?'':renderMeal(d.neis)}</div></article>
  <article class="card academic" data-dash="academic"><div class="card-head"><h2>학사일정</h2><small>NEIS</small></div>${renderAcademic(d.neis)}</article>
  <article class="card memo" data-dash="memo"><div class="card-head"><h2>빠른 메모</h2><small>바로 수정 · 삭제</small></div><form class="quick" id="memoQuick"><input name="body" placeholder="잊기 전에 적어두기" required><button>저장</button></form><div class="dashboard-memo-list">${d.memos.length?d.memos.slice(0,4).map(x=>`<div class="dashboard-memo dash-memo-${memoColor(x.color)}"><button type="button" class="dashboard-memo-body" data-memo-open="${x.id}">${esc(x.body)}</button><div class="dashboard-memo-actions"><button type="button" data-memo-edit="${x.id}" aria-label="메모 수정" title="수정">✎</button><button type="button" data-memo-delete="${x.id}" aria-label="메모 삭제" title="삭제">×</button></div></div>`).join(''):empty('메모가 없습니다.')}</div></article>
  <article class="card upcoming" data-dash="upcoming"><div class="card-head"><h2>다가오는 업무</h2></div><form class="quick" id="upcomingQuick"><input name="date" type="date" value="${state.today}" required aria-label="날짜"><input name="title" placeholder="업무 추가 (예: 도서관 점검)" required><button>추가</button></form>${d.events.length?d.events.map(x=>`<div class="row upcoming-row"><span class="pill">${esc(x.record_date||'미정')}</span><span class="task-title">${esc(x.title)}</span><strong class="upcoming-dday">${esc(upcomingDday(x.record_date,state.today))}</strong></div>`).join(''):empty('다가오는 업무가 없습니다.')}</article>
  <article class="card alarms" data-dash="alarms"><div class="card-head"><h2>다음 알람</h2></div>${d.alarms.length?d.alarms.map(x=>`<div class="row"><span class="time">${esc(x.alarm_time)}</span><span>${esc(x.title)}</span></div>`).join(''):empty('활성 알람이 없습니다.')}</article>
  <article class="card links" data-dash="links"><div class="card-head"><h2>자주 쓰는 외부 웹앱</h2><small>항상 기본 브라우저로 안전하게 열립니다.</small></div><div class="link-grid">${d.links.map(x=>`<button class="web-link" data-url="${esc(x.url)}" data-browser="${esc(x.browser||'')}"><span>${esc(x.icon)}</span>${esc(x.name)}</button>`).join('')||empty('정보함에서 바로가기를 등록하세요.')}</div></article>
  </div>`;
  $('#view').classList.toggle('dashboard-editing',!!state.dashboardEditing);if(state.dashUnlocked===undefined)state.dashUnlocked=false;$('#view').classList.toggle('dash-unlocked',!!state.dashUnlocked);
  applyDashboardStyle(style,style.active);
  const grid=$('.dashboard');
  const freeMode=layout.some(i=>Number.isInteger(i.rows));if(freeMode){layout=normalizeFree(layout);grid.classList.add('dash-free')}
  const activeModules=layout.filter(item=>item.visible&&dashboardModuleWidgets[item.key]);
  const moduleRows=Object.fromEntries(await Promise.all(activeModules.map(async item=>[item.key,item.key==='settings'?[]:await guard(()=>item.key==='info'?api.listAccounts():api.listRecords(dashboardModuleWidgets[item.key].page,''))||[]])));
  for(const item of dashboardDefaults.filter(entry=>dashboardModuleWidgets[entry.key]))grid.insertAdjacentHTML('beforeend',dashboardModuleCard(item.key,moduleRows[item.key]||[],d));
  const weather=layout.find(item=>item.key==='weather')?.visible?await guard(()=>api.weather()):null;
  if(weather?.config?.enabled){state.weatherConfig=weather.config;if(!state.weatherLastAttempt)state.weatherLastAttempt=Date.now()}else state.weatherConfig=null;
  grid.insertAdjacentHTML('beforeend',weatherWidget(weather));
  grid.insertAdjacentHTML('beforeend',await infoCardsHtml());
  for(const item of layout){const card=grid.querySelector(`[data-dash="${item.key}"]`);card.hidden=!item.visible;if(freeMode){if(item.visible){card.style.gridColumn=`${item.x+1} / span ${item.width}`;card.style.gridRow=`${item.y+1} / span ${item.rows}`;card.classList.add('widget-sized')}}else{card.classList.add(`dash-span-${item.width}`);if(item.height){card.style.height=`${item.height}px`;card.classList.add('widget-sized')}}if(item.visible){card.insertAdjacentHTML('afterbegin',`<div class="widget-controls"><div class="widget-drag" role="button" tabindex="0" data-widget-drag="${item.key}" aria-label="${esc(item.label)} 이동" title="드래그해서 이동"><span class="drag-dots" aria-hidden="true">${'<i></i>'.repeat(6)}</span></div><button type="button" class="widget-hide" data-widget-hide="${item.key}" aria-label="${esc(item.label)} 숨기기" title="위젯 숨기기">👁</button></div><button type="button" class="widget-resize" data-widget-resize="${item.key}" aria-label="${esc(item.label)} 크기 조절" title="끌어서 크기 조절 · 두 번 누르면 높이 자동"></button><span class="widget-edge widget-edge-t" data-widget-edge="t" data-widget-key="${item.key}" title="끌어서 높이 조절 · 두 번 누르면 높이 자동"></span><span class="widget-edge widget-edge-r" data-widget-edge="r" data-widget-key="${item.key}" title="끌어서 너비 조절"></span><span class="widget-edge widget-edge-b" data-widget-edge="b" data-widget-key="${item.key}" title="끌어서 높이 조절 · 두 번 누르면 높이 자동"></span><span class="widget-edge widget-edge-l" data-widget-edge="l" data-widget-key="${item.key}" title="끌어서 너비 조절"></span>`)}grid.append(card)}
  const saveLayout=async(next,pin)=>{if(freeMode)next=normalizeFree(next,pin);if(await guard(()=>api.saveDashboardLayout(next))){const sy=window.scrollY,ed=document.querySelector('#dashboardEditor'),es=ed?ed.scrollTop:0,list=ed?.querySelector('.dashboard-editor-list'),ls=list?list.scrollTop:0;layout=next;await renderHome();window.scrollTo(0,sy);const ed2=document.querySelector('#dashboardEditor');if(ed2){ed2.scrollTop=es;const l2=ed2.querySelector('.dashboard-editor-list');if(l2)l2.scrollTop=ls}}};
  document.querySelectorAll('[data-widget-hide]').forEach(button=>button.onclick=()=>saveLayout(layout.map(x=>x.key===button.dataset.widgetHide?{...x,visible:false}:x)));
  /* ---- 자유 배치: 이동·크기 조절은 그 카드만 바뀌고, 다른 카드와 겹치는 곳으로는 갈 수 없음 ---- */
  const metrics=()=>{const gr=grid.getBoundingClientRect(),gap=parseFloat(getComputedStyle(grid).columnGap)||16;return {gr,gap,pitch:(gr.width+gap)/GRID_COLS}};
  const itemOf=key=>layout.find(i=>i.key===key);
  const othersOf=key=>layout.filter(i=>i.visible&&i.key!==key&&Number.isInteger(i.rows));
  const hits=(c,key)=>othersOf(key).some(o=>dashOverlap(c,o));
  const placeCard=(card,c)=>{card.style.gridColumn=`${c.x+1} / span ${c.width}`;card.style.gridRow=`${c.y+1} / span ${c.rows}`};
  const snapTo=(v,list,tol=1)=>{const c=list.find(n=>Math.abs(n-v)<=tol);return c===undefined?v:c};   // 이웃 카드의 윗선·아랫선에 가까우면 딱 맞춤
  const migrateToFree=()=>{if(!grid.isConnected||freeMode)return;const {gr,gap,pitch}=metrics(),next=layout.map(i=>({...i})),found=new Map();for(const item of next){if(!item.visible)continue;const card=grid.querySelector(`[data-dash="${item.key}"]`);if(card&&!card.hidden){const r=card.getBoundingClientRect();found.set(item.key,{card,left:r.left,top:r.top})}}found.forEach(({card})=>{card.style.alignSelf='start'});let any=false;for(const item of next){const info=found.get(item.key);if(!info)continue;const height=info.card.getBoundingClientRect().height;item.x=Math.max(0,Math.min(GRID_COLS-item.width,Math.round((info.left-gr.left)/pitch)));item.y=Math.max(0,Math.round((info.top-gr.top)/ROW_PX));item.rows=Math.max(MIN_ROWS,Math.min(MAX_ROWS,Math.ceil((height+gap)/ROW_PX)));item.height=0;any=true}if(any)saveLayout(normalizeFree(next))};
  if(!freeMode)setTimeout(migrateToFree,500);
  document.querySelectorAll('[data-widget-drag]').forEach(handle=>{
    handle.onpointerdown=e=>{if(!freeMode||e.button!==0||!e.isPrimary)return;e.preventDefault();handle.setPointerCapture(e.pointerId);
      const key=handle.dataset.widgetDrag,card=handle.closest('.card'),item=itemOf(key),rect=card.getBoundingClientRect(),offX=e.clientX-rect.left,offY=e.clientY-rect.top,sx=e.clientX,sy=e.clientY;
      let preview=null,ghost=null,cur={x:item.x,y:item.y},lastEvent=e,pointerY=e.clientY,ended=false;
      const showGhost=()=>{if(!ghost){ghost=document.createElement('div');ghost.className='dash-ghost';grid.append(ghost)}placeCard(ghost,{...cur,width:item.width,rows:item.rows})};
      const calc=ev=>{const m=metrics();let x=Math.round((ev.clientX-offX-m.gr.left)/m.pitch),y=Math.round((ev.clientY-offY-m.gr.top)/ROW_PX);x=Math.max(0,Math.min(GRID_COLS-item.width,x));y=Math.max(0,y);
        const others=othersOf(key);y=snapTo(y,others.flatMap(o=>[o.y,o.y+o.rows-item.rows,o.y+o.rows]));x=Math.max(0,Math.min(GRID_COLS-item.width,x));
        cur={x,y}
        showGhost()};
      const autoScroll=()=>{if(ended)return;const edge=90,h=window.innerHeight;let dy=0;if(pointerY<edge)dy=-Math.ceil((edge-pointerY)/4);else if(pointerY>h-edge)dy=Math.ceil((pointerY-(h-edge))/4);if(dy){window.scrollBy(0,dy);calc(lastEvent)}requestAnimationFrame(autoScroll)};
      const move=ev=>{pointerY=ev.clientY;lastEvent=ev;if(!preview&&Math.hypot(ev.clientX-sx,ev.clientY-sy)<5)return;
        if(!preview){preview=card.cloneNode(true);preview.removeAttribute('data-dash');preview.style.gridColumn='';preview.style.gridRow='';preview.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));preview.querySelectorAll('[data-widget-drag],[data-widget-resize]').forEach(n=>{n.removeAttribute('data-widget-drag');n.removeAttribute('data-widget-resize')});preview.setAttribute('aria-hidden','true');preview.classList.add('widget-drag-preview');preview.style.width=`${rect.width}px`;preview.style.height=`${rect.height}px`;grid.append(preview);card.classList.add('widget-dragging');requestAnimationFrame(autoScroll)}
        preview.style.left=`${ev.clientX-offX}px`;preview.style.top=`${ev.clientY-offY}px`;calc(ev)};
      const finish=commit=>{ended=true;window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',cancel);preview?.remove();ghost?.remove();card.classList.remove('widget-dragging');if(commit&&preview&&(cur.x!==item.x||cur.y!==item.y))saveLayout(layout.map(i=>i.key===key?{...i,x:cur.x,y:cur.y}:i),key)};
      const up=()=>finish(true),cancel=()=>finish(false);window.addEventListener('pointermove',move);window.addEventListener('pointerup',up,{once:true});window.addEventListener('pointercancel',cancel,{once:true});
    };
    if(state.dashUnlocked||state.dashboardEditing){const c=handle.closest('.card');if(c){c.classList.add('drag-card');c.onpointerdown=e=>{if(e.target.closest('button,a,input,select,textarea,label,[contenteditable],.widget-resize,.widget-edge'))return;handle.onpointerdown(e)}}}
    handle.onkeydown=e=>{const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!d||!freeMode)return;e.preventDefault();const item=itemOf(handle.dataset.widgetDrag),c={x:item.x+d[0],y:item.y+d[1],width:item.width,rows:item.rows};if(c.x<0||c.y<0||c.x+c.width>GRID_COLS)return;saveLayout(layout.map(i=>i.key===item.key?{...i,x:c.x,y:c.y}:i),item.key)};
  });
  const beginResize=(e,handle,key,mode)=>{
    e.preventDefault();e.stopPropagation();if(!freeMode)return;handle.setPointerCapture(e.pointerId);
    const card=handle.closest('.card'),item=itemOf(key),m=metrics(),sx=e.clientX,sy=e.clientY,hR=mode==='r'||mode==='se',hL=mode==='l',vB=mode==='b'||mode==='se',vT=mode==='t';
    let last={x:item.x,y:item.y,width:item.width,rows:item.rows};
    const build=(dx,dy)=>{let {x,y,width,rows}=item;if(hR)width+=dx;if(hL){x+=dx;width-=dx}if(vB)rows+=dy;if(vT){y+=dy;rows-=dy}return {x,y,width,rows}};
    const ok=c=>c.width>=3&&c.x>=0&&c.x+c.width<=GRID_COLS&&c.rows>=dashMin(key)&&c.rows<=MAX_ROWS&&c.y>=0&&!hits(c,key);
    const move=ev=>{
      let dx=(hR||hL)?Math.round((ev.clientX-sx)/m.pitch):0,dy=(vB||vT)?Math.round((ev.clientY-sy)/ROW_PX):0;
      const others=othersOf(key);
      if(vB)dy=snapTo(item.y+item.rows+dy,others.flatMap(o=>[o.y+o.rows,o.y]))-(item.y+item.rows);
      if(vT)dy=snapTo(item.y+dy,others.flatMap(o=>[o.y,o.y+o.rows]))-item.y;
      const step=n=>n>0?-1:1;
      while(dx!==0&&!ok(build(dx,0)))dx+=step(dx);
      while(dy!==0&&!ok(build(dx,dy)))dy+=step(dy);
      if(ok(build(dx,dy))){last=build(dx,dy);placeCard(card,last)}
      card.classList.add('widget-resizing');
    };
    const finish=commit=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',cancel);card.classList.remove('widget-resizing');
      if(commit&&(last.x!==item.x||last.y!==item.y||last.width!==item.width||last.rows!==item.rows))saveLayout(layout.map(i=>i.key===key?{...i,...last,height:0}:i));else renderHome()};
    const up=()=>finish(true),cancel=()=>finish(false);window.addEventListener('pointermove',move);window.addEventListener('pointerup',up,{once:true});window.addEventListener('pointercancel',cancel,{once:true});
  };
  /* 두 번 누르면 그 카드 내용에 맞는 높이로 (아래 카드와 겹치지 않는 만큼) */
  const fitHeight=key=>{if(!freeMode)return;const card=grid.querySelector(`[data-dash="${key}"]`),item=itemOf(key),gap=metrics().gap;let rows=Math.max(MIN_ROWS,Math.min(MAX_ROWS,Math.ceil((card.scrollHeight+gap)/ROW_PX)));while(rows>item.rows&&hits({...item,rows},key))rows--;if(rows!==item.rows)saveLayout(layout.map(i=>i.key===key?{...i,rows}:i))};
  document.querySelectorAll('[data-widget-resize]').forEach(h=>{const key=h.dataset.widgetResize;h.onpointerdown=e=>beginResize(e,h,key,'se');h.ondblclick=()=>fitHeight(key)});
  document.querySelectorAll('[data-widget-edge]').forEach(h=>{const key=h.dataset.widgetKey,mode=h.dataset.widgetEdge;h.onpointerdown=e=>{if(e.button!==0)return;beginResize(e,h,key,mode)};h.ondblclick=()=>fitHeight(key)});
  $('#dashLock').onclick=()=>{state.dashUnlocked=!state.dashUnlocked;renderHome()};
  $('#dashboardCustomize').onclick=()=>{state.dashboardEditing=!state.dashboardEditing;renderHome()};
  $('#dashboardEditorClose').onclick=()=>{state.dashboardEditing=false;renderHome()};
  homeTabs();groupEditor();homeWeather();wireDday();wireDayTt();{const box=$('#homeCalendar');if(box)window.RecordPages.homeCalendar({container:box,api,state,esc,guard,toast,empty,route})}
  $('#appearanceToggle').onclick=async()=>{const mode=state.appearanceMode==='dark'?'light':'dark';if(await guard(()=>api.saveAppearance(mode))){state.appearanceMode=mode;applyAppearance(mode);renderHome()}};
  $('#dashboardReset').onclick=()=>saveLayout(cleanDashboardLayout(null));
  document.querySelectorAll('[data-layout-visible]').forEach(button=>button.onclick=()=>saveLayout(layout.map(x=>x.key===button.dataset.layoutVisible?{...x,visible:!x.visible}:x)));
  document.querySelectorAll('[data-layout-width]').forEach(input=>input.onchange=()=>saveLayout(layout.map(x=>x.key===input.dataset.layoutWidth?{...x,width:Number(input.value)}:x)));
  document.querySelectorAll('[data-layout-move]').forEach(button=>button.onclick=()=>{const next=layout.map(x=>({...x})),from=next.findIndex(x=>x.key===button.dataset.layoutMove),to=from+Number(button.dataset.direction);[next[from],next[to]]=[next[to],next[from]];saveLayout(next)});
  document.querySelectorAll('[data-widget-page]').forEach(button=>button.onclick=()=>route(button.dataset.widgetPage,button.dataset.widgetSection||''));
  document.querySelectorAll('[data-weather-settings]').forEach(button=>button.onclick=()=>openWeatherSettings(weather));
  document.querySelectorAll('[data-weather-refresh]').forEach(button=>button.onclick=async()=>{state.weatherLastAttempt=Date.now();await guard(()=>api.weatherRefresh());renderHome()});
  document.querySelectorAll('[data-editor-tab]').forEach(button=>button.onclick=()=>{state.dashboardEditorTab=button.dataset.editorTab;renderHome()});
  const saveStyle=async next=>{if(await guard(()=>api.saveDashboardStyle(next))){style=next;applyDashboardStyle(style,style.active)}};
  document.querySelectorAll('[data-style-preset]').forEach(button=>button.onclick=async()=>{const preset=button.dataset.stylePreset;await saveStyle({...style,...dashboardStylePresets[preset],preset,active:true});renderHome()});
  document.querySelectorAll('[data-style-field]').forEach(input=>{
    const value=()=>input.type==='range'?Number(input.value):input.value;
    const next=()=>({...style,[input.dataset.styleField]:value(),preset:input.type==='color'?'custom':style.preset,active:true});
    input.oninput=()=>{const candidate=next();applyDashboardStyle(candidate,true);const output=document.querySelector(`[data-style-output="${input.dataset.styleField}"]`);if(output)output.textContent=`${value()}${input.dataset.styleField==='opacity'||input.dataset.styleField==='fontScale'?'%':'px'}`};
    input.onchange=()=>saveStyle(next());
  });
  $('#styleShadow').onclick=async()=>{await saveStyle({...style,shadow:!style.shadow,active:true});renderHome()};
  $('#dashboardStyleReset').onclick=async()=>{await saveStyle(defaultDashboardStyle());renderHome()};
  $('#dashboardBackgroundClear').onclick=async()=>{await saveStyle({...style,backgroundImage:'',active:true});renderHome()};
  $('#dashboardBackgroundImage').onchange=async e=>{const file=e.target.files?.[0];if(!file)return;if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>1000000){toast('PNG·JPG·WebP 이미지를 1MB 이하로 선택하세요.',true);return}const image=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(file)});await saveStyle({...style,backgroundImage:image,active:true});renderHome()};
  $('#upcomingQuick').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);const ok=await guard(()=>api.saveRecord({module:'journal',section:'일일 업무',title:String(f.get('title')).trim(),recordDate:String(f.get('date')),amount:null,content:'',details:{priority:'보통',status:'예정',category:'기타'}}));if(ok){toast('다가오는 업무에 추가했어요.');renderHome()}};
  {const form=$('#todayQuick'),input=form.elements.title;let kind='task';
    const setKind=k=>{kind=k;form.querySelectorAll('[data-today-kind]').forEach(b=>b.classList.toggle('on',b.dataset.todayKind===k));input.placeholder=k==='task'?'할 일 추가 (예: 내일 회의 !높음)':'일정 추가 (예: 3시 학부모 상담)';input.focus()};
    form.querySelectorAll('[data-today-kind]').forEach(b=>b.onclick=()=>setKind(b.dataset.todayKind));
    form.onsubmit=async e=>{e.preventDefault();const p=window.RecordPages.parseTaskLine(String(input.value||''),state.today),date=p.date||state.today;if(!p.title)return;
      if(kind==='task'){const ok=await guard(()=>api.saveRecord({module:'journal',section:'일일 업무',title:p.title,recordDate:date,amount:null,content:'',details:{time:p.time||'',priority:p.priority||'없음',category:p.category||'기타',status:'예정'}}));if(ok&&date!==state.today)toast(`${date.slice(5).replace('-','/')} 업무로 추가했어요. 그날 홈에 나타납니다.`)}
      else{const ok=await guard(()=>api.saveSchedule({title:p.title,eventDate:date,startTime:p.time||'',endTime:'',kind:'업무',notes:''}));if(ok&&date!==state.today)toast(`${date.slice(5).replace('-','/')} 일정으로 추가했어요. 그날 홈에 나타납니다.`)}
      renderHome()}}
  $('#memoQuick').onsubmit=async e=>{e.preventDefault();await guard(()=>api.saveMemo(new FormData(e.target).get('body')));renderHome()};
  document.querySelectorAll('[data-task-edit]').forEach(button=>button.onclick=()=>{const row=d.tasks.find(x=>x.id===Number(button.dataset.taskEdit));if(!row)return;const target=button.closest('.dashboard-edit-row');target.innerHTML=`<form class="dashboard-inline-edit"><input name="title" required maxlength="120" aria-label="할 일 수정" value="${esc(row.title)}"><input name="dueDate" type="date" value="${esc(row.due_date)}" aria-label="할 일 날짜"><button class="primary">저장</button><button type="button" class="ghost" data-cancel>취소</button></form>`;target.querySelector('[data-cancel]').onclick=()=>renderHome();target.querySelector('form').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);if(await guard(()=>api.saveTask({id:row.id,title:f.get('title'),dueDate:f.get('dueDate'),priority:row.priority,notes:row.notes})))renderHome()}});
  document.querySelectorAll('[data-task-delete]').forEach(button=>button.onclick=async()=>{if(!(await askConfirm('이 할 일을 삭제할까요?')))return;if(await guard(()=>api.deleteTask(Number(button.dataset.taskDelete))))renderHome()});
  document.querySelectorAll('[data-schedule-edit]').forEach(button=>button.onclick=()=>{const row=d.schedule.find(x=>x.id===Number(button.dataset.scheduleEdit));if(!row)return;const target=button.closest('.dashboard-edit-row');target.innerHTML=`<form class="dashboard-inline-edit"><input name="startTime" type="time" value="${esc(row.start_time||'')}" aria-label="일정 시간"><input name="title" required maxlength="120" value="${esc(row.title)}" aria-label="일정 제목"><button class="primary">저장</button><button type="button" class="ghost" data-cancel>취소</button></form>`;target.querySelector('[data-cancel]').onclick=()=>renderHome();target.querySelector('form').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);if(await guard(()=>api.saveSchedule({id:row.id,title:f.get('title'),eventDate:row.event_date,startTime:f.get('startTime'),endTime:row.end_time,kind:row.kind,notes:row.notes})))renderHome()}});
  document.querySelectorAll('[data-schedule-delete]').forEach(button=>button.onclick=async()=>{if(!(await askConfirm('이 일정을 삭제할까요?')))return;if(await guard(()=>api.deleteSchedule(Number(button.dataset.scheduleDelete))))renderHome()});
  document.querySelectorAll('[data-memo-open]').forEach(button=>button.onclick=()=>{const row=d.memos.find(x=>x.id===Number(button.dataset.memoOpen));if(row)openMemoNote(row)});
  document.querySelectorAll('[data-memo-edit]').forEach(button=>button.onclick=()=>{const row=d.memos.find(x=>x.id===Number(button.dataset.memoEdit));if(row)openMemoNote(row,true)});
  document.querySelectorAll('[data-memo-delete]').forEach(button=>button.onclick=async()=>{if(!(await askConfirm('이 메모를 삭제할까요?')))return;if(await guard(()=>api.deleteMemo(Number(button.dataset.memoDelete)))){toast('메모를 삭제했습니다.');renderHome()}});
  document.querySelectorAll('[data-task]').forEach(x=>x.onchange=async()=>{await guard(()=>api.toggleTask(+x.dataset.task));renderHome()});
  document.querySelectorAll('[data-url]').forEach(x=>x.onclick=()=>guard(()=>api.openExternal(x.dataset.url,x.dataset.browser)));
  $('#neisSync').onclick=async()=>{const md=state.mealDate||state.today;await guard(()=>Promise.all([api.neisSync(state.today),md!==state.today&&api.neisSync(md)]));toast('급식과 학사일정을 갱신했습니다.');renderHome()};
  // 급식 날짜 넘기기: ‹ › 는 주말을 건너뛰고, 가운데 버튼은 오늘로 돌아와요. 카드 안만 다시 그려요.
  const showMeal=async date=>{state.mealDate=date;const btn=$('#mealDayBtn'),body=document.querySelector('.card.meal .meal-body');if(!btn||!body)return;btn.textContent=mealDayLabel(date);btn.classList.toggle('on',date===state.today);if(date===state.today){body.innerHTML=renderMeal(d.neis);return}body.innerHTML=empty('불러오는 중…');const rows=await guard(()=>api.neisMeal(date));if(state.mealDate===date&&body.isConnected)body.innerHTML=renderMeal([{cache_key:':meal:',payload:rows||[]}],'이날은 급식 정보가 없어요.')};
  document.querySelectorAll('[data-meal-step]').forEach(b=>b.onclick=()=>{const k=Number(b.dataset.mealStep);if(!k)return showMeal(state.today);const t=new Date((state.mealDate||state.today)+'T12:00:00');do t.setDate(t.getDate()+k);while(t.getDay()===0||t.getDay()===6);showMeal(localDateStr(t))});
  if(state.mealDate&&state.mealDate!==state.today)showMeal(state.mealDate);
}
// 급식 날짜 버튼 이름: 오늘·내일·어제, 아니면 12/5(금)
const localDateStr=t=>`${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`;
function mealDayLabel(date){const d=new Date(date+'T12:00:00'),n=Math.round((d-new Date(state.today+'T12:00:00'))/864e5);return n===0?'오늘':n===1?'내일':n===-1?'어제':`${d.getMonth()+1}/${d.getDate()}(${'일월화수목금토'[d.getDay()]})`}
function renderMeal(neis,none){
  const c=neis.find(x=>x.cache_key.includes(':meal:'));const rows=c?.payload||[];
  if(!rows.length)return empty(none||'학교를 설정한 뒤 새로고침하세요.');
  // One dish per line, in the order NEIS lists them (rice, soup, side dishes...). Allergy numbers stay small beside the name.
  const dish=text=>{const m=String(text).trim().match(/^(.*?)\s*\(([0-9.,\s]+)\)\s*$/);return m?{name:m[1].trim(),allergy:m[2].replace(/\s+/g,'')}:{name:String(text).trim(),allergy:''}};
  // 알레르기 번호(식약처 표시 기준)를 이름으로 풀어 마우스를 올리면 보여줘요.
  const ALLERGY=['','난류','우유','메밀','땅콩','대두','밀','고등어','게','새우','돼지고기','복숭아','토마토','아황산류','호두','닭고기','쇠고기','오징어','조개류','잣'];
  const allergyNames=s=>s.split('.').filter(Boolean).map(n=>ALLERGY[Number(n)]||n).join(', ');
  return rows.map(x=>{const dishes=String(x.DDISH_NM||'').split(/<br\s*\/?>/i).map(dish).filter(d=>d.name);return `<div class="meal-block">${rows.length>1&&x.MMEAL_SC_NM?`<h3 class="meal-type">${esc(x.MMEAL_SC_NM)}</h3>`:''}<ul class="meal-list">${dishes.map(d=>`<li><span class="meal-name">${esc(d.name)}</span>${d.allergy?`<small class="meal-allergy" title="알레르기: ${esc(allergyNames(d.allergy))}">${esc(d.allergy)}</small>`:''}</li>`).join('')}</ul>${x.CAL_INFO?`<p class="meal-cal">${esc(x.CAL_INFO)}</p>`:''}</div>`}).join('');
}
function renderAcademic(neis){const c=neis.find(x=>x.cache_key.includes(':schedule:'));const rows=c?.payload||[];return rows.length?rows.map(x=>`<div class="row"><span>${esc(x.EVENT_NM)}</span></div>`).join(''):empty('조회된 학사일정이 없습니다.')}

async function renderRecords(module,section){return window.RecordPages.render({module,section,api,state,esc,guard,toast,empty,route})}

async function renderAlarms(){
  const [rows,devices,selected,lastError,voices,voiceCfg,ttsStatus]=await Promise.all([
    guard(()=>api.listAlarms()),
    api.audioDevices().catch(e=>{toast(e.message,true);return null}),
    api.audioSelection(),
    api.audioLastError(),
    api.audioVoices().catch(()=>[]),
    api.audioVoiceGet().catch(()=>({voice:'',rate:0})),
    api.ttsStatus().catch(()=>({hasKey:false}))
  ]);
  const VOICE_LANG={'ko-KR':'한국어','en-US':'영어(미국)','en-GB':'영어(영국)','ja-JP':'일본어','zh-CN':'중국어','zh-TW':'중국어(번체)'};
  const voiceOpts=(voices||[]).map(v=>`<option value="${esc(v.name)}" ${v.name===voiceCfg.voice?'selected':''}>${v.google?esc(v.label):esc(v.name.replace(/^Microsoft\s+/,'').replace(/\s+Desktop$/,''))+' · '+esc(VOICE_LANG[v.culture]||v.culture)}</option>`).join('');
  const options=devices?.map(d=>`<option value="${esc(d.id)}" ${d.id===selected?'selected':''}>${esc(d.name)}</option>`).join('')||'';
  const missing=selected&&devices&&!devices.some(d=>d.id===selected);
  const tab=state.alarmTab==='settings'?'settings':'alarms';
  $('#view').innerHTML=`<div class="alarm-tabs" role="tablist" aria-label="알람 화면"><button type="button" role="tab" data-alarm-tab="alarms" aria-selected="${tab==='alarms'}">알람</button><button type="button" role="tab" data-alarm-tab="settings" aria-selected="${tab==='settings'}">설정</button></div><div class="page-grid alarm-settings-panel" data-alarm-panel="settings" ${tab==='settings'?'':'hidden'}><article class="card form-card">
    <div class="notice">알람 소리는 선택한 출력 장치와 목소리로 재생돼요. Windows에 설치된 음성이 기본이고, 장치 연결이 끊기면 오류를 표시합니다.</div>
    <div class="field"><label for="alarmOutput">알람 출력 장치</label><select id="alarmOutput"><option value="" ${!selected?'selected':''}>Windows 기본 출력 장치</option>${options}${missing?`<option value="${esc(selected)}" selected>이전에 선택한 장치 (연결 안 됨)</option>`:''}</select></div>
    <div class="field"><label for="alarmVoice">알람 목소리</label><select id="alarmVoice"><option value="" ${!voiceCfg.voice?'selected':''}>자동 (한국어 음성)</option>${voiceOpts}</select></div><div class="field"><label for="alarmRate">말하는 속도 <output id="alarmRateVal">${voiceCfg.rate>0?'+':''}${voiceCfg.rate}</output></label><input id="alarmRate" type="range" min="-5" max="5" step="1" value="${voiceCfg.rate}"></div><p class="set-note">이 PC에 설치된 음성이 모두 나와요. 한국어 문구는 한국어 음성이 가장 자연스럽습니다. 음성을 더 쓰려면 Windows 설정 → 시간 및 언어 → 음성에서 추가하세요.</p><details class="google-guide" ${ttsStatus.hasKey?'':'open'}><summary>Google 음성 사용하기 (선택)</summary><p class="set-note">목록의 <b>Google 번역 음성</b>은 키 없이 쓰는 비공식 방식이에요. 여성 목소리 한 가지이고 구글 사정으로 막힐 수 있어요(막히면 기본 음성으로 읽어요). 아래 Google 음성(API 키)은 공식 방식이라 남성 음성도 있어요.</p><p>${ttsStatus.hasKey?'API 키가 저장돼 있어요. 위 목소리 목록에 Google 한국어 음성이 나와요.':'API 키를 넣으면 위 목소리 목록에 Google 한국어 음성이 추가돼요.'}</p><div class="quick"><input id="ttsKey" type="password" placeholder="API 키 붙여넣기" autocomplete="off"><button type="button" id="ttsSave">저장</button>${ttsStatus.hasKey?'<button type="button" class="ghost" id="ttsClear">키 삭제</button>':''}</div><ol><li><b>console.cloud.google.com</b>에 로그인해 프로젝트를 만들거나 고릅니다.</li><li><b>API 및 서비스 → 라이브러리</b>에서 <b>Cloud Text-to-Speech API</b>를 사용 설정합니다. 결제 계정 연결이 필요하지만 월 무료 사용량 안에서는 요금이 나오지 않아요.</li><li><b>사용자 인증 정보 → 사용자 인증 정보 만들기 → API 키</b>를 만들고 복사합니다. (키 제한에서 Cloud Text-to-Speech API만 허용하면 더 안전해요.)</li><li>위 칸에 붙여 넣고 <b>저장</b>을 누르세요.</li></ol><p>키는 이 앱에서만 쓰고, 다른 사람에게 알려 주거나 앱 파일에 넣어 배포하지 마세요. 키를 만들 때 <b>API 제한</b>을 Cloud Text-to-Speech API로 두고, <b>결제 → 예산 및 알림</b>에서 작은 예산 알림을 걸어 두면 안전해요.</p><p>알람에서 읽을 문구만 Google에 전송하고, 한 번 만든 음성은 이 PC에 저장해 다시 써요. 인터넷이 안 되면 기본 Windows 음성으로 읽어요. 키는 Windows 보안 저장소로 암호화합니다.</p></details>
    <div class="form-row"><button type="button" class="ghost" id="audioRefresh">장치 목록 새로고침</button><button type="button" class="ghost" id="audioTest">선택한 장치에서 시험 재생</button></div>
    <p class="warning" id="alarmAudioError">${esc(lastError||'')}</p>
  </article></div><div class="page-grid" data-alarm-panel="alarms" ${tab==='alarms'?'':'hidden'}><article class="card form-card">
    <div class="notice">반복 요일을 고르지 않으면 다음 해당 시간에 한 번 울립니다. 출력 장치와 목소리는 <b>설정</b> 탭에서 바꿀 수 있어요.</div>${lastError?`<p class="warning">${esc(lastError)}</p>`:''}
    <form id="alarmForm"><div class="field"><label>알람 이름 *</label><input name="title" required></div><div class="form-row"><div class="field"><label>시간 *</label><input name="alarmTime" type="time" required></div><div class="field"><label>스누즈(분)</label><input name="snoozeMinutes" type="number" min="1" max="60" value="5"></div></div><div class="field"><label>한국어 음성 문구</label><input name="voiceText" placeholder="비우면 알람 이름을 읽습니다."></div><div class="field"><label>울리는 횟수</label><select name="playCount">${Array.from({length:30},(_,i)=>i+1).map(n=>`<option value="${n}">${n}번 읽기</option>`).join('')}</select></div><div class="field"><label>반복 요일</label><div class="tabs">${['일','월','화','수','목','금','토'].map((x,i)=>`<label><input type="checkbox" name="day" value="${i}"> ${x}</label>`).join('')}</div></div><button class="primary">알람 저장</button></form></article>
    <article class="card records"><div class="card-head"><h2>알람 목록</h2><small>Windows 트레이에서 대기</small></div>${rows?.length?rows.map(x=>`<div class="row"><span class="time">${esc(x.alarm_time)}</span><span class="task-title"><strong>${esc(x.title)}</strong><br><small>${esc(x.voice_text)}${Number(x.play_count)>1?` · ${Number(x.play_count)}번 읽기`:''}</small></span><span class="pill">${x.repeat_days?'반복':x.enabled?'1회 '+esc(x.fire_date||''):x.last_fired==='MISSED'?'놓침':'완료'}</span></div>`).join(''):empty('알람이 없습니다.')}</article></div>`;
  document.querySelectorAll('[data-alarm-tab]').forEach(b=>b.onclick=()=>{state.alarmTab=b.dataset.alarmTab;document.querySelectorAll('[data-alarm-tab]').forEach(x=>x.setAttribute('aria-selected',String(x===b)));document.querySelectorAll('[data-alarm-panel]').forEach(p=>p.hidden=p.dataset.alarmPanel!==state.alarmTab)});
  $('#alarmOutput').onchange=async e=>{try{await api.selectAudio(e.target.value);toast('알람 출력 장치를 저장했습니다.')}catch(error){toast(error.message,true);renderAlarms()}};
  $('#audioRefresh').onclick=()=>renderAlarms();
  const saveVoice=async()=>{try{await api.audioVoiceSet({voice:$('#alarmVoice').value,rate:Number($('#alarmRate').value)});toast('알람 목소리를 저장했어요.')}catch(error){toast(error.message,true)}};
  $('#ttsSave').onclick=async()=>{const button=$('#ttsSave');button.disabled=true;button.textContent='확인 중';try{await api.ttsSetKey($('#ttsKey').value);toast('Google 음성을 쓸 수 있어요. 목소리 목록에서 골라 보세요.');renderAlarms()}catch(error){toast(error.message,true);button.disabled=false;button.textContent='저장'}};
  if($('#ttsClear'))$('#ttsClear').onclick=async()=>{if(!(await askConfirm('저장한 Google API 키를 삭제할까요?')))return;await api.ttsClearKey();toast('API 키를 삭제했어요.');renderAlarms()};
  $('#alarmVoice').onchange=saveVoice;$('#alarmRate').oninput=()=>{const v=Number($('#alarmRate').value);$('#alarmRateVal').textContent=(v>0?'+':'')+v};$('#alarmRate').onchange=saveVoice;
  $('#audioTest').onclick=async()=>{const button=$('#audioTest');button.disabled=true;try{await api.testAudio();toast('시험 재생을 마쳤습니다.')}catch(e){$('#alarmAudioError').textContent=e.message;toast(e.message,true)}finally{button.disabled=false}};
  $('#alarmForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),days=f.getAll('day').join(',');try{await api.saveAlarm({...Object.fromEntries(f),repeatDays:days});toast('알람을 저장했습니다.');renderAlarms()}catch(error){toast(error.message,true)}};
}

async function renderAccounts(){const rows=await guard(()=>api.listAccounts());if(!rows)return;const hue=s=>{let h=0;for(const c of String(s||''))h=(h*31+c.charCodeAt(0))%360;return h};
  $('#view').innerHTML=`<div class="acct-page"><div class="acct-head"><div><h2>사이트 계정</h2><p>🔒 아이디·비밀번호는 Windows 보안 저장소로 암호화돼요. 누를 때만 복사하거나 보여 줘요.</p></div><div class="acct-actions"><button type="button" class="ghost" id="acctReveal" ${rows.length?'':'hidden'}>🔒 전체 보기</button><button type="button" class="primary" id="acctAdd">+ 계정 추가</button></div></div>${rows.length?`<div class="acct-grid">${rows.map(x=>`<article class="acct-card"><div class="acct-top"><span class="acct-avatar" style="--h:${hue(x.site_name)}">${esc([...String(x.site_name||'?')][0])}</span><div class="acct-name"><strong>${esc(x.site_name)}</strong>${x.url?`<button type="button" class="acct-url" data-acct-open="${esc(x.url)}" title="사이트 열기">${esc(String(x.url).replace(/^https?:\/\//,'').replace(/\/$/,''))} ↗</button>`:'<small>주소 없음</small>'}</div></div><div class="cred-group"><button type="button" class="ghost secret-btn cred" data-id="${x.id}" data-field="encrypted_id" title="눌러서 아이디 복사"><span class="lbl">ID</span><span class="val">••••••</span></button><button type="button" class="ghost secret-btn cred" data-id="${x.id}" data-field="encrypted_password" title="눌러서 비밀번호 복사"><span class="lbl">PW</span><span class="val">••••••</span></button></div></article>`).join('')}</div>`:`<div class="acct-empty"><b aria-hidden="true">🔐</b><p>저장한 계정이 없어요.</p><button type="button" class="primary" id="acctAdd2">+ 첫 계정 추가</button></div>`}</div>`;
  document.querySelectorAll('[data-acct-open]').forEach(b=>b.onclick=()=>guard(()=>api.openExternal(b.dataset.acctOpen)));
  const openAdd=()=>{
    $('#modalBody').innerHTML='<div class="acct-add"><h2>계정 추가</h2><div class="field"><label for="acName">사이트명 *</label><input id="acName" maxlength="80" autocomplete="off"></div><div class="field"><label for="acUrl">주소 (URL)</label><input id="acUrl" placeholder="예: naver.com" autocomplete="off"></div><div class="field"><label for="acId">아이디</label><input id="acId" autocomplete="off"></div><div class="field"><label for="acPw">비밀번호</label><div class="acct-pw"><input id="acPw" type="password" autocomplete="new-password"><button type="button" class="ghost" id="acShow">보기</button></div></div><div class="field"><label for="acMemo">메모</label><input id="acMemo" maxlength="200" autocomplete="off"></div><p class="set-note">🔒 암호화해서 이 PC에만 저장해요.</p><div class="acct-add-actions"><button type="button" class="ghost" id="acCancel">취소</button><button type="button" class="primary" id="acSave">암호화 저장</button></div></div>';
    const save=async()=>{const siteName=$('#acName').value.trim();if(!siteName){toast('사이트명을 적어 주세요.',true);$('#acName').focus();return}let url=$('#acUrl').value.trim();if(url&&!/^https?:\/\//i.test(url))url='https://'+url;
      const ok=await guard(()=>api.saveAccount({siteName,url,userId:$('#acId').value,password:$('#acPw').value,memo:$('#acMemo').value}));if(ok===undefined)return;$('#modal').close();toast('암호화하여 저장했어요.');renderAccounts()};
    $('#acSave').onclick=save;$('#acCancel').onclick=()=>$('#modal').close();
    $('#acShow').onclick=()=>{const p=$('#acPw'),on=p.type==='password';p.type=on?'text':'password';$('#acShow').textContent=on?'숨기기':'보기'};
    document.querySelectorAll('.acct-add input').forEach(i=>i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();save()}});
    $('#modal').showModal();$('#acName').focus();
  };
  $('#acctAdd').onclick=openAdd;if($('#acctAdd2'))$('#acctAdd2').onclick=openAdd;
  document.querySelectorAll('.secret-btn').forEach(b=>b.onclick=async()=>{const label=b.dataset.field==='encrypted_id'?'아이디':'비밀번호',value=await guard(()=>api.revealAccount(+b.dataset.id,b.dataset.field));if(value==null)return;try{await navigator.clipboard.writeText(value);toast(`${label}를 복사했어요. 30초 뒤 클립보드를 비워요.`);setTimeout(async()=>{try{if((await navigator.clipboard.readText())===value)await navigator.clipboard.writeText('')}catch{}},30000)}catch{showSecret(value,label)}});
  let lockTimer=null;const reveal=$('#acctReveal');
  const lockAll=()=>{clearTimeout(lockTimer);document.querySelectorAll('.secret-btn .val').forEach(v=>v.textContent='••••••');if(reveal){reveal.textContent='🔒 전체 보기';delete reveal.dataset.on}};
  if(reveal)reveal.onclick=async()=>{if(reveal.dataset.on){lockAll();return}if(!(await askConfirm('주변에 다른 사람이 없나요? 20초 동안 아이디와 비밀번호가 화면에 보여요.')))return;for(const b of document.querySelectorAll('.secret-btn')){const v=await guard(()=>api.revealAccount(+b.dataset.id,b.dataset.field));if(v!=null)b.querySelector('.val').textContent=v}reveal.textContent='🔓 잠그기 (20초)';reveal.dataset.on='1';lockTimer=setTimeout(lockAll,20000)}}
function showSecret(value,label){$('#modalBody').innerHTML=`<div class="dialog-content"><h2>${label}</h2><p class="warning">주변에 다른 사람이 없는지 확인하세요.</p><div class="secret"></div><p><button type="button" class="primary" id="copySecret">1회 복사</button></p></div>`;$('#modalBody .secret').textContent=value;$('#copySecret').onclick=async()=>{await navigator.clipboard.writeText(value);toast('클립보드에 복사했습니다.');$('#modal').close()};$('#modal').showModal()}

async function renderLinks(){
  const rows=await guard(()=>api.listLinks());if(!rows)return;
  const host=u=>{try{return new URL(u).hostname.replace(/^www\./,'')}catch{return u}};
  const ICONS=['🔗','🌐','📚','🏫','📝','📊','🎓','📰','🛒','💬','🎬','📅'];
  $('#view').innerHTML=`<div class="acct-page"><div class="acct-head"><div><h2>외부 웹앱</h2><p>자주 가는 사이트를 등록해 두고 한 번에 열어요. 주소는 <b>naver.com</b>처럼 https:// 없이 적어도 돼요.</p></div><div class="acct-actions"><button type="button" class="primary" id="linkAdd">+ 웹앱 추가</button></div></div><form class="link-quick" id="linkQuick" autocomplete="off"><input name="url" placeholder="주소만 붙여 넣고 Enter  (예: naver.com)" aria-label="주소"><button type="submit" class="primary">빠른 추가</button></form>${rows.length?`<div class="acct-grid">${rows.map(x=>`<article class="acct-card link-card"><div class="acct-top"><span class="link-icon">${esc(x.icon||'🔗')}</span><div class="acct-name"><strong>${esc(x.name)}</strong><small>${esc(host(x.url))}</small></div></div><div class="link-actions"><button type="button" class="primary" data-link-open="${x.id}">열기${x.browser?' · '+(x.browser==='chrome'?'Chrome':'Edge'):''} ↗</button><label class="link-home" title="홈 화면 바로가기에 표시"><input type="checkbox" data-link-home="${x.id}" ${x.show_home?'checked':''}> 홈에 표시</label><span class="link-more"><button type="button" class="ghost" data-link-edit="${x.id}">수정</button><button type="button" class="ghost" data-link-del="${x.id}">삭제</button></span></div></article>`).join('')}</div>`:`<div class="acct-empty"><b aria-hidden="true">🌐</b><p>등록한 웹앱이 없어요.</p><button type="button" class="primary" id="linkAdd2">+ 첫 웹앱 추가</button></div>`}</div>`;
  const find=id=>rows.find(r=>r.id===Number(id));
  document.querySelectorAll('[data-link-open]').forEach(b=>b.onclick=()=>{const r=find(b.dataset.linkOpen);if(r)guard(()=>api.openExternal(r.url,r.browser))});
  document.querySelectorAll('[data-link-home]').forEach(c=>c.onchange=async()=>{const r=find(c.dataset.linkHome);if(!r)return;const ok=await guard(()=>api.updateLink({id:r.id,url:r.url,name:r.name,icon:r.icon,showHome:c.checked,browser:r.browser}));if(ok===undefined){c.checked=!c.checked;return}toast(c.checked?'홈 바로가기에 표시해요.':'홈에서 숨겼어요.')});
  document.querySelectorAll('[data-link-del]').forEach(b=>b.onclick=async()=>{const r=find(b.dataset.linkDel);if(!r)return;if(!(await askConfirm(`"${r.name}"을(를) 지울까요?`,'삭제')))return;if(await guard(()=>api.deleteLink(r.id))!==undefined){toast('지웠어요.');renderLinks()}});
  $('#linkQuick').onsubmit=async e=>{e.preventDefault();const input=e.target.elements.url,value=input.value.trim();if(!value)return;const ok=await guard(()=>api.saveLink({url:value}));if(ok!==undefined){toast('웹앱을 추가했어요.');renderLinks()}};
  const openDialog=row=>{
    let icon=row?.icon||'🔗';
    $('#modalBody').innerHTML=`<div class="acct-add"><h2>${row?'웹앱 수정':'웹앱 추가'}</h2><div class="field"><label for="lkUrl">주소 *</label><input id="lkUrl" placeholder="예: naver.com" autocomplete="off" value="${esc(row?.url||'')}"></div><div class="field"><label for="lkName">이름 <small>(비우면 사이트 주소로 자동 입력)</small></label><input id="lkName" maxlength="80" autocomplete="off" value="${esc(row&&row.name!==host(row.url)?row.name:'')}"></div><div class="field"><label>아이콘</label><div class="icon-pick">${ICONS.map(i=>`<button type="button" data-icon="${i}" class="${i===icon?'on':''}">${i}</button>`).join('')}<input id="lkIcon" maxlength="4" placeholder="직접" value="${ICONS.includes(icon)?'':esc(icon)}" aria-label="아이콘 직접 입력"></div></div><div class="field"><label for="lkBrowser">열 브라우저</label><select id="lkBrowser"><option value="">기본 브라우저</option><option value="chrome"${row?.browser==='chrome'?' selected':''}>Chrome</option><option value="edge"${row?.browser==='edge'?' selected':''}>Edge</option></select></div><label class="link-home"><input type="checkbox" id="lkHome" ${!row||row.show_home?'checked':''}> 홈 화면 바로가기에 표시</label><div class="acct-add-actions"><button type="button" class="ghost" id="lkCancel">취소</button><button type="button" class="primary" id="lkSave">${row?'저장':'추가'}</button></div></div>`;
    document.querySelectorAll('.icon-pick [data-icon]').forEach(b=>b.onclick=()=>{icon=b.dataset.icon;$('#lkIcon').value='';document.querySelectorAll('.icon-pick [data-icon]').forEach(x=>x.classList.toggle('on',x===b))});
    $('#lkIcon').oninput=()=>{if($('#lkIcon').value.trim()){icon=$('#lkIcon').value.trim();document.querySelectorAll('.icon-pick [data-icon]').forEach(x=>x.classList.remove('on'))}};
    const save=async()=>{const body={id:row?.id,url:$('#lkUrl').value,name:$('#lkName').value,icon,showHome:$('#lkHome').checked,browser:$('#lkBrowser').value};const ok=await guard(()=>row?api.updateLink(body):api.saveLink(body));if(ok===undefined)return;$('#modal').close();toast(row?'저장했어요.':'웹앱을 추가했어요.');renderLinks()};
    $('#lkSave').onclick=save;$('#lkCancel').onclick=()=>$('#modal').close();
    document.querySelectorAll('.acct-add input[type=text],#lkUrl,#lkName').forEach(i=>i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();save()}});
    $('#modal').showModal();$('#lkUrl').focus();
  };
  document.querySelectorAll('[data-link-edit]').forEach(b=>b.onclick=()=>openDialog(find(b.dataset.linkEdit)));
  $('#linkAdd').onclick=()=>openDialog(null);if($('#linkAdd2'))$('#linkAdd2').onclick=()=>openDialog(null);
}

function wireSettingsTabs(){
  const TABS=[['look','화면'],['mode','창·위젯'],['pet','캐릭터'],['school','학교'],['link','알람·연동'],['data','보안·백업']];
  const MAP=[['테마','look'],['로고','look'],['창 표시','mode'],['캐릭터','pet'],['구글 캘린더','link'],['시작과 알람','link'],['백업과 복원','data'],['프로그램 업데이트','data'],['위젯','mode'],['창 닫기와 시작','mode'],['PIN 잠금','data'],['NEIS 학사일정','link'],['대출증 분실 신고','link']];
  const view=$('#view'),grid=view.querySelector('.page-grid'),appCard=view.querySelector('.set-card');
  if(!grid||!appCard)return;
  const schoolCard=Array.from(grid.children).find(x=>x!==appCard);
  const secs=Array.from(appCard.children).filter(x=>x.classList.contains('set-sec'));
  for(const sec of secs){const title=(sec.querySelector('h3')?.textContent||'').trim();sec.dataset.setTab=(MAP.find(([k])=>title.startsWith(k))||[0,'data'])[1]}
  grid.classList.add('set-one');
  grid.insertAdjacentHTML('beforebegin','<div class="set-tabs" role="tablist" aria-label="설정 구분">'+TABS.map(([k,l])=>'<button type="button" role="tab" data-set-tab-btn="'+k+'">'+l+'</button>').join('')+'</div>');
  // 캐릭터 탭은 섹션이 많아서 안에 작은 탭을 하나 더 둬요(한 번에 한 섹션만)
  const petSecs=secs.filter(x=>x.dataset.setTab==='pet');
  petSecs.forEach((x,i)=>x.dataset.sub=i);
  if(petSecs.length>1)petSecs[0].insertAdjacentHTML('beforebegin','<div class="set-subtabs" role="tablist" aria-label="캐릭터 설정 구분" data-sub-bar>'+petSecs.map((x,i)=>'<button type="button" role="tab" data-sub-btn="'+i+'">'+(x.querySelector('h3')?.textContent||'').replace(/^캐릭터\s*/,'').replace(' 알림','')+'</button>').join('')+'</div>');
  const subBar=appCard.querySelector('[data-sub-bar]');
  let sub=Number(state.settingsSub)||0;
  const show=tab=>{
    if(!TABS.some(([k])=>k===tab))tab='look';
    state.settingsTab=tab;try{localStorage.setItem('settingsTab',tab)}catch{}
    if(schoolCard)schoolCard.hidden=tab!=='school';
    appCard.hidden=tab==='school';
    if(subBar)subBar.hidden=tab!=='pet';
    for(const sec of secs)sec.hidden=sec.dataset.setTab!==tab||(tab==='pet'&&petSecs.length>1&&Number(sec.dataset.sub)!==sub);
    view.querySelectorAll('[data-set-tab-btn]').forEach(b=>{const on=b.dataset.setTabBtn===tab;b.classList.toggle('on',on);b.setAttribute('aria-selected',on)});
    view.querySelectorAll('[data-sub-btn]').forEach(b=>{const on=Number(b.dataset.subBtn)===sub;b.classList.toggle('on',on);b.setAttribute('aria-selected',on)});
  };
  view.querySelectorAll('[data-sub-btn]').forEach(b=>b.onclick=()=>{sub=state.settingsSub=Number(b.dataset.subBtn);show('pet')});
  view.querySelectorAll('[data-set-tab-btn]').forEach(b=>b.onclick=()=>show(b.dataset.setTabBtn));
  let first=state.settingsTab;if(!first){try{first=localStorage.getItem('settingsTab')}catch{}}
  show(first||'look');
}
async function renderSettings(){updateTitlebar();const school=state.schools.find(x=>x.id===state.activeSchoolId);const update=await guard(()=>api.updateState());const gst=await guard(()=>api.gcalState()),lst=await guard(()=>api.lostState());$('#view').innerHTML=`<div class="page-grid"><article class="card"><div class="card-head"><h2>학교 및 NEIS</h2><small>${esc(school?.name||'')}</small></div><p class="neis-state">${school?.office_code?'<span class="neis-ok">✓ NEIS 연결됨</span> 급식·학사일정을 자동으로 받고 있어요. 다른 학교로 바꿀 때만 아래에서 찾으세요.':'아직 NEIS에 연결하지 않았어요. 학교를 찾아 고르면 급식·학사일정이 연결돼요.'}</p><div class="field"><label>${school?.office_code?'다른 학교로 바꾸기':'학교 검색'}</label><div class="quick"><input id="schoolQuery" placeholder="학교명 입력"><button type="button" id="schoolSearch">검색</button></div></div><div id="schoolResults"></div></article><article class="card set-card"><div class="card-head"><h2>앱 설정</h2><small>이 PC</small></div><section class="set-sec"><h3>테마</h3><div class="skin-grid">${SKINS.map(([k,name,emoji,a,bg])=>`<button type="button" class="skin-card ${skinCfg.skin===k?'on':''}" data-skin-key="${k}"><span class="skin-prev" style="--a:${a};--b:${bg}"><i></i><i></i><i></i></span><b>${emoji} ${name}</b></button>`).join('')}</div><div class="set-row" id="skinFxRow"><span><b>떨어지는 효과</b><small id="skinFxHint"></small></span><span class="fx-seg" role="group" aria-label="떨어지는 효과"><button type="button" data-fx="off">끔</button><button type="button" data-fx="soft">은은하게</button><button type="button" data-fx="normal">많이</button></span></div></section><section class="set-sec"><h3>로고</h3><div class="logo-edit"><span class="brand-mark logo-preview" aria-hidden="true">L<span>.</span></span><div class="logo-controls"><label class="logo-text">글자 <input id="logoText" maxlength="4" placeholder="예: 문, 📚" autocomplete="off"></label><div class="logo-colors" role="group" aria-label="로고 색">${LOGO_COLORS.map(c=>`<button type="button" class="logo-sw" data-logo-color="${c}" style="background:${c}" aria-label="색 ${c}"></button>`).join('')}</div><div class="set-actions"><button type="button" class="ghost" id="logoImageBtn">이미지로 바꾸기</button><input type="file" id="logoImage" accept="image/*" hidden><button type="button" class="ghost" id="logoReset">기본으로</button></div></div></div><p class="set-note">이미지는 정사각형으로 잘라 작게 줄여 저장해요. 작업표시줄과 창 아이콘은 바뀌지 않아요.</p></section><section class="set-sec"><h3>구글 캘린더</h3>${gcalPanelHtml(gst)}</section><section class="set-sec"><h3>대출증 분실 신고 알림</h3><div class="lost-box">${lostPanelHtml(lst)}</div></section><section class="set-sec"><h3>창 표시</h3><label class="set-row"><span><b>항상 위에 두기</b><small>다른 창을 열어도 교무수첩이 맨 위에 떠 있어요. 작게 줄여 두고 쓰기 좋아요.</small></span><input id="winTop" type="checkbox" class="set-switch"></label><div class="set-row"><span><b>투명도</b><small>낮출수록 뒤의 화면이 비쳐 보여요.</small></span><span class="op-wrap"><input id="winOpacity" type="range" min="30" max="100" step="5" value="100" aria-label="창 투명도"><output id="winOpacityVal">100%</output></span></div></section><section class="set-sec"><h3>시작과 알람</h3><label class="set-row"><span><b>Windows 로그인 시 자동 실행</b><small>PC를 켜면 교무수첩이 함께 시작돼요.</small></span><input id="autoLaunch" type="checkbox" class="set-switch"></label><div class="set-row"><span><b>알람 출력 장치</b><small>알람 소리가 나올 스피커를 고르고 시험해 볼 수 있어요.</small></span><button type="button" class="ghost" id="openAlarmAudio">설정</button></div></section><section class="set-sec"><h3>백업과 복원</h3><p class="set-note">기록은 이 PC 안에만 저장돼요. 일반 데이터는 SQLite에, 사이트 계정 비밀번호는 Windows 보안 저장소로 암호화해 보관합니다.</p><div class="field"><label for="backupPassword">백업 암호 (10자 이상)</label><input id="backupPassword" type="password" autocomplete="new-password"></div><div class="set-actions"><button type="button" class="primary" id="backupBtn">암호화 백업 만들기</button><button type="button" class="ghost" id="restoreBtn">백업에서 복원</button></div><details class="set-more"><summary>백업·복원은 이렇게 동작해요</summary><p>데이터와 첨부파일이 모두 암호화 백업에 들어갑니다. 복원하면 지금 데이터는 사본으로 먼저 보관된 뒤 백업 내용으로 바뀌고 앱이 다시 시작합니다. 다른 PC에서 만든 백업이면 저장한 사이트 계정 비밀번호는 다시 입력해야 합니다.</p></details></section><section class="set-sec"><h3>프로그램 업데이트 <small class="set-ver">${update?.version?`현재 버전 ${esc(update.version)}`:''}</small></h3><div class="set-row"><span><b>자동으로 새 버전 확인</b><small>항상 켜져 있어요. 새 버전이 있으면 알아서 받아 두고, 앱을 완전히 종료할 때 설치해요.</small></span><span class="set-pill" data-state="current">항상 켜짐</span></div><div class="set-status"><span id="updateStatus" class="set-pill"></span><div class="set-actions"><button type="button" class="ghost" id="updatesCheck">지금 확인</button><button type="button" class="primary" id="updatesDownload" hidden>다운로드</button><button type="button" class="primary" id="updatesInstall" hidden>재시작하여 설치</button></div></div>${update?.builtIn?'<p class="set-note">업데이트 확인 시 앱 버전과 접속 정보가 업데이트 서버(GitHub)에 전달됩니다. 업무 데이터는 전송하지 않습니다.</p>':`<details class="set-more"><summary>업데이트 주소 (고급)</summary><div class="field"><label for="updatesFeed">HTTPS 배포 주소</label><div class="quick"><input id="updatesFeed" type="url" placeholder="https://updates.example.com/" value=""><button type="button" id="updatesSave">저장</button></div></div><p>업데이트 확인 시 앱 버전과 접속 정보가 배포 서버에 전달됩니다. 업무 데이터는 전송하지 않습니다.</p></details>`}</section></article></div>`;
  $('#view .card-head').insertAdjacentHTML('afterend',`<div class="settings-school-controls"><div class="field"><label>학교 전환</label><div class="tabs">${state.schools.map(x=>`<span class="school-chip"><button type="button" class="ghost ${x.id===state.activeSchoolId?'active':''}" data-activate-school="${x.id}">${esc(x.name)}</button>${state.schools.length>1&&x.id!==state.activeSchoolId?`<button type="button" class="school-del" data-delete-school="${x.id}" aria-label="${esc(x.name)} 삭제" title="이 학교 지우기">×</button>`:''}</span>`).join('')}</div></div><div class="quick"><button type="button" class="ghost" id="editInitialSetup">처음 설정 수정</button><button type="button" class="ghost" id="editPeriodTimes">교시 시간</button></div></div>`);
  document.querySelectorAll('[data-activate-school]').forEach(button=>button.onclick=async()=>{const result=await guard(()=>api.activateSchool(Number(button.dataset.activateSchool)));if(!result)return;state={...state,...result};renderSettings()});
  document.querySelectorAll('[data-delete-school]').forEach(button=>button.onclick=async()=>{const school=state.schools.find(x=>x.id===Number(button.dataset.deleteSchool));if(!school)return;if(!(await askConfirm(`"${school.name}"의 일정·메모·알람·행사 등 모든 기록이 함께 지워져요. 되돌릴 수 없어요. 지울까요?`,'삭제')))return;const rows=await guard(()=>api.deleteSchool(school.id));if(!rows)return;state.schools=rows;toast(`"${school.name}"을(를) 지웠어요.`);renderSettings()});
  $('#editInitialSetup').onclick=()=>{wizard=null;wizardStep=0;renderSetup()};
  $('#editPeriodTimes').onclick=renderPeriodEditor;$('#openAlarmAudio').onclick=()=>route('alarm','');
  $('#schoolSearch').onclick=async()=>{const rows=await guard(()=>api.neisSearch($('#schoolQuery').value));$('#schoolResults').innerHTML=rows?.length?rows.map((x,i)=>`<button class="row ghost school-result" data-i="${i}"><span class="task-title"><strong>${esc(x.SCHUL_NM)}</strong><br><small>${esc(x.ORG_RDNMA)}</small></span></button>`).join(''):empty('검색 결과가 없습니다.');document.querySelectorAll('.school-result').forEach(b=>b.onclick=async()=>{const x=rows[+b.dataset.i];state.schools=await guard(()=>api.saveSchool({name:x.SCHUL_NM,officeCode:x.ATPT_OFCDC_SC_CODE,schoolCode:x.SD_SCHUL_CODE}));state.activeSchoolId=state.schools.find(x=>x.is_active)?.id;toast('학교를 선택했습니다.');renderSettings()})};
  $('#autoLaunch').checked=await api.autoLaunchState();$('#autoLaunch').onchange=async e=>{try{e.target.checked=await api.autoLaunch(e.target.checked)}catch(error){toast(error.message,true);e.target.checked=await api.autoLaunchState()}};$('#backupBtn').onclick=async()=>{const file=await guard(()=>api.backup($('#backupPassword').value));if(file)toast(`백업 저장: ${file}`)};
  {const FX_HINT={off:'효과 없이 깔끔하게 보여요.',soft:'아주 적게, 작고 천천히 내려와요.',normal:'눈·꽃잎·낙엽이 넉넉하게 내려와요.'};
    const syncFx=()=>{const k=SKIN_FX[skinCfg.skin];$('#skinFxRow').hidden=!k;$('#skinFxHint').textContent=k?`${k.label}: ${FX_HINT[skinCfg.fx]}`:'';document.querySelectorAll('.fx-seg button').forEach(b=>b.classList.toggle('on',b.dataset.fx===skinCfg.fx))};
    syncFx();
    document.querySelectorAll('.skin-card').forEach(b=>b.onclick=async()=>{applySkin({...skinCfg,skin:b.dataset.skinKey});document.querySelectorAll('.skin-card').forEach(x=>x.classList.toggle('on',x===b));syncFx();await saveSkin()});
    document.querySelectorAll('.fx-seg button').forEach(b=>b.onclick=async()=>{applySkin({...skinCfg,fx:b.dataset.fx});syncFx();await saveSkin()})}
  $('#logoText').value=state.logo?.mode==='text'?(state.logo.text||''):'';
  $('#logoText').onchange=async e=>{const v=[...e.target.value.trim()].slice(0,3).join('');if(v)await saveLogo({mode:'text',text:v})};
  document.querySelectorAll('[data-logo-color]').forEach(b=>b.onclick=()=>saveLogo({mode:'text',color:b.dataset.logoColor,text:state.logo?.text||'L'}));
  $('#logoImageBtn').onclick=()=>$('#logoImage').click();
  $('#logoImage').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;try{const image=await logoFromFile(file);if(await saveLogo({mode:'image',image}))toast('로고를 바꿨어요.')}catch(error){toast(error.message||'이미지를 읽지 못했어요.',true)}};
  $('#logoReset').onclick=async()=>{if(state.logoRec)await guard(()=>api.deleteRecord(state.logoRec,'appearance','로고'));await loadLogo();toast('기본 로고로 되돌렸어요.')};
  applyLogo();
  wireGcal($('#view'),{mode:'settings',refresh:renderSettings});wireLost($('#view'),renderSettings);
  await window.Extras?.settings($('#view .set-card'));
  wireSettingsTabs();
  {const w=await api.windowGet();$('#winTop').checked=!!w.top;$('#winOpacity').value=Math.round((w.opacity||1)*100);$('#winOpacityVal').textContent=$('#winOpacity').value+'%';
    $('#winTop').onchange=async e=>{const r=await guard(()=>api.windowSet({top:e.target.checked}));if(r)toast(r.top?'항상 위에 표시합니다.':'항상 위에 표시를 껐어요.')};
    $('#winOpacity').oninput=async e=>{$('#winOpacityVal').textContent=e.target.value+'%';await guard(()=>api.windowSet({opacity:Number(e.target.value)/100}))}}
  $('#restoreBtn').onclick=async()=>{const name=await guard(()=>api.backupPick());if(!name)return;const password=await askText(`"${name}"의 백업 암호를 입력하세요.`,{password:true,okText:'다음'});if(!password)return;if(!(await askConfirm('지금 데이터가 이 백업의 내용으로 바뀝니다.\n현재 데이터는 사본으로 먼저 보관돼요.\n복원 후 앱이 다시 시작합니다. 계속할까요?','복원')))return;const result=await guard(()=>api.backupRestore(password));if(result)toast('복원했습니다. 앱을 다시 시작합니다…')};
  const updateText={idle:'업데이트 대기 중',disabled:'자동 확인 꺼짐',unconfigured:'업데이트 서버가 아직 연결되지 않았어요',unsupported:'이 압축형 앱은 자동 설치를 지원하지 않습니다. 설치형 버전이 필요합니다.',development:'설치된 Windows 앱에서 확인할 수 있습니다.',checking:'새 버전 확인 중',available:'새 버전 사용 가능',current:'최신 버전입니다.',downloading:'다운로드 중',ready:'설치 준비 완료',installing:'설치 중',error:'업데이트 오류'};
  const showUpdate=x=>{if(!$('#updateStatus'))return;$('#updateStatus').dataset.state=x.state;$('#updateStatus').textContent=(updateText[x.state]||x.state)+(x.latest?` · ${x.latest}`:'')+(x.percent!=null?` · ${x.percent}%`:'')+(x.message?` · ${x.message}`:'');$('#updatesDownload').hidden=x.state!=='available';$('#updatesInstall').hidden=x.state!=='ready'};
  if($('#updatesFeed'))$('#updatesFeed').value=update?.url||'';
  showUpdate(update?.configured?update:{...update,state:'unconfigured'});
  if($('#updatesSave'))$('#updatesSave').onclick=async()=>{const x=await guard(()=>api.updateConfigure({url:$('#updatesFeed').value.trim()}));if(x){toast('업데이트 주소를 저장했습니다.');showUpdate(x.configured?x:{...x,state:'unconfigured'})}};
  $('#updatesCheck').onclick=async()=>showUpdate(await guard(()=>api.updateCheck())||update);
  $('#updatesDownload').onclick=()=>guard(()=>api.updateDownload());
  $('#updatesInstall').onclick=()=>guard(()=>api.updateInstall());
}

$('#sidebarToggle').onclick=()=>document.body.classList.toggle('collapsed');drawNav();tick();setInterval(tick,1000);(()=>{const pin=$('#winPin'),pop=$('#winPop'),sw=$('#winTopSw'),rng=$('#winOp'),val=$('#winOpVal');if(!pin)return;const paint=w=>{const on=!!w?.top;sw.checked=on;pin.classList.toggle('on',on);rng.disabled=!on;pop.classList.toggle('off',!on);rng.value=Math.round((w?.opacity||1)*100);val.textContent=rng.value+'%'};guard(()=>api.windowGet()).then(paint);pin.onclick=e=>{e.stopPropagation();pop.hidden=!pop.hidden};document.addEventListener('click',e=>{if(!pop.hidden&&!pop.contains(e.target)&&e.target!==pin)pop.hidden=true});document.addEventListener('keydown',e=>{if(e.key==='Escape')pop.hidden=true});sw.onchange=async()=>{if(await guard(()=>api.windowSet({top:sw.checked})))paint(await guard(()=>api.windowGet()))};rng.oninput=async()=>{val.textContent=rng.value+'%';await guard(()=>api.windowSet({opacity:Number(rng.value)/100}))}})();
setInterval(async()=>{if(state.currentPage!=='home'||!state.weatherConfig?.enabled||!document.querySelector('.weather-widget:not([hidden])'))return;if(Date.now()-state.weatherLastAttempt<state.weatherConfig.interval*60000)return;state.weatherLastAttempt=Date.now();const result=await guard(()=>api.weatherRefresh());if(result)renderHome()},60000);
api.onAlarm(x=>{showSecret(`${x.title}\n스누즈 ${x.snoozeMinutes}분`, '알람');$('#copySecret').textContent='스누즈';$('#copySecret').onclick=async()=>{await api.snooze(x.id,x.snoozeMinutes);$('#modal').close();toast('스누즈를 설정했습니다.')}});
/* 업데이트 알림: 내려받기가 끝나면 팝업으로 알리고, GitHub 릴리스 설명에 적은 내용을 보여 준다 */
const updatePopupSeen=new Set();
function showUpdatePopup({latest,notes}){
  if(!latest||updatePopupSeen.has(latest))return;updatePopupSeen.add(latest);
  const d=document.createElement('dialog');d.className='confirm-dialog update-dialog';
  d.innerHTML='<div class="confirm-box"><h3 class="upd-title"></h3><p class="upd-sub">업데이트 내용</p><pre class="upd-notes"></pre><p class="upd-hint">지금 설치하면 앱이 잠깐 꺼졌다 다시 켜져요. 기록은 그대로 남아 있어요.</p><div class="confirm-actions"><button type="button" class="ghost" data-no>나중에</button><button type="button" class="primary" data-yes>지금 재시작하여 설치</button></div></div>';
  d.querySelector('.upd-title').textContent='새 버전 '+latest+'이 준비됐어요';
  d.querySelector('.upd-notes').textContent=(notes&&String(notes).trim())||'따로 적힌 업데이트 내용이 없어요.';
  document.body.append(d);
  const close=()=>{d.close();d.remove()};
  d.querySelector('[data-no]').onclick=()=>{close();toast('앱을 완전히 종료할 때 자동으로 설치돼요.')};
  d.querySelector('[data-yes]').onclick=async()=>{close();await guard(()=>api.updateInstall())};
  d.addEventListener('cancel',e=>{e.preventDefault();close()});
  d.showModal();d.querySelector('[data-yes]').focus();
}
api.onUpdate(x=>{if(x.state==='ready'&&x.latest)showUpdatePopup({latest:x.latest,notes:x.notes});const el=$('#updateStatus');if(el)el.textContent=`업데이트: ${x.state}${x.latest?` · ${x.latest}`:''}${x.percent!=null?` · ${x.percent}%`:''}${x.message?` · ${x.message}`:''}`;if($('#updatesDownload'))$('#updatesDownload').hidden=x.state!=='available';if($('#updatesInstall'))$('#updatesInstall').hidden=x.state!=='ready'});
guard(async()=>{const b=await api.bootstrap();state={...state,...b};document.body.classList.toggle('windows-chrome',state.platform==='win32');applyTheme(state.setupProfile.theme);applyAppearance(state.appearanceMode);document.title=state.setupProfile.bookName;$('.brand small').textContent=state.setupProfile.bookName;drawNav();route('home','');loadLogo();loadSkin()});
