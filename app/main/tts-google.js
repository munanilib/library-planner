// Google Cloud Text-to-Speech (사용자 본인의 API 키). 알람 문구만 전송하고, 만든 음성 파일은 이 PC에 저장해 다시 씁니다.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ENDPOINT = 'https://texttospeech.googleapis.com/v1/text:synthesize';
const TYPES = { Standard: '기본', Wavenet: '고급 WaveNet', Neural2: '고급 Neural2' };
const VOICES = [];
for (const [type, letters] of [['Standard', 'ABCD'], ['Wavenet', 'ABCD'], ['Neural2', 'ABC']]) {
  for (const letter of letters) {
    const female = 'AB'.includes(letter);
    VOICES.push({ id: `ko-KR-${type}-${letter}`, label: `Google · ${TYPES[type]} ${female ? '여성' : '남성'} ${letter}` });
  }
}

function createTts({ net, cacheDir }) {
  const prune = () => {
    try {
      const files = fs.readdirSync(cacheDir).map(name => ({ name, time: fs.statSync(path.join(cacheDir, name)).mtimeMs })).sort((a, b) => b.time - a.time);
      for (const old of files.slice(200)) fs.rmSync(path.join(cacheDir, old.name), { force: true });
    } catch {}
  };
  async function synth({ text, voice, rate = 0, apiKey }) {
    if (!apiKey) throw new Error('Google API 키가 없습니다.');
    const name = String(voice || '').replace(/^google:/, '');
    if (!VOICES.some(v => v.id === name)) throw new Error('알 수 없는 Google 음성입니다.');
    const phrase = String(text || '').slice(0, 160) || '알람';
    const speakingRate = Math.min(1.5, Math.max(0.6, Math.round((1 + Number(rate || 0) * 0.08) * 100) / 100));
    const file = path.join(cacheDir, crypto.createHash('sha1').update(`${name}|${speakingRate}|${phrase}`).digest('hex') + '.wav');
    if (fs.existsSync(file)) { fs.utimesSync(file, new Date(), new Date()); return file; }
    const response = await net.fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': apiKey },
      body: JSON.stringify({ input: { text: phrase }, voice: { languageCode: 'ko-KR', name }, audioConfig: { audioEncoding: 'LINEAR16', sampleRateHertz: 24000, speakingRate } }),
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) {
      let detail = '';
      try { detail = String((await response.json())?.error?.message || '').replaceAll(apiKey, '***').slice(0, 200); } catch {}
      throw new Error(`Google 음성 요청 실패 (${response.status})${detail ? ': ' + detail : ''}`);
    }
    const payload = await response.json();
    if (!payload?.audioContent) throw new Error('Google 음성 응답이 비어 있습니다.');
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(file, Buffer.from(payload.audioContent, 'base64'));
    prune();
    return file;
  }

  // gTTS와 같은 방식: 구글 번역의 읽기 기능(비공식). 키가 없고 여성 목소리 한 가지이며, 구글 사정으로 막히면 실패할 수 있어요.
  async function synthTranslate({ text, rate = 0 }) {
    const phrase = String(text || '').slice(0, 160) || '알람';
    const slow = Number(rate || 0) <= -3;
    const file = path.join(cacheDir, crypto.createHash('sha1').update(`gtts|ko|${slow}|${phrase}`).digest('hex') + '.mp3');
    if (fs.existsSync(file)) { fs.utimesSync(file, new Date(), new Date()); return file; }
    const request = JSON.stringify([[['jQ1olc', JSON.stringify([phrase, 'ko', slow ? true : null, 'null']), null, 'generic']]]);
    const response = await net.fetch('https://translate.google.com/_/TranslateWebserverUi/data/batchexecute?rpcids=jQ1olc&rt=c', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
      body: 'f.req=' + encodeURIComponent(request) + '&',
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error(`Google 번역 음성 요청 실패 (${response.status})`);
    const match = /jQ1olc","\[\\"(.*?)\\"\]/.exec(await response.text());
    if (!match) throw new Error('Google 번역 음성 응답을 읽지 못했어요. 구글이 이 방식을 막았을 수 있어요.');
    const audio = Buffer.from(match[1], 'base64');
    if (audio.length < 200) throw new Error('Google 번역 음성이 비어 있어요.');
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(file, audio);
    prune();
    return file;
  }
  return { synth, synthTranslate, voices: VOICES };
}

module.exports = { createTts, VOICES };
