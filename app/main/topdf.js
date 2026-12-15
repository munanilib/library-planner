// 캐릭터에게 먹인 문서를 PDF로 바꿔요. 이 PC에 깔린 한글(한컴오피스)·Word·Excel·PowerPoint를 화면 없이 불러 씁니다.
// 원본은 건드리지 않고, dir(기본: 같은 폴더)에 "이름.pdf"(이미 있으면 "이름 (2).pdf")로 저장해요.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const KIND = { '.hwp': 'hwp', '.hwpx': 'hwp', '.doc': 'word', '.docx': 'word', '.rtf': 'word', '.odt': 'word', '.xls': 'excel', '.xlsx': 'excel', '.ppt': 'ppt', '.pptx': 'ppt' };
const kindOf = file => KIND[path.extname(file).toLowerCase()] || null;

function outPath(file, dir = path.dirname(file)) {
  const base = path.basename(file, path.extname(file));
  for (let i = 1; ; i++) { const p = path.join(dir, base + (i > 1 ? ` (${i})` : '') + '.pdf'); if (!fs.existsSync(p)) return p; }
}

// 이미 열려 있던 문서가 있으면 그 프로그램은 닫지 않아요(사용자가 쓰던 창을 지키기)
const SCRIPT = {
  hwp: `$h = New-Object -ComObject HWPFrame.HwpObject
try { [void]$h.RegisterModule('FilePathCheckDLL', 'FilePathCheckerModule') } catch {}
try { $h.XHwpWindows.Item(0).Visible = $false } catch {}
try {
  if (-not $h.Open($env:IN_FILE, '', 'forceopen:true;versionwarning:false')) { throw '한글이 이 파일을 열지 못했어요.' }
  if (-not $h.SaveAs($env:OUT_FILE, 'PDF', '')) { throw '한글이 PDF로 저장하지 못했어요.' }
} finally { try { $h.Clear(1) } catch {}; try { if ($h.XHwpDocuments.Count -le 1) { $h.Quit() } } catch {} }`,
  word: `$w = New-Object -ComObject Word.Application
$w.DisplayAlerts = 0
try { $d = $w.Documents.Open($env:IN_FILE, $false, $true, $false); $d.ExportAsFixedFormat($env:OUT_FILE, 17); $d.Close(0) }
finally { if ($w.Documents.Count -eq 0) { $w.Quit() } }`,
  excel: `$x = New-Object -ComObject Excel.Application
$x.DisplayAlerts = $false
try { $b = $x.Workbooks.Open($env:IN_FILE, 0, $true); $b.ExportAsFixedFormat(0, $env:OUT_FILE); $b.Close($false) }
finally { if ($x.Workbooks.Count -eq 0) { $x.Quit() } }`,
  ppt: `$p = New-Object -ComObject PowerPoint.Application
try { $s = $p.Presentations.Open($env:IN_FILE, -1, 0, 0); $s.SaveAs($env:OUT_FILE, 32); $s.Close() }
finally { if ($p.Presentations.Count -eq 0) { $p.Quit() } }`
};
const NEED = { hwp: '한글(한컴오피스)', word: 'Microsoft Word', excel: 'Microsoft Excel', ppt: 'Microsoft PowerPoint' };

function toPdf(file, { timeoutMs = 120000, dir } = {}) {
  return new Promise((resolve, reject) => {
    const kind = kindOf(file);
    if (!kind) return reject(new Error('한글·Word·Excel·PowerPoint 파일만 PDF로 바꿀 수 있어요.'));
    if (!fs.existsSync(file)) return reject(new Error('파일을 찾지 못했어요.'));
    const out = outPath(file, dir);
    const script = `$ErrorActionPreference = 'Stop'\n[Console]::OutputEncoding = [Text.Encoding]::UTF8\ntry {\n${SCRIPT[kind]}\n} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }`;
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
      { windowsHide: true, env: { ...process.env, IN_FILE: file, OUT_FILE: out } });
    let err = '';
    child.stderr.on('data', d => { err += d; });
    const timer = setTimeout(() => { child.kill(); reject(new Error('너무 오래 걸려서 멈췄어요. 프로그램에 확인 창이 떠 있는지 봐 주세요.')); }, timeoutMs);
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('exit', code => {
      clearTimeout(timer);
      if (code === 0 && fs.existsSync(out)) return resolve(out);
      const msg = err.trim().split('\n').pop() || '';
      reject(new Error(/80040154|ComObject|클래스가 등록/.test(msg) ? `${NEED[kind]}이(가) 설치되어 있어야 바꿀 수 있어요.` : (msg || 'PDF로 바꾸지 못했어요.')));
    });
  });
}

module.exports = { toPdf, kindOf, outPath };
