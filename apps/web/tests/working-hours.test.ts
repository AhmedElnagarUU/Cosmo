import { describe, expect, it } from 'vitest';
import { summary, toDays, toWeek } from '@/lib/working-hours';

const day = (dayOfWeek: number, opensAt = '09:00', closesAt = '17:00') => ({ dayOfWeek, opensAt, closesAt });

describe('working hours', () => {
  it('takes the hours most days share, and keeps the days that differ', () => {
    const days = [day(6), day(0), day(1), day(4, '10:00', '14:00')];
    const week = toWeek(days);
    expect(week).toMatchObject({ opensAt: '09:00', closesAt: '17:00', open: [6, 0, 1, 4], special: { 4: { opensAt: '10:00', closesAt: '14:00' } } });
    expect(toDays(week)).toEqual(days);
  });

  it('sends nothing for a closed day, even when it had its own hours', () => {
    const week = toWeek([day(6), day(0), day(4, '10:00', '14:00')]);
    expect(toDays({ ...week, open: [6, 0] })).toEqual([day(6), day(0)]);
    expect(toDays(toWeek([]))).toEqual([]);
  });

  it('writes days next to each other as a range, from Saturday', () => {
    expect(summary([0, 1, 2, 3, 4, 6].map((d) => day(d)))).toEqual([{ opensAt: '09:00', closesAt: '17:00', days: [[6, 4]] }]);
    expect(summary([day(6), day(0), day(3), day(5, '14:00', '18:00')])).toEqual([
      { opensAt: '09:00', closesAt: '17:00', days: [[6], [0], [3]] },
      { opensAt: '14:00', closesAt: '18:00', days: [[5]] },
    ]);
  });
});
