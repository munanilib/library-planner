const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const MAGIC = Buffer.from('LTP1');
const HEADER = 4 + 16 + 12 + 16;                 // magic + salt + iv + auth tag
const ITERATIONS = 250000;

function encryptBackup(data, password) {
  if (String(password).length < 10) throw new Error('백업 암호는 10자 이상이어야 합니다.');
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(password, salt, ITERATIONS, 32, 'sha256');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), encrypted]);
}

function decryptBackup(bytes, password) {
  if (!Buffer.isBuffer(bytes) || bytes.length <= HEADER || !bytes.subarray(0, 4).equals(MAGIC)) throw new Error('교무수첩 암호화 백업 파일이 아닙니다.');
  const salt = bytes.subarray(4, 20), iv = bytes.subarray(20, 32), tag = bytes.subarray(32, 48), encrypted = bytes.subarray(48);
  const key = crypto.pbkdf2Sync(String(password), salt, ITERATIONS, 32, 'sha256');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  let data;
  try { data = Buffer.concat([decipher.update(encrypted), decipher.final()]); }
  catch { throw new Error('암호가 맞지 않거나 손상된 백업 파일입니다.'); }
  if (data.subarray(0, 15).toString() !== 'SQLite format 3') throw new Error('백업 안에 올바른 데이터베이스가 없습니다.');
  return data;
}

// Validates the decrypted database before anything on disk is touched.
function checkDatabase(data, tempFile) {
  fs.writeFileSync(tempFile, data);
  let db;
  try {
    db = new DatabaseSync(tempFile, { readOnly: true });
    for (const table of ['schools', 'records', 'tasks']) {
      if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table)) throw new Error('교무수첩 데이터가 아닌 백업입니다.');
    }
    const check = db.prepare('PRAGMA integrity_check').get();
    if (Object.values(check)[0] !== 'ok') throw new Error('백업 데이터베이스가 손상되었습니다.');
  } finally { try { db?.close(); } catch {} }
}

// The caller must close its own handle on dbPath first, and restart the app afterwards.
function restoreDatabaseFile({ bytes, password, dbPath, backupDir, now = () => new Date() }) {
  const data = decryptBackup(bytes, password);
  fs.mkdirSync(backupDir, { recursive: true });
  const temp = path.join(path.dirname(dbPath), `restore-${process.pid}.tmp`);
  try {
    checkDatabase(data, temp);
    let safety = null;
    if (fs.existsSync(dbPath)) {
      const stamp = now().toISOString().replace(/[:.]/g, '-');
      safety = path.join(backupDir, `복원-전-${stamp}.sqlite`);
      fs.copyFileSync(dbPath, safety);
    }
    for (const suffix of ['-wal', '-shm']) fs.rmSync(dbPath + suffix, { force: true });
    fs.renameSync(temp, dbPath);
    return { safetyCopy: safety };
  } finally { for (const suffix of ['', '-wal', '-shm', '-journal']) fs.rmSync(temp + suffix, { force: true }); }
}

module.exports = { encryptBackup, decryptBackup, restoreDatabaseFile };
