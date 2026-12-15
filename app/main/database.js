const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const schema = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS schools (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, office_code TEXT, school_code TEXT,
  is_active INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS school_periods (
  id INTEGER PRIMARY KEY, school_id INTEGER NOT NULL, label TEXT NOT NULL,
  start_time TEXT NOT NULL, end_time TEXT NOT NULL, sort_order INTEGER NOT NULL,
  FOREIGN KEY(school_id) REFERENCES schools(id)
);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY, school_id INTEGER, title TEXT NOT NULL, due_date TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 0, completed INTEGER NOT NULL DEFAULT 0,
  pinned INTEGER NOT NULL DEFAULT 0, notes TEXT DEFAULT '', updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(school_id) REFERENCES schools(id)
);
CREATE TABLE IF NOT EXISTS schedule (
  id INTEGER PRIMARY KEY, school_id INTEGER, title TEXT NOT NULL, event_date TEXT NOT NULL,
  start_time TEXT, end_time TEXT, kind TEXT NOT NULL DEFAULT '업무', notes TEXT DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(school_id) REFERENCES schools(id)
);
CREATE TABLE IF NOT EXISTS memos (
  id INTEGER PRIMARY KEY, school_id INTEGER, body TEXT NOT NULL, pinned INTEGER NOT NULL DEFAULT 0,
  color TEXT NOT NULL DEFAULT 'cream',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(school_id) REFERENCES schools(id)
);
CREATE TABLE IF NOT EXISTS alarms (
  id INTEGER PRIMARY KEY, school_id INTEGER, title TEXT NOT NULL, alarm_time TEXT NOT NULL,
  repeat_days TEXT NOT NULL DEFAULT '', voice_text TEXT NOT NULL DEFAULT '', enabled INTEGER NOT NULL DEFAULT 1,
  snooze_minutes INTEGER NOT NULL DEFAULT 5, speaker TEXT DEFAULT '', last_fired TEXT,
  fire_date TEXT, due_at INTEGER,
  FOREIGN KEY(school_id) REFERENCES schools(id)
);
CREATE TABLE IF NOT EXISTS records (
  id INTEGER PRIMARY KEY, school_id INTEGER, module TEXT NOT NULL, section TEXT NOT NULL,
  title TEXT NOT NULL, record_date TEXT, amount REAL, content TEXT DEFAULT '',
  details TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(school_id) REFERENCES schools(id)
);
CREATE TABLE IF NOT EXISTS record_attachments (
  id INTEGER PRIMARY KEY, school_id INTEGER NOT NULL, record_id INTEGER NOT NULL,
  file_name TEXT NOT NULL, mime_type TEXT NOT NULL DEFAULT '', size_bytes INTEGER NOT NULL,
  file_data BLOB NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(school_id) REFERENCES schools(id),
  FOREIGN KEY(record_id) REFERENCES records(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS record_attachments_record ON record_attachments(record_id);
CREATE TABLE IF NOT EXISTS budget_plans (
  school_id INTEGER NOT NULL, academic_year INTEGER NOT NULL, kind TEXT NOT NULL,
  allocation REAL NOT NULL DEFAULT 0, source TEXT NOT NULL DEFAULT '',
  PRIMARY KEY(school_id,academic_year,kind), FOREIGN KEY(school_id) REFERENCES schools(id)
);
CREATE TABLE IF NOT EXISTS budget_categories (
  id INTEGER PRIMARY KEY, school_id INTEGER NOT NULL, academic_year INTEGER NOT NULL,
  kind TEXT NOT NULL, name TEXT NOT NULL, planned_amount REAL NOT NULL DEFAULT 0,
  FOREIGN KEY(school_id) REFERENCES schools(id)
);
CREATE TABLE IF NOT EXISTS web_links (
  id INTEGER PRIMARY KEY, school_id INTEGER, name TEXT NOT NULL, url TEXT NOT NULL,
  icon TEXT DEFAULT '🔗', show_home INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY(school_id) REFERENCES schools(id)
);
CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY, school_id INTEGER, site_name TEXT NOT NULL, url TEXT DEFAULT '',
  encrypted_id BLOB, encrypted_password BLOB, memo TEXT DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(school_id) REFERENCES schools(id)
);
CREATE TABLE IF NOT EXISTS neis_cache (
  cache_key TEXT PRIMARY KEY, payload TEXT NOT NULL, fetched_at INTEGER NOT NULL
);
`;

function openDatabase(file) {
  const native = new DatabaseSync(file);
  const db = {
    exec: sql => native.exec(sql),
    close: () => native.close(),
    pragma: sql => native.exec(`PRAGMA ${sql}`),
    prepare(sql) {
      const statement = native.prepare(sql);
      const call = method => (...values) => {
        const args = values.length === 1 && Array.isArray(values[0]) ? values[0] : values;
        return statement[method](...args);
      };
      return {
        all: call('all'), get: call('get'), run: call('run'),
        pluck: () => ({ get: (...values) => Object.values(call('get')(...values) || {})[0] })
      };
    },
    transaction(fn) {
      return (...args) => {
        native.exec('BEGIN');
        try { const result = fn(...args); native.exec('COMMIT'); return result; }
        catch (error) { native.exec('ROLLBACK'); throw error; }
      };
    }
  };
  db.exec(schema);
  if (!db.prepare('PRAGMA table_info(alarms)').all().some(column => column.name === 'fire_date')) {
    db.exec('ALTER TABLE alarms ADD COLUMN fire_date TEXT');
    const now = new Date();
    const localDate = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    for (const alarm of db.prepare("SELECT id,alarm_time FROM alarms WHERE repeat_days='' AND enabled=1").all()) {
      const next = new Date(now);
      if (now.toTimeString().slice(0,5) >= alarm.alarm_time) next.setDate(next.getDate()+1);
      db.prepare('UPDATE alarms SET fire_date=? WHERE id=?').run(localDate(next),alarm.id);
    }
  }
  if (!db.prepare('PRAGMA table_info(alarms)').all().some(column => column.name === 'due_at')) {
    db.exec('ALTER TABLE alarms ADD COLUMN due_at INTEGER');
  }
  if (!db.prepare('PRAGMA table_info(alarms)').all().some(column => column.name === 'play_count')) {
    db.exec('ALTER TABLE alarms ADD COLUMN play_count INTEGER NOT NULL DEFAULT 1');
  }
  if (!db.prepare('PRAGMA table_info(records)').all().some(column => column.name === 'details')) {
    db.exec("ALTER TABLE records ADD COLUMN details TEXT NOT NULL DEFAULT '{}'");
  }
  if (!db.prepare('PRAGMA table_info(web_links)').all().some(column => column.name === 'browser')) {
    db.exec("ALTER TABLE web_links ADD COLUMN browser TEXT NOT NULL DEFAULT ''");
  }
  if (!db.prepare('PRAGMA table_info(memos)').all().some(column => column.name === 'color')) {
    db.exec("ALTER TABLE memos ADD COLUMN color TEXT NOT NULL DEFAULT 'cream'");
  }
  // The vending-machine stock page was removed; its records now live in the plain stock list.
  db.exec("UPDATE records SET section='재고' WHERE module='housekeeping' AND section='뽑기기계 재고'");
  // The school menu was removed; the school timetable now lives under 수업.
  db.exec("UPDATE records SET module='classes' WHERE module='school' AND section='학교 시간표'");
  // 시간표를 하나로 합쳤어요: 학교 시간표 기록은 시간표로 옮겨요(칸 구성이 같아요).
  db.exec("UPDATE records SET section='시간표' WHERE module='classes' AND section='학교 시간표'");
  // 일일 업무와 월간 업무를 하나로 합쳤어요: 월간 업무 기록을 일일 업무로 옮기고, 옮기기 전에 데이터 파일 사본을 한 번 만들어 둬요.
  const pendingJournal = db.prepare("SELECT COUNT(*) AS n FROM records WHERE module='journal' AND section='월간 업무'").get().n;
  if (pendingJournal > 0) {
    const copy = file + '.before-merge-journal.bak';
    if (!fs.existsSync(copy)) { try { native.exec(`VACUUM INTO '${copy.replaceAll("'", "''")}'`); } catch {} }
    db.exec("UPDATE records SET section='일일 업무' WHERE module='journal' AND section='월간 업무'");
  }
  // 홈의 '오늘 할 일'은 이제 업무일지(일일 업무)와 같은 데이터예요. 예전에 홈에서 적은 할 일을 업무일지 기록으로 옮기고, 옮기기 전에 사본을 한 번 만들어 둬요.
  const legacyTasks = db.prepare('SELECT COUNT(*) AS n FROM tasks').get().n;
  if (legacyTasks > 0) {
    const copy = file + '.before-merge-tasks.bak';
    if (!fs.existsSync(copy)) { try { native.exec(`VACUUM INTO '${copy.replaceAll("'", "''")}'`); } catch {} }
    const labels = ['없음', '낮음', '보통', '높음'];
    db.transaction(() => {
      for (const t of db.prepare('SELECT * FROM tasks').all()) {
        db.prepare("INSERT INTO records(school_id,module,section,title,record_date,content,details) VALUES(?,?,?,?,?,?,?)").run(t.school_id, 'journal', '일일 업무', t.title, t.due_date, t.notes || '', JSON.stringify({ priority: labels[Math.min(3, Math.max(0, Number(t.priority) || 0))], status: t.completed ? '완료' : '예정', category: '기타' }));
      }
      db.exec('DELETE FROM tasks');
    })();
  }
  return db;
}

module.exports = { openDatabase, schema };
