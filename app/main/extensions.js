// 내선번호부: 엑셀(.xlsx)이나 CSV 파일을 읽어서 이름·부서·내선번호 목록으로 만들고, 캐릭터 창에서 찾아 줘요.
// 인터넷 없이 돌아가요. 추가 패키지 없이 xlsx(압축 파일 안의 XML)를 직접 읽어요. Electron 없이 테스트할 수 있게 순수 함수만 둬요.
const zlib = require('zlib');

/* ---------- xlsx 읽기 ---------- */
// 아주 작은 ZIP 읽기: 중앙 디렉터리를 보고 파일 이름 → 내용(Buffer)
function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('엑셀 파일을 읽지 못했어요. .xlsx로 저장한 파일인지 확인해 주세요.');
  const count = buf.readUInt16LE(eocd + 10), cdOffset = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  let p = cdOffset;
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nlen = buf.readUInt16LE(p + 28), elen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), local = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString('utf8');
    p += 46 + nlen + elen + clen;
    if (!/^xl\/(sharedStrings\.xml|workbook\.xml|worksheets\/[^/]+\.xml|_rels\/workbook\.xml\.rels)$/.test(name)) continue;   // 필요한 것만
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.slice(start, start + csize);
    files.set(name, method === 0 ? raw : method === 8 ? zlib.inflateRawSync(raw) : Buffer.alloc(0));
  }
  return files;
}
const unxml = s => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
const textOf = xml => [...String(xml).matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => unxml(m[1])).join('');
const colIndex = ref => { let n = 0; for (const ch of String(ref).replace(/\d+/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };

// 시트 하나 → 2차원 배열(문자열)
function sheetRows(xml, shared) {
  const rows = [];
  for (const rm of String(xml).matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>|<row\b[^>]*\/>/g)) {
    const row = [];
    for (const cm of (rm[1] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1], inner = cm[2] || '';
      const ref = (attrs.match(/\br="([A-Z]+\d+)"/) || [])[1], type = (attrs.match(/\bt="(\w+)"/) || [])[1] || '';
      let v = '';
      if (type === 'inlineStr') v = textOf(inner);
      else { const raw = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1]; if (raw !== undefined) v = type === 's' ? (shared[+raw] ?? '') : unxml(raw); }
      const i = ref ? colIndex(ref) : row.length;
      row[i] = String(v).trim();
    }
    rows.push(Array.from(row, x => x ?? ''));
  }
  return rows;
}
function readXlsx(buf) {
  const files = unzip(buf);
  const shared = files.has('xl/sharedStrings.xml') ? [...files.get('xl/sharedStrings.xml').toString('utf8').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => textOf(m[1])) : [];
  // 통합 문서에 적힌 시트 순서대로 읽어요
  const wb = files.get('xl/workbook.xml')?.toString('utf8') || '', rels = files.get('xl/_rels/workbook.xml.rels')?.toString('utf8') || '';
  const target = id => { const m = rels.match(new RegExp(`<Relationship[^>]*Id="${id}"[^>]*Target="([^"]+)"`)) || rels.match(new RegExp(`<Relationship[^>]*Target="([^"]+)"[^>]*Id="${id}"`)); return m ? 'xl/' + m[1].replace(/^\/?xl\//, '').replace(/^\//, '') : null; };
  let order = [...wb.matchAll(/<sheet\b[^>]*r:id="([^"]+)"/g)].map(m => target(m[1])).filter(n => n && files.has(n));
  if (!order.length) order = [...files.keys()].filter(n => n.startsWith('xl/worksheets/')).sort();
  return order.map(n => sheetRows(files.get(n).toString('utf8'), shared));
}

/* ---------- CSV 읽기 ---------- */
function decodeText(buf) {
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.slice(3).toString('utf8');
  const utf = buf.toString('utf8');
  if (!utf.includes('�')) return utf;
  try { return new TextDecoder('euc-kr').decode(buf); } catch { return utf; }   // 한글 엑셀에서 저장한 CSV(CP949)
}
function readCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  const sep = (text.split(/\r?\n/)[0].match(/\t/g) || []).length > (text.split(/\r?\n/)[0].match(/,/g) || []).length ? '\t' : ',';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows;
}

/* ---------- 표 → 번호부 ---------- */
const H_NAME = /^(이름|성명|성 명|담당자|교사|교원|선생님|직원)$/, H_DEPT = /^(부서|소속|업무|담당|담당업무|교실|장소|위치|구분|학년반|학년|반|실|부서명|직위|직책|과목)$/, H_EXT = /^(내선|내선번호|번호|전화|전화번호|연락처|tel|ext|교내전화)$/i;
const norm = s => String(s || '').replace(/\s+/g, '').toLowerCase();
const looksExt = v => /^[0-9][0-9\-)( ]{1,14}$/.test(String(v).trim()) && /\d{2,}/.test(String(v));
const looksDept = v => /(실|부|과|팀|센터|관|처|소|청|반|학년|교무|행정|본부|당직|급식|방송|돌봄|주무관|기사)$/.test(String(v).trim()) || /\d/.test(String(v));
const looksName = v => /^[가-힣]{2,4}$/.test(String(v).trim()) && !looksDept(v);

function tableToEntries(rows) {
  const out = [];
  // 1) 머리글 줄 찾기(위쪽 15줄 안): 번호 칸 + 이름이나 부서 칸
  let header = -1, cols = null;
  for (let r = 0; r < Math.min(15, rows.length) && header < 0; r++) {
    const kinds = rows[r].map(c => { const n = norm(c).replace(/[()]/g, ''); return H_EXT.test(n) ? 'ext' : H_NAME.test(n) ? 'name' : H_DEPT.test(n) ? 'dept' : ''; });
    if (kinds.includes('ext') && (kinds.includes('name') || kinds.includes('dept'))) { header = r; cols = kinds; }
  }
  if (header >= 0) {
    // 번호표가 옆으로 여러 묶음(부서|이름|번호|부서|이름|번호…)이어도 묶음마다 읽어요
    const groups = []; let cur = {};
    cols.forEach((k, i) => { if (!k) return; if (k === 'ext') { groups.push({ ...cur, ext: i }); cur = {}; } else if (cur[k] === undefined) cur[k] = i; });
    for (let r = header + 1; r < rows.length; r++) {
      for (const g of groups) {
        const ext = String(rows[r][g.ext] ?? '').trim(); if (!ext || !/\d/.test(ext)) continue;
        const name = g.name !== undefined ? String(rows[r][g.name] ?? '').trim() : '', dept = g.dept !== undefined ? String(rows[r][g.dept] ?? '').trim() : '';
        if (name || dept) out.push({ name, dept, ext });
      }
    }
    return out;
  }
  // 2) 머리글이 없으면: 번호처럼 생긴 칸 앞의 글자 칸 1~2개를 이름/부서로 봐요
  for (const row of rows) {
    row.forEach((v, i) => {
      if (!looksExt(v)) return;
      const before = []; for (let j = i - 1; j >= 0 && before.length < 2; j--) { const t = String(row[j] || '').trim(); if (!t) continue; if (looksExt(t)) break; before.unshift(t); }
      if (!before.length) return;
      const nameAt = before.findIndex(looksName);
      const name = nameAt >= 0 ? before[nameAt] : '', dept = before.filter((_, k) => k !== nameAt).join(' ');
      out.push({ name, dept, ext: String(v).trim() });
    });
  }
  return out;
}
function parseDirectory(buf, fileName) {
  const ext = String(fileName || '').toLowerCase().split('.').pop();
  if (ext === 'xls') throw new Error('예전 엑셀(.xls) 파일은 못 읽어요. 엑셀에서 "다른 이름으로 저장"으로 .xlsx나 CSV로 저장해 주세요.');
  const tables = ext === 'csv' || ext === 'txt' ? [readCsv(decodeText(buf))] : readXlsx(buf);
  const seen = new Set(), entries = [];
  for (const t of tables) for (const e of tableToEntries(t)) { const k = `${e.name}|${e.dept}|${e.ext}`; if (!seen.has(k)) { seen.add(k); entries.push(e); } }
  if (!entries.length) throw new Error('번호를 찾지 못했어요. 첫 줄에 "이름", "부서", "내선번호" 같은 제목이 있는지 확인해 주세요.');
  return entries.slice(0, 3000);
}

/* ---------- 찾기 ---------- */
// "김민지 선생님 번호 뭐야?", "교무실 내선", "행정실은" → 찾을 낱말만 남겨요
const STOP = /^(번호|전화|전화번호|내선|내선번호|뭐야|뭐지|뭐예요|뭐에요|뭔가요|몇번|몇번이야|몇번이에요|알려줘|알려|줘|좀|주세요|좀요|있어|어디|누구|찾아줘|찾아|부탁해)$/;
const TAIL = /(선생님|쌤|님|선생|번호|전화번호|전화|내선번호|내선|의|은|는|이|가|을|를|께|한테)$/;
function queryTerms(q) {
  return String(q || '').replace(/[?？!~.,]/g, ' ').split(/\s+/).map(t => t.trim()).filter(Boolean)
    .filter(t => !STOP.test(t))
    .map(t => { const alts = new Set([t]); let x = t; for (let i = 0; i < 3; i++) { const y = x.replace(TAIL, ''); if (y === x || y.length < 1) break; x = y; if (x.length >= 2 || /[a-z0-9]/i.test(x)) alts.add(x); } return [...alts].map(norm); })
    .filter(a => a.length);
}
function lookup(entries, q, limit = 12) {
  const terms = queryTerms(q); if (!terms.length) return { terms: [], matches: [], total: 0 };
  const hay = e => norm(`${e.name} ${e.dept}`), hit = (e, alts) => alts.some(a => hay(e).includes(a) || (a.length >= 3 && norm(e.ext).includes(a)));
  let list = entries.filter(e => terms.every(alts => hit(e, alts)));
  if (!list.length) list = entries.filter(e => terms.some(alts => hit(e, alts)));
  // 이름이 딱 맞는 것 → 이름이 들어간 것 → 부서
  const score = e => terms.reduce((s, alts) => s + (alts.some(a => norm(e.name) === a) ? 4 : alts.some(a => norm(e.dept) === a) ? 3 : alts.some(a => norm(e.name).includes(a)) ? 2 : 1), 0);
  list = list.map(e => ({ e, s: score(e) })).sort((a, b) => b.s - a.s).map(x => x.e);
  return { terms: terms.map(a => a[a.length - 1]), matches: list.slice(0, limit), total: list.length };
}

module.exports = { unzip, readXlsx, readCsv, decodeText, tableToEntries, parseDirectory, queryTerms, lookup };
