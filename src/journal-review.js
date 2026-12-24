export function dayKey(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function journalReview(history, now = new Date()) {
  const records=Array.isArray(history)?history:[];
  const today = dayKey(now);
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getDay() + 6) % 7);
  const first = new Date(monday);
  first.setDate(first.getDate() - 12 * 7);
  const days = new Map();
  const weeks = Array.from({length:13}, () => []);
  const date = new Date(first);
  for (const week of weeks) {
    for (let i = 0; i < 7; i++) {
      const key = dayKey(date);
      const day = {key, date:new Date(date), records:[], ms:0, sessions:0, done:0};
      week.push(day);
      days.set(key, day);
      date.setDate(date.getDate() + 1);
    }
  }
  for (const record of records) {
    const key = dayKey(new Date(record.ended));
    const day = days.get(key);
    if (!day || key > today) continue;
    day.records.push(record);
    if (record.kind === 'break') continue;
    day.ms += record.ms;
    day.sessions++;
    day.done += record.tasks?.filter(task => task.done).length ?? 0;
  }
  const week = {ms:0, done:0};
  for (const day of weeks.at(-1)) {
    week.ms += day.ms;
    week.done += day.done;
  }
  return {today, days, weeks, week, records};
}

export function activityLevel(ms) {
  if (ms <= 0) return 0;
  if (ms < 25 * 60000) return 1;
  if (ms < 50 * 60000) return 2;
  if (ms < 90 * 60000) return 3;
  return 4;
}


export function weeklyProgress(history, now = new Date(), count = 8) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const currentMonday = new Date(today);
  currentMonday.setDate(today.getDate() - (today.getDay() + 6) % 7);
  const weeks = Array.from({length:count}, (_, index) => {
    const start = new Date(currentMonday);
    start.setDate(start.getDate() - (count - index - 1) * 7);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    return {start, end, ms:0, sessions:0, completed:0, planned:0};
  });
  for (const record of Array.isArray(history) ? history : []) {
    if (record.kind === 'break' || !Number.isFinite(record.ended) || record.ended > now.getTime()) continue;
    const ended = new Date(record.ended);
    const index = weeks.findIndex(week => ended >= week.start && ended < week.end);
    if (index < 0) continue;
    const week = weeks[index];
    week.ms += Number.isFinite(record.ms) ? Math.max(0, record.ms) : 0;
    week.sessions++;
    for (const task of Array.isArray(record.tasks) ? record.tasks : []) {
      week.planned++;
      if (task.done) week.completed++;
    }
  }
  return weeks.map((week, index) => ({
    ...week,
    index,
    current:index === weeks.length - 1,
    completion:week.planned ? week.completed / week.planned : null,
  }));
}
