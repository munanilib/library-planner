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
// 머리글: 이름 칸은 "부장이름", "담임교사"처럼 이름·성명·담임이 들어가도 알아들어요
const H_NAME_EXACT = /^(이름|성명|담당자|교사|교원|선생님|직원|교사명|교원명|직원명|담당교사|담임)$/, H_NAME_PART = /(이름|성명|담임|교사명)/;
const H_GRADE = /^(학년)$/, H_CLASS = /^(반|학급)$/;
const H_DEPT = /^(부서|소속|업무|담당|담당업무|업무분장|주요업무|교실|장소|위치|구분|학년반|학년|반|학급|실|부서명|직위|직책|직급|과목|비고)$/, H_EXT = /^(내선|내선번호|번호|전화|전화번호|연락처|tel|ext|교내전화|교내번호)$/i;
const norm = s => String(s || '').replace(/\s+/g, '').toLowerCase();
const looksExt = v => /^[0-9][0-9\-)( ]{1,14}$/.test(String(v).trim()) && /\d{2,}/.test(String(v));
const looksDept = v => /(실|부|과|팀|센터|관|처|소|청|반|학년|교무|행정|본부|당직|급식|방송|돌봄|주무관|기사)$/.test(String(v).trim()) || /\d/.test(String(v));
const looksName = v => /^[가-힣]{2,4}$/.test(String(v).trim()) && !looksDept(v);
function headerKind(c) {
  const n = norm(c).replace(/[()]/g, '');
  if (!n) return '';
  if (H_EXT.test(n)) return 'ext';
  if (H_GRADE.test(n)) return 'grade';
  if (H_CLASS.test(n)) return 'cls';
  if (H_NAME_EXACT.test(n) || (H_NAME_PART.test(n) && !/번호|연락/.test(n))) return 'name';
  if (H_DEPT.test(n)) return 'dept';
  return '';
}

/* ---------- 학급 이름 맞추기: 1-1, 1/1, 11, 1학년 1반, 1-1반 → 모두 "1-1" ---------- */
const okClass = (g, c) => g >= 1 && g <= 6 && c >= 1 && c <= 15;
// 글에서 학급을 찾아 "학년-반" 목록으로. two: 두 자리 숫자 하나("11")도 학급으로 볼지(번호 칸이 아닌 곳에서만)
function classKeys(text, two = true) {
  const s = String(text || ''), out = new Set();
  for (const m of s.matchAll(/(\d{1,2})\s*학년\s*(\d{1,2})\s*반/g)) if (okClass(+m[1], +m[2])) out.add(`${+m[1]}-${+m[2]}`);
  for (const m of s.matchAll(/(?<![\d/.\-])(\d)\s*[-/_.·]\s*(\d{1,2})(?![\d/.\-])\s*반?/g)) if (okClass(+m[1], +m[2])) out.add(`${+m[1]}-${+m[2]}`);
  if (two) for (const m of s.matchAll(/(?<![\d\-/.])(\d)(\d)(?![\d\-/.])\s*반?/g)) if (okClass(+m[1], +m[2]) && (/^\s*\d\d\s*반?\s*$/.test(s) || /반/.test(m[0]))) out.add(`${+m[1]}-${+m[2]}`);
  return [...out];
}
const entryClasses = e => [...new Set([e.name, e.dept, ...String(e.dept).split(/ · |\s+/)].flatMap(x => classKeys(x)))];   // 칸마다, 낱말마다 따로 봐요("11"만 적힌 칸)
const withClasses = e => { const k = entryClasses(e); if (k.length) e.cls = k; return e; };
const digitCell = (v, unit) => /^\d{1,2}$/.test(String(v).trim()) ? `${+v}${unit}` : String(v).trim();

