/**
 * The publication calendar view: a Monday-first month grid over the
 * `content-schedule` items, the selected day's panel with its note, and the
 * outside-month backlog column. Every write goes through the schedule Remote's
 * upsert, so the calendar file stays the single source of truth; drag-and-drop
 * and the status cycle only rewrite one field of a stored item. Geometry and
 * date math live in `calendar-model.ts`.
 */
import { useEffect, useRef, useState } from 'react'
import { clsx } from 'clsx'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type {
  CalendarNotesSnapshot, ContentScheduleSnapshot, ScheduleItemId, ScheduleItemInput, ScheduleItemStatus,
} from '@deepseek-ai/dsh-content-schedule/types'
import {
  SCHEDULE_STATUS_CYCLE, buildMonth, itemMovedTo, itemWithStatus, monthOf, nextDue, nextStatus,
  outsideMonth, overdueItems, publishedStreak, shiftMonth, todayWireDate,
} from './calendar-model.ts'
import css from './CalendarView.module.css'

/** Server face of the calendar: the schedule upsert plus its day-note sidecar. */
export interface CalendarGateway {
  list(): Promise<ContentScheduleSnapshot>
  put(input: ScheduleItemInput): Promise<ContentScheduleSnapshot>
  remove(id: ScheduleItemId): Promise<ContentScheduleSnapshot>
  getNotes(): Promise<CalendarNotesSnapshot>
  putNote(id: string, text: string): Promise<CalendarNotesSnapshot>
}

/** Injected face plus the locale seat. */
export type CalendarViewProps = {
  readonly calendar: CalendarGateway
} & PropsLocale<'content-studio'>

/** The weekday labels in Monday-first order, as locale keys. */
const WEEKDAY_KEYS = [
  'calendar.weekday.mon', 'calendar.weekday.tue', 'calendar.weekday.wed', 'calendar.weekday.thu',
  'calendar.weekday.fri', 'calendar.weekday.sat', 'calendar.weekday.sun',
] as const

/** Pills one cell renders before it collapses the rest into a counter. */
const CELL_PILL_LIMIT = 3

/**
 * The status pill's modifier class.
 * @param status - the stored status.
 * @returns the class name, or an empty string for the neutral states.
 */
function pillClass(status: ScheduleItemStatus): string {
  if (status === 'scheduled') return css.pillScheduled ?? ''
  if (status === 'published') return css.pillPublished ?? ''
  return ''
}

/**
 * Render the publication calendar.
 * @param props - the calendar gateway and the locale seat.
 * @returns the view element tree.
 */
