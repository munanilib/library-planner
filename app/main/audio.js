const { spawn } = require('child_process');
const path = require('path');
const { app } = require('electron');

const audioDir = () => app.isPackaged ? path.join(process.resourcesPath, 'audio') : path.join(__dirname, '../native/audio');

function invokeAudio(mode, deviceId = '', phrase = '', voice = '', rate = 0, wavPath = '') {
  if (process.platform !== 'win32') return Promise.reject(new Error('출력 장치 선택은 Windows에서 사용할 수 있습니다.'));
  const args = [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
    '-File', path.join(audioDir(), 'alarm-audio.ps1'),
    '-Mode', mode,
    '-DeviceIdBase64', Buffer.from(deviceId, 'utf8').toString('base64'),
    '-TextBase64', Buffer.from(phrase, 'utf8').toString('base64'),
    '-VoiceBase64', Buffer.from(String(voice || ''), 'utf8').toString('base64'),
    '-Rate', String(Math.round(Number(rate) || 0)),
    '-WavPathBase64', Buffer.from(String(wavPath || ''), 'utf8').toString('base64')
  ];
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    const timeout = setTimeout(() => child.kill(), 60000);
    child.stdout.on('data', chunk => { stdout += chunk.toString(); });
    child.stderr.on('data', chunk => { stderr += chunk.toString(); });
    child.once('error', error => { clearTimeout(timeout); reject(error); });
    child.once('close', code => {
      clearTimeout(timeout);
      if (code === 0) resolve(stdout.trim());
      else reject(new Error(stderr.trim() || `음성 재생 실패 (${code})`));
    });
  });
}

async function listDevices() {
  const value = await invokeAudio('list');
  const devices = JSON.parse(value || '[]');
  return Array.isArray(devices) ? devices : [devices];
}

const play = (deviceId, phrase, voice = '', rate = 0) => invokeAudio('play', deviceId || '', String(phrase || '알람').slice(0, 160), voice, rate);

const playWav = (deviceId, wavPath) => invokeAudio('play', deviceId || '', '', '', 0, wavPath);

async function listVoices() {
  const value = await invokeAudio('voices');
  const voices = JSON.parse(value || '[]');
  return Array.isArray(voices) ? voices : [voices];
}

module.exports = { listDevices, listVoices, play, playWav };