function tableToEntries(rows) {
  const out = [];
  // 1) 머리글 줄 찾기(위쪽 15줄 안): 번호 칸 + 이름이나 부서 칸
  let header = -1, cols = null;
  for (let r = 0; r < Math.min(15, rows.length) && header < 0; r++) {
    const kinds = rows[r].map(headerKind);
    if (kinds.includes('ext') && kinds.some(k => k && k !== 'ext')) { header = r; cols = kinds; }
  }
  if (header >= 0) {
    // 번호표가 옆으로 여러 묶음(부서|이름|번호|부서|이름|번호…)이어도 묶음마다 읽어요.
    // 한 묶음 안의 부서·업무·직책·학년·반 칸은 모두 모아서 찾을 수 있게 해요.
    const groups = []; let cur = { dept: [] };
    cols.forEach((k, i) => {
      if (!k) return;
      if (k === 'ext') { groups.push({ ...cur, ext: i }); cur = { dept: [] }; }
      else if (k === 'name') { if (cur.name === undefined) cur.name = i; }
      else cur.dept.push({ i, k });
    });
    for (let r = header + 1; r < rows.length; r++) {
      for (const g of groups) {
        const ext = String(rows[r][g.ext] ?? '').trim(); if (!ext || !/\d/.test(ext)) continue;
        const name = g.name !== undefined ? String(rows[r][g.name] ?? '').trim() : '';
        const parts = g.dept.map(({ i, k }) => { const v = String(rows[r][i] ?? '').trim(); return !v ? '' : k === 'grade' ? digitCell(v, '학년') : k === 'cls' ? digitCell(v, '반') : v; }).filter(Boolean);
        const dept = [...new Set(parts)].join(' · ').replace(/(\d학년) · (\d{1,2}반)/, '$1 $2');
        if (name || dept) out.push(withClasses({ name, dept, ext }));
      }
    }
    return out;
  }
  // 2) 머리글이 없으면: 번호처럼 생긴 칸 앞의 글자 칸 1~2개를 이름/부서로 봐요.
  // "11"처럼 두 자리 숫자는 같은 줄 뒤에 세 자리 이상 번호가 있으면 번호가 아니라 학급(1학년 1반)으로 봐요.
  for (const row of rows) {
    const isExt = (v, i) => looksExt(v) && !(/^\s*\d\d\s*$/.test(String(v)) && row.slice(i + 1).some(x => looksExt(x) && /\d{3,}/.test(String(x))));
    row.forEach((v, i) => {
      if (!isExt(v, i)) return;
      const before = []; for (let j = i - 1; j >= 0 && before.length < 2; j--) { const t = String(row[j] || '').trim(); if (!t) continue; if (isExt(t, j)) break; before.unshift(t); }
      if (!before.length) return;
      const nameAt = before.findIndex(looksName);
      const name = nameAt >= 0 ? before[nameAt] : '', dept = before.filter((_, k) => k !== nameAt).join(' ');
      out.push(withClasses({ name, dept, ext: String(v).trim() }));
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
  if (!entries.length) {
    const hasExtHeader = tables.some(t => (t || []).slice(0, 5).some(r => (r || []).some(c => headerKind(String(c || '').trim()) === 'ext')));
    throw new Error(hasExtHeader ? '내선번호 칸이 비어 있어요. 양식에 이름과 내선번호를 채운 뒤 다시 불러와 주세요.' : '번호를 찾지 못했어요. 첫 줄에 "이름", "부서", "내선번호" 같은 제목이 있는지 확인해 주세요.');
  }
  return entries.slice(0, 3000);
}

/* ---------- 찾기 ---------- */
// "김민지 선생님 번호 뭐야?", "교무실 내선", "방과후 담당 번호", "1학년 1반", "11 번호" → 찾을 낱말만 남겨요
const STOP = /^(번호|전화|전화번호|내선|내선번호|뭐야|뭐지|뭐예요|뭐에요|뭔가요|몇번|몇번이야|몇번이에요|알려줘|알려|줘|좀|주세요|좀요|있어|어디|누구|누구야|누구지|누구예요|누구에요|누군가요|찾아줘|찾아|부탁해|담당|담당자|담당선생님|선생님|쌤|샘)$/;
const TAIL = /(선생님|쌤|샘|님|선생|담당자|담당|번호|전화번호|전화|내선번호|내선|의|은|는|이|가|을|를|께|한테)$/;
// 질문에서 학급 표현을 먼저 떼어 내요(1학년 1반은 두 낱말이라 따로 다뤄요)
function splitClasses(q) {
  let rest = String(q || ''); const keys = new Set();
  const take = (re, two) => { rest = rest.replace(re, m => { const k = classKeys(m, two); if (!k.length) return m; k.forEach(x => keys.add(x)); return ' '; }); };
  take(/\d{1,2}\s*학년\s*\d{1,2}\s*반/g, false);
  take(/(?<![\d/.\-])\d\s*[-/_.·]\s*\d{1,2}(?![\d/.\-])\s*반?/g, false);
  take(/(?<![\d\-/.])\d\d(?![\d\-/.])\s*반/g, true);
  // 두 자리 숫자만 따로 있으면("11 번호") 학급으로도, 글자로도 찾아요
  const twos = [];
  rest = rest.replace(/(?<![\S])(\d)(\d)(?![\S])/g, (m, g, c) => { if (!okClass(+g, +c)) return m; twos.push({ key: `${+g}-${+c}`, raw: m }); return ' '; });
  return { rest, keys: [...keys], twos };
}
function queryTerms(q) {
  const { rest, keys, twos } = splitClasses(q);
  const words = rest.replace(/[?？!~.,]/g, ' ').split(/\s+/).map(t => t.trim()).filter(Boolean)
    .filter(t => !STOP.test(t))
    .map(t => { const alts = new Set([t]); let x = t; for (let i = 0; i < 3; i++) { const y = x.replace(TAIL, ''); if (y === x || y.length < 1) break; x = y; if (x.length >= 2 || /[a-z0-9]/i.test(x)) alts.add(x); } return [...alts].map(norm); })
    .filter(a => a.length);
  return [...keys.map(k => ['반:' + k]), ...twos.map(t => ['반:' + t.key, norm(t.raw)]), ...words];
}
const termLabel = alts => { const a = alts[alts.length - 1]; if (alts[0].startsWith('반:')) { const [g, c] = alts[0].slice(2).split('-'); return `${g}학년 ${c}반`; } return a; };
function lookup(entries, q, limit = 12) {
  const terms = queryTerms(q); if (!terms.length) return { terms: [], matches: [], total: 0 };
  const hay = e => norm(`${e.name} ${e.dept}`);
  const hit1 = (e, a) => a.startsWith('반:') ? (e.cls || entryClasses(e)).includes(a.slice(2)) : (hay(e).includes(a) || (a.length >= 3 && norm(e.ext).includes(a)));
  const hit = (e, alts) => alts.some(a => hit1(e, a));
  let list = entries.filter(e => terms.every(alts => hit(e, alts)));
  if (!list.length) list = entries.filter(e => terms.some(alts => hit(e, alts)));
  // 이름이 딱 맞는 것 → 학급·부서가 딱 맞는 것 → 이름이 들어간 것 → 나머지
  const score = e => terms.reduce((s, alts) => s + (alts.some(a => norm(e.name) === a) ? 4 : alts.some(a => a.startsWith('반:') && hit1(e, a)) ? 3 : alts.some(a => norm(e.dept) === a || e.dept.split(' · ').some(d => norm(d) === a)) ? 3 : alts.some(a => !a.startsWith('반:') && norm(e.name).includes(a)) ? 2 : hit(e, alts) ? 1 : 0), 0);
  list = list.map(e => ({ e, s: score(e) })).sort((a, b) => b.s - a.s).map(x => x.e);
  const clean = ({ cls, ...e }) => e;
  return { terms: terms.map(alts => [termLabel(alts)]), matches: list.slice(0, limit).map(clean), total: list.length };
}

module.exports = { unzip, readXlsx, readCsv, decodeText, tableToEntries, parseDirectory, queryTerms, lookup, classKeys };