export function CalendarView({ calendar, t }: CalendarViewProps) {
  const [snapshot, setSnapshot] = useState<ContentScheduleSnapshot | null>(null)
  const [notes, setNotes] = useState<CalendarNotesSnapshot | null>(null)
  const [month, setMonth] = useState(() => monthOf(todayWireDate()))
  const [selected, setSelected] = useState<string | null>(null)
  const [noteDraft, setNoteDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [dragOver, setDragOver] = useState<string | null>(null)
  const draggingRef = useRef<string | null>(null)
  const today = todayWireDate()

  /** Report one failed write through the view's single error line. */
  const reportFailure = (cause: unknown): void => {
    setError(t('calendar.error.save').replace('{detail}', cause instanceof Error ? cause.message : String(cause)))
  }

  /** Read both faces; a failure keeps the previous state visible beside the error. */
  const reload = async (): Promise<void> => {
    try {
      const [next, nextNotes] = await Promise.all([calendar.list(), calendar.getNotes()])
      setSnapshot(next)
      setNotes(nextNotes)
      setError(null)
    } catch (cause) {
      setError(t('calendar.error.load').replace('{detail}', cause instanceof Error ? cause.message : String(cause)))
    }
  }

  // The calendar is one Remote read per mount; every later refresh is explicit.
  useEffect(() => { void reload() }, [])

  /** Persist one upsert and adopt the returned snapshot. */
  const upsert = async (input: ScheduleItemInput): Promise<void> => {
    setBusy(true)
    try {
      setSnapshot(await calendar.put(input))
      setError(null)
    } catch (cause) {
      reportFailure(cause)
    } finally {
      setBusy(false)
    }
  }

  /** Delete one item and adopt the returned snapshot. */
  const removeItem = async (id: ScheduleItemId): Promise<void> => {
    setBusy(true)
    try {
      setSnapshot(await calendar.remove(id))
      setError(null)
    } catch (cause) {
      reportFailure(cause)
    } finally {
      setBusy(false)
    }
  }

  /** Save the selected day's note; an empty draft clears the entry. */
  const saveNote = async (): Promise<void> => {
    if (selected === null) return
    setBusy(true)
    try {
      setNotes(await calendar.putNote(selected, noteDraft))
      setError(null)
    } catch (cause) {
      reportFailure(cause)
    } finally {
      setBusy(false)
    }
  }

  const items = snapshot?.items ?? []
  const grid = buildMonth(month, items, today)
  const backlog = outsideMonth(items, month)
  const due = nextDue(items)
  const overdue = overdueItems(items, today)
  const streak = publishedStreak(items, today)
  const dayItems = selected === null ? [] : grid.byDate.get(selected) ?? []
  const dayNote = selected === null ? undefined : notes?.notes[selected]

  /** Adopt the day's stored note into the draft when the selection changes. */
  const selectDay = (date: string): void => {
    setSelected(date)
    setNoteDraft(notes?.notes[date]?.text ?? '')
  }

  /** Drop one dragged item onto a day; a same-day drop is a no-op. */
  const dropOn = async (date: string): Promise<void> => {
    const id = draggingRef.current
    draggingRef.current = null
    setDragOver(null)
    if (id === null) return
    const item = items.find(candidate => candidate.id === id)
    if (item === undefined || item.date === date) return
    await upsert(itemMovedTo(item, date))
  }

  return (
    <div className={css.view}>
      <div className={css.head}>
        <div>
          <h2 className={css.title}>{t('calendar.title')}</h2>
          <p className={css.hint}>{t('calendar.hint')}</p>
        </div>
        <div className={css.headActions}>
          <button type="button" onClick={() => { setMonth(monthOf(today)) }}>{t('calendar.today')}</button>
          <button type="button" disabled={busy} onClick={() => { void reload() }}>{t('calendar.refresh')}</button>
        </div>
      </div>

      <div className={css.monthNav}>
        <button type="button" aria-label={t('calendar.prevMonth')} onClick={() => { setMonth(current => shiftMonth(current, -1)) }}>←</button>
        <span className={css.monthLabel}>{month}</span>
        <button type="button" aria-label={t('calendar.nextMonth')} onClick={() => { setMonth(current => shiftMonth(current, 1)) }}>→</button>
        <span className={css.statRow}>
          <span>{t('calendar.stat.nextDue')}<span className={css.statStrong}>{due === null ? t('calendar.stat.none') : `${due.date} ${due.title}`}</span></span>
          <span>{t('calendar.stat.streak')}<span className={css.statStrong}>{t('calendar.stat.streakValue').replace('{n}', String(streak))}</span></span>
          <span>{t('calendar.stat.overdue')}<span className={css.statStrong}>{String(overdue.length)}</span></span>
        </span>
      </div>

      {error !== null && <p className={css.empty} role="alert">{error}</p>}
      {snapshot === null && <p className={css.empty}>{t('calendar.loading')}</p>}

      {snapshot !== null && (
        <div className={css.body}>
          <div className={css.grid}>
            <div className={css.weekdayRow}>
              {WEEKDAY_KEYS.map(key => <div key={key} className={css.weekday}>{t(key)}</div>)}
            </div>
            {grid.weeks.map((week, index) => (
              <div key={index} className={css.week}>
                {week.map((day) => {
                  const cellItems = grid.byDate.get(day.date) ?? []
                  return (
                    <button
                      key={day.date}
                      type="button"
                      className={clsx(
                        css.cell,
                        !day.inMonth && css.cellOutside,
                        day.today && css.cellToday,
                        day.date === selected && css.cellSelected,
                        dragOver === day.date && css.cellDrop,
                      )}
                      onClick={() => { selectDay(day.date) }}
                      onDragOver={(event) => { event.preventDefault(); setDragOver(day.date) }}
                      onDragLeave={() => { setDragOver(current => current === day.date ? null : current) }}
                      onDrop={() => { void dropOn(day.date) }}
                    >
                      <span className={css.cellDay}>{day.day}</span>
                      {cellItems.slice(0, CELL_PILL_LIMIT).map(item => (
                        <span key={item.id} className={clsx(css.pill, pillClass(item.status))}>{item.title}</span>
                      ))}
                      {cellItems.length > CELL_PILL_LIMIT && (
                        <span className={css.more}>{t('calendar.more').replace('{n}', String(cellItems.length - CELL_PILL_LIMIT))}</span>
                      )}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>

          <div className={css.side}>
            <div className={css.panel}>
              <div className={css.panelTitle}>
                <span>{selected === null ? t('calendar.day.none') : selected}</span>
                {selected !== null && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void upsert({ title: t('calendar.day.newTitle'), date: selected, time: null, platform: null, status: 'idea', kind: 'content', topic: null, url: null })
                    }}
                  >
                    {t('calendar.day.add')}
                  </button>
                )}
              </div>
              {selected !== null && dayItems.length === 0 && <p className={css.empty}>{t('calendar.day.empty')}</p>}
              {dayItems.map(item => (
                <div key={item.id} className={css.item} draggable onDragStart={() => { draggingRef.current = item.id }}>
                  <span className={css.itemTitle}>{item.title}</span>
                  <span className={css.itemMeta}>
                    {t(`status.${item.status}` as const)}
                    {item.time === null ? '' : ` · ${item.time}`}
                    {item.platform === null ? '' : ` · ${item.platform}`}
                  </span>
                  <span className={css.itemActions}>
                    <button type="button" disabled={busy} onClick={() => { void upsert(itemWithStatus(item, nextStatus(item.status))) }}>
                      {t('calendar.day.advance').replace('{status}', t(`status.${nextStatus(item.status)}` as const))}
                    </button>
                    <button type="button" disabled={busy} onClick={() => { void removeItem(item.id) }}>
                      {t('calendar.day.remove')}
                    </button>
                  </span>
                </div>
              ))}
              {selected !== null && (
                <>
                  <textarea
                    className={css.noteInput}
                    rows={3}
                    value={noteDraft}
                    aria-label={t('calendar.day.note.label')}
                    placeholder={t('calendar.day.note.placeholder')}
                    onChange={(event) => { setNoteDraft(event.target.value) }}
                  />
                  <span className={css.dayActions}>
                    <button type="button" disabled={busy} onClick={() => { void saveNote() }}>{t('calendar.day.note.save')}</button>
                    {dayNote !== undefined && (
                      <span className={css.itemMeta}>{t('calendar.day.note.updatedAt').replace('{at}', dayNote.updatedAt.slice(0, 16).replace('T', ' '))}</span>
                    )}
                  </span>
                </>
              )}
            </div>

            <div className={css.panel}>
              <div className={css.panelTitle}>
                <span>{t('calendar.backlog.title')}</span>
                <span className={css.itemMeta}>{String(backlog.length)}</span>
              </div>
              {backlog.length === 0 && <p className={css.empty}>{t('calendar.backlog.empty')}</p>}
              <div className={css.backlogList}>
                {backlog.map(item => (
                  <div key={item.id} className={css.item} draggable onDragStart={() => { draggingRef.current = item.id }}>
                    <span className={css.itemTitle}>{item.title}</span>
                    <span className={css.itemMeta}>{item.date} · {t(`status.${item.status}` as const)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className={css.panel}>
              <div className={css.panelTitle}><span>{t('calendar.overdue.title')}</span></div>
              {overdue.length === 0 && <p className={css.empty}>{t('calendar.overdue.empty')}</p>}
              {overdue.map(item => (
                <div key={item.id} className={css.item}>
                  <span className={css.itemTitle}>{item.title}</span>
                  <span className={css.itemMeta}>{item.date} · {t(`status.${item.status}` as const)}</span>
                  <span className={css.itemActions}>
                    <button type="button" disabled={busy} onClick={() => { void upsert(itemMovedTo(item, today)) }}>
                      {t('calendar.overdue.moveToday')}
                    </button>
                  </span>
                </div>
              ))}
            </div>

            <div className={css.panel}>
              <div className={css.panelTitle}><span>{t('calendar.status.title')}</span></div>
              <span className={css.itemMeta}>{SCHEDULE_STATUS_CYCLE.map(status => t(`status.${status}` as const)).join(' → ')}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
