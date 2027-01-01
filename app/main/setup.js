const THEMES = ['green', 'blue', 'pink', 'purple', 'orange'];
const LEVELS = ['elementary', 'middle', 'high'];
const LOAN_METHODS = ['weekday', 'weekdayTime', 'weekly', 'roster'];
const TAB_KEYS = ['journal', 'calendar', 'training', 'events', 'monthlyProgram', 'housekeeping', 'budget', 'school', 'memo', 'info'];
const DATE_KEYS = ['springStart', 'summerBreak', 'fallStart', 'winterBreak'];
const academicYearNow = () => { const now = new Date(); return now.getFullYear() - (now.getMonth() < 2 ? 1 : 0); };

function defaultSetup(schools = []) {
  const profileSchools = schools.slice(0, 2).map(school => ({
    name: school.name === '내 학교' ? '' : school.name,
    level: 'middle', classes: [0, 0, 0], loanMethod: 'weekday'
  }));
  return {
    bookName: '교무수첩', alias: '',
    schools: profileSchools.length ? profileSchools : [{ name: '', level: 'middle', classes: [0, 0, 0], loanMethod: 'weekday' }],
    academicYear: academicYearNow(), academicDates: Object.fromEntries(DATE_KEYS.map(key => [key, ''])),
    dday: { mode: 'nextVacation', customDate: '' }, classTab: false,
    tabs: Object.fromEntries(TAB_KEYS.map(key => [key, true])), inventoryMode: 'stock', theme: 'blue'
  };
}

function normalizeSetup(input, schools = []) {
  if (!input || typeof input !== 'object') throw new Error('설정 값을 확인하세요.');
  const defaults = defaultSetup(schools);
  const year = Number(input.academicYear);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error('학년도를 확인하세요.');
  const bookName = String(input.bookName || '').trim();
  const alias = String(input.alias || '').trim();
  if (!bookName || bookName.length > 40 || alias.length > 80) throw new Error('교무수첩 이름과 별명을 확인하세요.');
  const rawSchools = Array.isArray(input.schools) ? input.schools.slice(0, 2) : [];
  if (rawSchools.length < 1) throw new Error('학교를 하나 이상 설정하세요.');
  const normalizedSchools = rawSchools.map((raw, index) => {
    const name = String(raw?.name || '').trim() || (index === 0 ? '내 학교' : '겸임 학교');
    const level = LEVELS.includes(raw?.level) ? raw.level : 'middle';
    const gradeCount = level === 'elementary' ? 6 : 3;
    const classes = Array.from({ length: gradeCount }, (_, i) => {
      const value = Number(raw?.classes?.[i] || 0);
      if (!Number.isInteger(value) || value < 0 || value > 50) throw new Error('학년별 학급 수는 0~50으로 입력하세요.');
      return value;
    });
    if (name.length > 100) throw new Error('학교 이름은 100자 이내로 입력하세요.');
    // NEIS에서 고른 학교면 코드를 같이 둬요(교육청 코드 예: J10, 학교 코드 7자리).
    const office = String(raw?.neis?.officeCode || ''), code = String(raw?.neis?.schoolCode || '');
    const neis = /^[A-Z]\d{2}$/.test(office) && /^\d{7,10}$/.test(code) ? { officeCode: office, schoolCode: code, address: String(raw?.neis?.address || '').slice(0, 200) } : null;
    return { name, level, classes, loanMethod: LOAN_METHODS.includes(raw?.loanMethod) ? raw.loanMethod : 'weekday', ...(neis ? { neis } : {}) };
  });
  if (new Set(normalizedSchools.map(school => school.name)).size !== normalizedSchools.length) throw new Error('학교 이름을 서로 다르게 입력하세요.');
  const dates = {};
  for (const key of DATE_KEYS) {
    const value = String(input.academicDates?.[key] || '');
    if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('학사일정 날짜를 확인하세요.');
    dates[key] = value;
  }
  const mode = ['nextVacation', 'custom', 'hidden'].includes(input.dday?.mode) ? input.dday.mode : 'nextVacation';
  const customDate = String(input.dday?.customDate || '');
  if (mode === 'custom' && !/^\d{4}-\d{2}-\d{2}$/.test(customDate)) throw new Error('D-day 날짜를 선택하세요.');
  return {
    ...defaults, bookName, alias, schools: normalizedSchools, academicYear: year, academicDates: dates,
    dday: { mode, customDate: mode === 'custom' ? customDate : '' },
    classTab: !!input.classTab,
    tabs: Object.fromEntries(TAB_KEYS.map(key => [key, input.tabs?.[key] !== false])),
    inventoryMode: 'stock',
    theme: THEMES.includes(input.theme) ? input.theme : 'blue'
  };
}

function defaultPeriods(level) {
  const middle = [
    ['1교시','08:50','09:35'], ['2교시','09:45','10:30'], ['3교시','10:40','11:25'],
    ['4교시','11:35','12:20'], ['점심','12:20','13:10'], ['5교시','13:10','13:55'],
    ['6교시','14:05','14:50'], ['7교시','15:00','15:45']
  ];
  const elementary = [
    ['1교시','09:00','09:40'], ['2교시','09:50','10:30'], ['3교시','10:40','11:20'],
    ['4교시','11:30','12:10'], ['점심','12:10','13:00'], ['5교시','13:00','13:40'], ['6교시','13:50','14:30']
  ];
  return (level === 'elementary' ? elementary : middle).map(([label,startTime,endTime]) => ({label,startTime,endTime}));
}

module.exports = { defaultSetup, normalizeSetup, defaultPeriods, TAB_KEYS };
