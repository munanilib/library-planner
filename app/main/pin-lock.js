// PIN 잠금: 숫자 4~8자리. PIN 자체는 저장하지 않고 scrypt 해시만 저장해요.
const crypto = require('crypto');

// scope: 'app'(앱 전체) | 'areas'(고른 메뉴만). 예전 값 'info'는 정보함만 고른 것으로 읽어요.
const SCOPES = ['areas', 'app'];
const AREAS = ['info', 'budget', 'memo', 'journal', 'calendar', 'events', 'classes', 'housekeeping', 'alarm', 'tools', 'settings'];
const cleanAreas = list => { const out = [...new Set((Array.isArray(list) ? list : []).filter(a => AREAS.includes(a)))]; return out.length ? out : ['info']; };
const IDLE = [0, 5, 10, 30];

function checkPinFormat(pin) {
  if (!/^\d{4,8}$/.test(String(pin ?? ''))) throw new Error('PIN은 숫자 4~8자리로 정해 주세요.');
  return String(pin);
}
function hashPin(pin, salt = crypto.randomBytes(16).toString('base64')) {
  const hash = crypto.scryptSync(String(pin), Buffer.from(salt, 'base64'), 32).toString('base64');
  return { salt, hash };
}
function verifyPin(pin, saved) {
  if (!saved?.salt || !saved?.hash) return false;
  const a = Buffer.from(hashPin(String(pin ?? ''), saved.salt).hash, 'base64');
  const b = Buffer.from(saved.hash, 'base64');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function parseConfig(raw) {
  let v = null; try { v = JSON.parse(raw || 'null'); } catch {}
  if (!v?.salt || !v?.hash) return null;
  const scope = v.scope === 'app' ? 'app' : 'areas';
  return { salt: v.salt, hash: v.hash, scope, areas: cleanAreas(v.scope === 'info' && !v.areas ? ['info'] : v.areas), idleMinutes: IDLE.includes(v.idleMinutes) ? v.idleMinutes : 0 };
}

// 틀린 횟수 제한: 5번 틀리면 30초 기다려요.
function createGate(now = () => Date.now()) {
  let fails = 0, until = 0;
  return {
    wait() { return Math.max(0, Math.ceil((until - now()) / 1000)); },
    fail() { fails++; if (fails >= 5) { fails = 0; until = now() + 30000; } },
    ok() { fails = 0; until = 0; }
  };
}

module.exports = { SCOPES, AREAS, cleanAreas, IDLE, checkPinFormat, hashPin, verifyPin, parseConfig, createGate };
