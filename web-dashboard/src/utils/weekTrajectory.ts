export interface WeekDay {
  date: Date;
  count: number;
  isFuture: boolean;
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** The current calendar week, Monday to Sunday, with responses counted per local day. */
export function buildWeek(responses: { created_at: string }[], now: Date = new Date()): WeekDay[] {
  const mondayOffset = (now.getDay() + 6) % 7;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const times = responses.map((r) => new Date(r.created_at));

  return Array.from({ length: 7 }, (_, i) => {
    // Calendar arithmetic, so a daylight-saving change cannot shift a day.
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - mondayOffset + i);
    return {
      date,
      count: times.filter((t) => sameDay(t, date)).length,
      isFuture: date.getTime() > today.getTime(),
    };
  });
}
