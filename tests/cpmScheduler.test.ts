import { describe, expect, it } from 'vitest';
import { rescheduleTasksWithCPM } from '../src/scheduling/cpmScheduler';

describe('cpmScheduler', () => {
  it('线性依赖链：b 在 a 之后开始', () => {
    const base = new Date('2026-01-01T09:00:00');
    const t1 = {
      id: 'a',
      startDate: base,
      endDate: new Date(base.getTime() + 60 * 60_000),
      dependencies: [] as string[],
    };
    const t2 = {
      id: 'b',
      startDate: base,
      endDate: new Date(base.getTime() + 60 * 60_000),
      dependencies: ['a'],
    };
    const result = rescheduleTasksWithCPM([t1, t2], base);
    expect(result.projectDurationMinutes).toBe(120);
    expect(result.criticalPath).toEqual(['a', 'b']);
    const b = result.tasks.find((t) => t.id === 'b')!;
    expect(b.startDate.getTime()).toBe(base.getTime() + 60 * 60_000);
  });

  it('并行任务：工期取最长路径', () => {
    const base = new Date('2026-01-01T09:00:00');
    const t1 = {
      id: 'a',
      startDate: base,
      endDate: new Date(base.getTime() + 120 * 60_000),
      dependencies: [] as string[],
    };
    const t2 = {
      id: 'b',
      startDate: base,
      endDate: new Date(base.getTime() + 60 * 60_000),
      dependencies: [] as string[],
    };
    const result = rescheduleTasksWithCPM([t1, t2], base);
    expect(result.projectDurationMinutes).toBe(120);
    expect(result.criticalPath).toContain('a');
  });

  it('环依赖应抛错', () => {
    const base = new Date('2026-01-01T09:00:00');
    const t1 = {
      id: 'a',
      startDate: base,
      endDate: new Date(base.getTime() + 60 * 60_000),
      dependencies: ['b'],
    };
    const t2 = {
      id: 'b',
      startDate: base,
      endDate: new Date(base.getTime() + 60 * 60_000),
      dependencies: ['a'],
    };
    expect(() => rescheduleTasksWithCPM([t1, t2], base)).toThrow(/环/);
  });
});
