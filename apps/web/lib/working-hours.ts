// Working hours as the owner thinks of them: the open days, one time for all of them,
// and sometimes another time for one day (C-37). The backend keeps one row for each open day.

export interface Hours {
  opensAt: string;
  closesAt: string;
}
export interface Day extends Hours {
  dayOfWeek: number; // 0 is Sunday
}
export interface Week extends Hours {
  open: number[];
  // Days with their own hours
  special: Record<number, Hours | undefined>;
  // The person is choosing a day for its own hours
  choosing: boolean;
}

// The week starts on Saturday
export const WEEK = [6, 0, 1, 2, 3, 4, 5];

const key = (h: Hours) => `${h.opensAt}-${h.closesAt}`;

export function toWeek(days: Day[]): Week {
  const count = (d: Day) => days.filter((x) => key(x) === key(d)).length;
  // The hours most days share
  const main = days.reduce<Day | null>((best, d) => (!best || count(d) > count(best) ? d : best), null) ?? { opensAt: '09:00', closesAt: '17:00' };
  return {
    opensAt: main.opensAt,
    closesAt: main.closesAt,
    open: days.map((d) => d.dayOfWeek),
    special: Object.fromEntries(days.filter((d) => key(d) !== key(main)).map((d) => [d.dayOfWeek, { opensAt: d.opensAt, closesAt: d.closesAt }])),
    choosing: false,
  };
}

export const toDays = (w: Week): Day[] => WEEK.filter((d) => w.open.includes(d)).map((dayOfWeek) => ({ dayOfWeek, ...(w.special[dayOfWeek] ?? { opensAt: w.opensAt, closesAt: w.closesAt }) }));

// The days that share the same hours, with days next to each other as [first, last]
export function summary(days: Day[]): Array<Hours & { days: Array<[number] | [number, number]> }> {
  const groups = new Map<string, Day[]>();
  for (const d of WEEK) {
    const day = days.find((x) => x.dayOfWeek === d);
    if (day) groups.set(key(day), [...(groups.get(key(day)) ?? []), day]);
  }
  return [...groups.values()].map((group) => {
    const runs: number[][] = [];
    for (const place of group.map((d) => WEEK.indexOf(d.dayOfWeek))) {
      const last = runs.at(-1);
      if (last && last.at(-1) === place - 1) last.push(place);
      else runs.push([place]);
    }
    // Two days next to each other are written one by one
    const written = runs.flatMap((r): Array<[number] | [number, number]> => (r.length > 2 ? [[WEEK[r[0]!]!, WEEK[r.at(-1)!]!]] : r.map((x) => [WEEK[x]!])));
    return { opensAt: group[0]!.opensAt, closesAt: group[0]!.closesAt, days: written };
  });
}
