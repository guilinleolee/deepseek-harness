/**
 * The publication calendar's pure model: month grid arithmetic, day buckets,
 * the next-due lookup, and the status cycle the day panel offers. Geometry
 * and date math live here so the view only orchestrates selection and the
 * Remote writes; `content-schedule` owns the stored items.
 *
 * Every function takes wire dates (`YYYY-MM-DD`) and reads them in local time,
 * matching how the topic bank's plan windows already compare dates.
 */

import type { ScheduleItem, ScheduleItemInput, ScheduleItemStatus } from '@deepseek-ai/dsh-content-schedule/types'

/** First day of the week in the grid: Monday, matching the topic bank's week window. */
const WEEK_START_DAY = 1

/** Days one grid week holds. */
const DAYS_PER_WEEK = 7

/** The status cycle the day panel advances through. */
export const SCHEDULE_STATUS_CYCLE: readonly ScheduleItemStatus[] = ['idea', 'draft', 'scheduled', 'published']

/** One cell of the month grid. */
export interface CalendarDay {
  /** The cell's wire date. */
  readonly date: string
  /** The day-of-month number the cell prints. */
  readonly day: number
  /** False for the leading and trailing days borrowed from the adjacent months. */
  readonly inMonth: boolean
  /** Whether the cell is today, for the highlight. */
  readonly today: boolean
}

/** One rendered month: its grid rows and the items bucketed per date. */
export interface CalendarMonth {
  /** The month's wire key, `YYYY-MM`. */
  readonly month: string
  /** Whole weeks, Monday-first; the first and last hold adjacent-month days. */
  readonly weeks: readonly (readonly CalendarDay[])[]
  /** Items per wire date; every multi-item day keeps its time order. */
  readonly byDate: ReadonlyMap<string, readonly ScheduleItem[]>
}

/**
 * Split a wire date into its parts.
 * @param date - the wire date, `YYYY-MM-DD`.
 * @returns year and 1-12 month.
 */
function yearMonthOf(date: string): { year: number; month: number } {
  const [year, month] = date.split('-').map(Number) as [number, number]
  return { year, month }
}

/**
 * Compose a wire date from local year/month(1-12)/day.
 * @param year - calendar year.
 * @param month - calendar month, 1-12.
 * @param day - calendar day.
 * @returns the zero-padded `YYYY-MM-DD` date.
 */
export function wireDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/**
 * Today's local date.
 * @returns the zero-padded `YYYY-MM-DD` date.
 * @param now - the current time.
 */
