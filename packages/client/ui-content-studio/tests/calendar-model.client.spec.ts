import { describe, expect, it } from 'vitest'
import type { ScheduleItem } from '@deepseek-ai/dsh-content-schedule/types'
import {
  SCHEDULE_STATUS_CYCLE,
  buildMonth,
  bucketItems,
  daysInMonth,
  itemInput,
  itemMovedTo,
  itemWithStatus,
  monthOf,
  nextDue,
  nextStatus,
  outsideMonth,
  overdueItems,
  publishedStreak,
  shiftMonth,
  todayWireDate,
  wireDate,
} from '../src/client/calendar-model.ts'

/** One stored calendar item with every field overridable. */
function item(overrides: Partial<ScheduleItem> = {}): ScheduleItem {
  return {
    id: 's-1' as ScheduleItem['id'],
    title: '一篇稿子',
    date: '2026-03-10',
    time: null,
    platform: null,
    status: 'scheduled',
    kind: 'content',
    topic: null,
    url: null,
    ...overrides,
  }
}

describe('wire dates', () => {
  it('zero-pads a composed date', () => {
    expect(wireDate(2026, 3, 7)).toBe('2026-03-07')
    expect(wireDate(2026, 12, 31)).toBe('2026-12-31')
  })

  it('reads today from a supplied clock', () => {
    expect(todayWireDate(new Date(2026, 0, 5))).toBe('2026-01-05')
  })

  it('takes the month key off a date', () => {
    expect(monthOf('2026-03-10')).toBe('2026-03')
  })
})

