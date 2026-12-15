const localDate = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;

function alarmDecision(alarm, now, catchupMs = 10 * 60000) {
  if (!alarm.enabled) return { action: 'skip' };
  let due;
  if (alarm.due_at != null) {
    due = new Date(Number(alarm.due_at));
  } else {
    const [hour, minute] = alarm.alarm_time.split(':').map(Number);
    if (alarm.repeat_days) {
      const days = alarm.repeat_days.split(',');
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute);
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate()-1);
      due = [today,yesterday].find(date => date <= now && days.includes(String(date.getDay())));
    } else if (alarm.fire_date) {
      const [year, month, day] = alarm.fire_date.split('-').map(Number);
      due = new Date(year, month-1, day, hour, minute);
    }
  }
  if (!due || Number.isNaN(due.getTime()) || due > now) return { action: 'skip' };
  const stamp = `${localDate(due)} ${due.toTimeString().slice(0,5)}`;
  if (alarm.last_fired === stamp) return { action: 'skip' };
  if (now - due > catchupMs) return { action: alarm.repeat_days ? 'skip' : 'missed', stamp };
  return { action: 'fire', stamp };
}

module.exports = { alarmDecision, localDate };