export function todayWireDate(now: Date = new Date()): string {
  return wireDate(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

/**
 * The month key one wire date belongs to.
 * @param date - the wire date, `YYYY-MM-DD`.
 * @returns the `YYYY-MM` key.
 */
export function monthOf(date: string): string {
  return date.slice(0, 7)
}

/**
 * Move a month key by a whole number of months.
 * @param month - the `YYYY-MM` key.
 * @param delta - months to add; negative moves back.
 * @returns the shifted `YYYY-MM` key.
 */
export function shiftMonth(month: string, delta: number): string {
  const { year, month: monthNumber } = yearMonthOf(`${month}-01`)
  const shifted = new Date(year, monthNumber - 1 + delta, 1)
  return wireDate(shifted.getFullYear(), shifted.getMonth() + 1, 1).slice(0, 7)
}

/**
 * Days in one calendar month.
 * @param month - the `YYYY-MM` key.
 * @returns the month's length, 28-31.
 */
export function daysInMonth(month: string): number {
  const { year, month: monthNumber } = yearMonthOf(`${month}-01`)
  return new Date(year, monthNumber, 0).getDate()
}

/**
 * The Monday-first weekday index of one wire date.
 * @param date - the wire date, `YYYY-MM-DD`.
 * @returns 0 for Monday through 6 for Sunday.
 */
function weekdayIndex(date: string): number {
  const { year, month } = yearMonthOf(date)
  const day = Number(date.slice(8, 10))
  return (new Date(year, month - 1, day).getDay() + DAYS_PER_WEEK - WEEK_START_DAY) % DAYS_PER_WEEK
}

/**
 * Order two wire dates ascending.
 * @param left - one wire date.
 * @param right - the other wire date.
 * @returns a negative, zero, or positive number for the sort.
 */
function byDate(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}

/**
 * Bucket items by their wire date, keeping each day's time order.
 * @param items - the stored calendar items, any order.
 * @returns date → items, each day ordered by time then title.
 */
export function bucketItems(items: readonly ScheduleItem[]): ReadonlyMap<string, readonly ScheduleItem[]> {
  const ordered = [...items].sort((left, right) => {
    const byDay = byDate(left.date, right.date)
    if (byDay !== 0) return byDay
    // An unset time sorts after every stated time, so a day's timed entries
    // come first and the day's loose notes trail them.
    const leftTime = left.time ?? '99:99'
    const rightTime = right.time ?? '99:99'
    if (leftTime !== rightTime) return leftTime < rightTime ? -1 : 1
    return left.title.localeCompare(right.title)
  })
  const byDateMap = new Map<string, ScheduleItem[]>()
  for (const item of ordered) {
    const day = byDateMap.get(item.date)
    if (day === undefined) byDateMap.set(item.date, [item])
    else day.push(item)
  }
  return byDateMap
}

/**
 * Build one month's grid, padded to whole weeks with the adjacent months' days.
 * @param month - the `YYYY-MM` key.
 * @param items - the stored calendar items.
 * @param today - today's wire date, for the cell highlight.
 * @returns the weeks and the per-date buckets covering them.
 */
export function buildMonth(
  month: string,
  items: readonly ScheduleItem[],
  today: string,
): CalendarMonth {
  const byDate = bucketItems(items)
  const { year, month: monthNumber } = yearMonthOf(`${month}-01`)
  const length = daysInMonth(month)
  const lead = weekdayIndex(wireDate(year, monthNumber, 1))
  const cells: CalendarDay[] = []
  // Leading days come from the previous month so the first row starts Monday.
  for (let offset = lead; offset > 0; offset -= 1) {
    const day = new Date(year, monthNumber - 1, 1 - offset)
    const date = wireDate(day.getFullYear(), day.getMonth() + 1, day.getDate())
    cells.push({ date, day: day.getDate(), inMonth: false, today: date === today })
  }
  for (let day = 1; day <= length; day += 1) {
    const date = wireDate(year, monthNumber, day)
    cells.push({ date, day, inMonth: true, today: date === today })
  }
  // Trailing days pad the last row; a month that ends on Sunday gets none.
  for (let trailing = 1; cells.length % DAYS_PER_WEEK !== 0; trailing += 1) {
    const day = new Date(year, monthNumber - 1, length + trailing)
    const date = wireDate(day.getFullYear(), day.getMonth() + 1, day.getDate())
    cells.push({ date, day: day.getDate(), inMonth: false, today: date === today })
  }
  const weeks: CalendarDay[][] = []
  for (let index = 0; index < cells.length; index += DAYS_PER_WEEK) {
    weeks.push(cells.slice(index, index + DAYS_PER_WEEK))
  }
  return { month, weeks, byDate }
}

/**
 * The next item to publish: the earliest dated entry not yet published. An
 * overdue entry still counts, because the calendar never drops unpublished work.
 * @param items - the stored calendar items.
 * @returns the next item, or null when every entry is published or absent.
 */
export function nextDue(items: readonly ScheduleItem[]): ScheduleItem | null {
  let best: ScheduleItem | null = null
  for (const item of items) {
    if (item.status === 'published') continue
    if (best === null) {
      best = item
      continue
    }
    const byDay = byDate(item.date, best.date)
    if (byDay < 0) {
      best = item
      continue
    }
    if (byDay === 0 && (item.time ?? '99:99') < (best.time ?? '99:99')) best = item
  }
  return best
}

/**
 * Items past their date that were never published.
 * @param items - the stored calendar items.
 * @param today - today's wire date.
 * @returns the overdue items in date order.
 */
export function overdueItems(items: readonly ScheduleItem[], today: string): readonly ScheduleItem[] {
  return items
    .filter(item => item.status !== 'published' && item.date < today)
    .sort((left, right) => byDate(left.date, right.date))
}

/**
 * Consecutive days ending today that each carry one published item.
 * @param items - the stored calendar items.
 * @param today - today's wire date.
 * @returns the streak length; 0 when today itself has no published item.
 */
export function publishedStreak(items: readonly ScheduleItem[], today: string): number {
  const published = new Set(items.filter(item => item.status === 'published').map(item => item.date))
  const { year, month } = yearMonthOf(today)
  const day = Number(today.slice(8, 10))
  let streak = 0
  for (let back = 0; ; back += 1) {
    const cursor = new Date(year, month - 1, day - back)
    const date = wireDate(cursor.getFullYear(), cursor.getMonth() + 1, cursor.getDate())
    if (!published.has(date)) break
    streak += 1
  }
  return streak
}

/**
 * Upsert input carrying every stored field, so a single-field change (a move,
 * a status step) never drops the rest.
 * @param item - the stored item.
 * @returns the upsert input.
 */
export function itemInput(item: ScheduleItem): ScheduleItemInput {
  return {
    id: item.id,
    title: item.title,
    date: item.date,
    time: item.time,
    platform: item.platform,
    status: item.status,
    kind: item.kind,
    topic: item.topic,
    url: item.url,
  }
}

/**
 * Move one item to a different day, keeping every other field.
 * @param item - the stored item.
 * @param date - the destination wire date.
 * @returns the upsert input the schedule Remote accepts.
 */
export function itemMovedTo(item: ScheduleItem, date: string): ScheduleItemInput {
  return { ...itemInput(item), date }
}

/**
 * Rewrite one item's status, keeping every other field.
 * @param item - the stored item.
 * @param status - the status to store.
 * @returns the upsert input the schedule Remote accepts.
 */
export function itemWithStatus(item: ScheduleItem, status: ScheduleItemStatus): ScheduleItemInput {
  return { ...itemInput(item), status }
}

/**
 * The status one cycle step after the given one.
 * @param status - the current status.
 * @returns the next status; `published` wraps back to `idea`.
 */
export function nextStatus(status: ScheduleItemStatus): ScheduleItemStatus {
  const index = SCHEDULE_STATUS_CYCLE.indexOf(status)
  return SCHEDULE_STATUS_CYCLE[(index + 1) % SCHEDULE_STATUS_CYCLE.length] as ScheduleItemStatus
}

/**
 * Unscheduled items that could be dragged onto a day: every stored entry whose
 * date is outside the rendered month.
 * @param items - the stored calendar items.
 * @param month - the `YYYY-MM` key being rendered.
 * @returns the outside entries in date order.
 */
export function outsideMonth(items: readonly ScheduleItem[], month: string): readonly ScheduleItem[] {
  return items
    .filter(item => monthOf(item.date) !== month)
    .sort((left, right) => byDate(left.date, right.date))
}
