// 캐릭터에게 먹인 그림: 누끼 따기(ISNet 모델) · 화질 올리기(Real-ESRGAN). 모두 이 PC 안에서만 처리해요.
// 원본은 그대로 두고 dir(기본: 같은 폴더)에 "이름_누끼.png" / "이름_고화질.png"로 저장해요(있으면 (2), (3)…).
const { app, nativeImage } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.bmp', '.webp']);
const isImage = file => IMAGE_EXT.has(path.extname(file).toLowerCase());
const toolDir = () => app.isPackaged ? path.join(process.resourcesPath, 'image-tools') : path.join(__dirname, '..', '..', 'vendor', 'image-tools');
const MAX_SIDE = 4096;   // 화질 올리기 결과 긴 변 최대(너무 큰 그림은 메모리·시간이 많이 들어요)

function outPath(file, tag, dir = path.dirname(file)) {
  const base = path.basename(file, path.extname(file)) + '_' + tag;
  for (let i = 1; ; i++) { const p = path.join(dir, base + (i > 1 ? ` (${i})` : '') + '.png'); if (!fs.existsSync(p)) return p; }
}
function load(file) {
  const img = nativeImage.createFromPath(file);
  if (img.isEmpty()) throw new Error('이 그림 파일을 열지 못했어요. PNG·JPG로 바꿔서 주세요.');
  return img;
}

/* ---- 누끼 ---- */
let session = null;
async function getSession() {
  if (session) return session;
  const ort = require('onnxruntime-node'), model = path.join(toolDir(), 'isnet-general-use.onnx');
  if (!fs.existsSync(model)) throw new Error('누끼 모델 파일이 없어요. 프로그램을 다시 설치해 주세요.');
  // 그래픽 카드(DirectML)를 먼저 쓰고, 안 되면 CPU로
  try { session = await ort.InferenceSession.create(model, { executionProviders: ['dml', 'cpu'] }); }
  catch { session = await ort.InferenceSession.create(model, { executionProviders: ['cpu'] }); }
  return session;
}
// rembg의 ISNet 처리와 같아요: 1024×1024로 줄이고 최댓값으로 나눈 뒤 평균을 빼고, 결과를 0~1로 늘려 알파로 써요
async function removeBg(file, dir) {
  const img = load(file), { width: W, height: H } = img.getSize(), N = 1024;
  const small = img.resize({ width: N, height: N, quality: 'best' }).toBitmap();   // BGRA
  let max = 1e-6; for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) max = Math.max(max, small[i * 4 + c]);
  const input = new Float32Array(3 * N * N), mean = [0.485, 0.456, 0.406];
  for (let i = 0; i < N * N; i++) { input[i] = small[i * 4 + 2] / max - mean[0]; input[N * N + i] = small[i * 4 + 1] / max - mean[1]; input[2 * N * N + i] = small[i * 4] / max - mean[2]; }
  const ort = require('onnxruntime-node'), s = await getSession();
  const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, N, N]) });
  const pred = out[s.outputNames[0]].data;
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < N * N; i++) { const v = pred[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  const span = hi - lo || 1, full = img.toBitmap();
  for (let y = 0; y < H; y++) {   // 1024 마스크를 원래 크기로 늘려(이중선형) 알파로 넣어요
    const fy = Math.min(N - 1, Math.max(0, (y + 0.5) * N / H - 0.5)), y0 = Math.floor(fy), y1 = Math.min(N - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.min(N - 1, Math.max(0, (x + 0.5) * N / W - 0.5)), x0 = Math.floor(fx), x1 = Math.min(N - 1, x0 + 1), tx = fx - x0;
      const v = (pred[y0 * N + x0] * (1 - tx) + pred[y0 * N + x1] * tx) * (1 - ty) + (pred[y1 * N + x0] * (1 - tx) + pred[y1 * N + x1] * tx) * ty;
      full[(y * W + x) * 4 + 3] = Math.round(Math.min(1, Math.max(0, (v - lo) / span)) * 255);
    }
  }
  const dest = outPath(file, '누끼', dir);
  fs.writeFileSync(dest, nativeImage.createFromBitmap(full, { width: W, height: H }).toPNG());
  return dest;
}

/* ---- 화질 올리기 ---- */
function upscale(file, dir) {
  return new Promise((resolve, reject) => {
    const img = load(file), { width: W, height: H } = img.getSize(), side = Math.max(W, H);
    if (side * 1.5 > MAX_SIDE) return reject(new Error(`이미 충분히 큰 그림이에요(${W}×${H}). 작은 그림을 주세요.`));
    const dir = path.join(toolDir(), 'realesrgan'), exe = path.join(dir, 'realesrgan-ncnn-vulkan.exe');
    if (!fs.existsSync(exe)) return reject(new Error('화질 올리기 프로그램이 없어요. 프로그램을 다시 설치해 주세요.'));
    // 한글 경로를 못 읽을 수 있어서 임시 폴더에 영어 이름으로 복사해 돌려요
    const tmpIn = path.join(os.tmpdir(), `lp-up-${process.pid}-${Date.now()}.png`), tmpOut = tmpIn.replace('.png', '-x4.png');
    fs.writeFileSync(tmpIn, img.toPNG());
    execFile(exe, ['-i', tmpIn, '-o', tmpOut, '-n', 'realesrgan-x4plus', '-s', '4', '-m', path.join(dir, 'models')], { cwd: dir, windowsHide: true, timeout: 300000 }, (err, _o, stderr) => {
      fs.rmSync(tmpIn, { force: true });
      if (err || !fs.existsSync(tmpOut)) return reject(new Error(/vkCreateInstance|invalid gpu|vulkan/i.test(String(stderr) + err) ? '이 PC의 그래픽 카드로는 화질 올리기를 할 수 없어요(Vulkan이 필요해요).' : '화질을 올리지 못했어요.'));
      try {
        let big = nativeImage.createFromPath(tmpOut);
        const k = Math.min(4, MAX_SIDE / side);   // 4배가 너무 크면 최대 크기에 맞춰 줄여요
        if (k < 4) big = big.resize({ width: Math.round(W * k), height: Math.round(H * k), quality: 'best' });
        const dest = outPath(file, '고화질', dir); fs.writeFileSync(dest, big.toPNG()); resolve(dest);
      } catch (e) { reject(e); } finally { fs.rmSync(tmpOut, { force: true }); }
    });
  });
}

module.exports = { isImage, removeBg, upscale, outPath };