describe('shiftMonth', () => {
  it('walks forward and back inside one year', () => {
    expect(shiftMonth('2026-03', 1)).toBe('2026-04')
    expect(shiftMonth('2026-03', -1)).toBe('2026-02')
  })

  it('crosses a year boundary in both directions', () => {
    expect(shiftMonth('2025-12', 1)).toBe('2026-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
  })

  it('skips whole years', () => {
    expect(shiftMonth('2026-01', 13)).toBe('2027-02')
  })
})

describe('daysInMonth', () => {
  it('counts 28, 30, and 31', () => {
    expect(daysInMonth('2026-02')).toBe(28)
    expect(daysInMonth('2026-04')).toBe(30)
    expect(daysInMonth('2026-03')).toBe(31)
  })

  it('counts a leap February', () => {
    expect(daysInMonth('2028-02')).toBe(29)
  })
})

describe('bucketItems', () => {
  it('groups by date and orders each day by time then title', () => {
    const byDate = bucketItems([
      item({ id: 'a' as ScheduleItem['id'], date: '2026-03-10', time: '18:00', title: '晚' }),
      item({ id: 'b' as ScheduleItem['id'], date: '2026-03-10', time: '09:00', title: '早' }),
      item({ id: 'c' as ScheduleItem['id'], date: '2026-03-10', title: '无时间' }),
      item({ id: 'd' as ScheduleItem['id'], date: '2026-03-11', title: '次日' }),
    ])
    expect([...(byDate.get('2026-03-10') ?? [])].map(entry => entry.title)).toEqual(['早', '晚', '无时间'])
    expect(byDate.get('2026-03-11')).toHaveLength(1)
  })

  it('breaks a same-time tie by title', () => {
    const byDate = bucketItems([
      item({ id: 'a' as ScheduleItem['id'], time: '09:00', title: '乙' }),
      item({ id: 'b' as ScheduleItem['id'], time: '09:00', title: '甲' }),
    ])
    expect([...(byDate.get('2026-03-10') ?? [])].map(entry => entry.title)).toEqual(['甲', '乙'])
  })

  it('orders a later time after an earlier one given in reverse', () => {
    const byDate = bucketItems([
      item({ id: 'a' as ScheduleItem['id'], time: '21:00' }),
      item({ id: 'b' as ScheduleItem['id'], time: '07:00' }),
    ])
    expect([...(byDate.get('2026-03-10') ?? [])].map(entry => entry.id)).toEqual(['b', 'a'])
  })

  it('groups two untimed entries without treating them as equal times', () => {
    const byDate = bucketItems([
      item({ id: 'a' as ScheduleItem['id'], time: null, title: '乙' }),
      item({ id: 'b' as ScheduleItem['id'], time: null, title: '甲' }),
    ])
    expect([...(byDate.get('2026-03-10') ?? [])].map(entry => entry.title)).toEqual(['甲', '乙'])
  })

  it('returns an empty map for no items', () => {
    expect(bucketItems([]).size).toBe(0)
  })
})

describe('buildMonth', () => {
  it('pads the grid with adjacent-month days so every row is a full week', () => {
    // 2026-03-01 is a Sunday, so the first week borrows six February days.
    const grid = buildMonth('2026-03', [], '2026-03-10')
    expect(grid.weeks.every(week => week.length === 7)).toBe(true)
    expect(grid.weeks[0]?.[0]?.date).toBe('2026-02-23')
    expect(grid.weeks[0]?.[6]?.date).toBe('2026-03-01')
    const flat = grid.weeks.flat()
    expect(flat.filter(cell => cell.inMonth)).toHaveLength(31)
    expect(flat[6]?.today).toBe(false)
    expect(flat.find(cell => cell.date === '2026-03-10')?.today).toBe(true)
  })

  it('adds no trailing week when the month ends on Sunday', () => {
    // 2026-05-31 is a Sunday, so the final row is complete on its own.
    const grid = buildMonth('2026-05', [], '2026-05-01')
    expect(grid.weeks.at(-1)?.at(-1)?.date).toBe('2026-05-31')
    expect(grid.weeks.flat().filter(cell => cell.inMonth)).toHaveLength(31)
  })

  it('carries the per-date buckets covering the rendered weeks', () => {
    const grid = buildMonth('2026-03', [item({ date: '2026-02-25' }), item({ date: '2026-03-10' })], '2026-03-10')
    expect(grid.byDate.get('2026-02-25')).toHaveLength(1)
    expect(grid.byDate.get('2026-03-10')).toHaveLength(1)
  })
})

describe('nextDue', () => {
  it('picks the earliest unpublished entry', () => {
    expect(nextDue([
      item({ id: 'a' as ScheduleItem['id'], date: '2026-03-20' }),
      item({ id: 'b' as ScheduleItem['id'], date: '2026-03-10' }),
      item({ id: 'c' as ScheduleItem['id'], date: '2026-03-01', status: 'published' }),
    ])?.id).toBe('b')
  })

  it('breaks a same-day tie by time, treating an unset time as last', () => {
    expect(nextDue([
      item({ id: 'a' as ScheduleItem['id'], time: null }),
      item({ id: 'b' as ScheduleItem['id'], time: '08:00' }),
    ])?.id).toBe('b')
  })

  it('keeps the current pick when a later entry on the same day comes after it', () => {
    expect(nextDue([
      item({ id: 'a' as ScheduleItem['id'], time: '08:00' }),
      item({ id: 'b' as ScheduleItem['id'], time: '10:00' }),
    ])?.id).toBe('a')
  })

  it('treats an unset time as later than a stated one on the same day', () => {
    expect(nextDue([
      item({ id: 'a' as ScheduleItem['id'], time: null }),
      item({ id: 'b' as ScheduleItem['id'], time: '10:00' }),
    ])?.id).toBe('b')
  })

  it('keeps a timed entry ahead of an untimed one that comes after it', () => {
    expect(nextDue([
      item({ id: 'a' as ScheduleItem['id'], time: '10:00' }),
      item({ id: 'b' as ScheduleItem['id'], time: null }),
    ])?.id).toBe('a')
  })

  it('returns null when everything is published or the list is empty', () => {
    expect(nextDue([item({ status: 'published' })])).toBeNull()
    expect(nextDue([])).toBeNull()
  })
})

describe('overdueItems', () => {
  it('returns unpublished entries dated before today, in date order', () => {
    const result = overdueItems([
      item({ id: 'a' as ScheduleItem['id'], date: '2026-03-12' }),
      item({ id: 'b' as ScheduleItem['id'], date: '2026-03-01' }),
      item({ id: 'c' as ScheduleItem['id'], date: '2026-03-05', status: 'published' }),
      item({ id: 'd' as ScheduleItem['id'], date: '2026-03-09' }),
    ], '2026-03-10')
    expect(result.map(entry => entry.id)).toEqual(['b', 'd'])
  })

  it('is empty when nothing predates today', () => {
    expect(overdueItems([item({ date: '2026-03-10' })], '2026-03-10')).toEqual([])
  })
})

describe('publishedStreak', () => {
  it('counts consecutive published days ending today', () => {
    expect(publishedStreak([
      item({ id: 'a' as ScheduleItem['id'], date: '2026-03-10', status: 'published' }),
      item({ id: 'b' as ScheduleItem['id'], date: '2026-03-09', status: 'published' }),
      item({ id: 'c' as ScheduleItem['id'], date: '2026-03-08', status: 'published' }),
      item({ id: 'd' as ScheduleItem['id'], date: '2026-03-06', status: 'published' }),
    ], '2026-03-10')).toBe(3)
  })

  it('is zero when today has no published entry', () => {
    expect(publishedStreak([item({ date: '2026-03-09', status: 'published' })], '2026-03-10')).toBe(0)
  })

  it('crosses a month boundary', () => {
    expect(publishedStreak([
      item({ id: 'a' as ScheduleItem['id'], date: '2026-03-01', status: 'published' }),
      item({ id: 'b' as ScheduleItem['id'], date: '2026-02-28', status: 'published' }),
    ], '2026-03-01')).toBe(2)
  })

  it('counts one day twice when two items share it', () => {
    expect(publishedStreak([
      item({ id: 'a' as ScheduleItem['id'], date: '2026-03-10', status: 'published' }),
      item({ id: 'b' as ScheduleItem['id'], date: '2026-03-10', status: 'published' }),
    ], '2026-03-10')).toBe(1)
  })
})

describe('item upsert inputs', () => {
  it('carries every stored field', () => {
    const stored = item({ time: '09:00', platform: '小红书', topic: '选题一', url: 'https://example.com/x', kind: 'event' })
    expect(itemInput(stored)).toEqual({
      id: stored.id, title: stored.title, date: stored.date, time: '09:00', platform: '小红书',
      status: stored.status, kind: 'event', topic: '选题一', url: 'https://example.com/x',
    })
  })

  it('moves an item to a new date without dropping the rest', () => {
    const moved = itemMovedTo(item({ time: '09:00', platform: '抖音' }), '2026-04-01')
    expect(moved.date).toBe('2026-04-01')
    expect(moved.time).toBe('09:00')
    expect(moved.platform).toBe('抖音')
  })

  it('rewrites the status without dropping the rest', () => {
    expect(itemWithStatus(item({ date: '2026-03-10' }), 'published')).toMatchObject({
      date: '2026-03-10', status: 'published',
    })
  })
})

describe('nextStatus', () => {
  it('advances through the cycle and wraps at the end', () => {
    expect(nextStatus('idea')).toBe('draft')
    expect(nextStatus('draft')).toBe('scheduled')
    expect(nextStatus('scheduled')).toBe('published')
    expect(nextStatus('published')).toBe('idea')
  })

  it('keeps the declared cycle order', () => {
    expect(SCHEDULE_STATUS_CYCLE).toEqual(['idea', 'draft', 'scheduled', 'published'])
  })
})

describe('outsideMonth', () => {
  it('returns entries from other months in date order', () => {
    const result = outsideMonth([
      item({ id: 'a' as ScheduleItem['id'], date: '2026-04-02' }),
      item({ id: 'b' as ScheduleItem['id'], date: '2026-03-10' }),
      item({ id: 'c' as ScheduleItem['id'], date: '2026-02-20' }),
    ], '2026-03')
    expect(result.map(entry => entry.id)).toEqual(['c', 'a'])
  })

  it('is empty when every entry belongs to the month', () => {
    expect(outsideMonth([item({ date: '2026-03-31' })], '2026-03')).toEqual([])
  })
})
