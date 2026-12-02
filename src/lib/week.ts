// Weekly plan + streak maths. Pure functions (no store, no React) so they can be
// unit-tested with `node --test`. Only type imports from the app.
import type { CompletedSession } from '../types/workout'

export const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type DayKey = (typeof DAY_KEYS)[number]
export const REST = '__rest__'

const DAY_MS = 86_400_000

/** Local midnight of the Monday that starts the week containing `ts`. */
export function weekStart(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  const dow = d.getDay() // 0 = Sunday
  d.setDate(d.getDate() - (dow === 0 ? 6 : dow - 1))
  return d.getTime()
}

/** Local midnight of the day containing `ts`. */
export function dayStart(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Local midnight of the i-th day (0 = Monday) of the week starting at `monday`. DST-safe. */
export function dayOfWeek(monday: number, i: number): number {
  const d = new Date(monday)
  d.setDate(d.getDate() + i)
  return d.getTime()
}

/** Days with a workout assigned (rest days and unassigned days excluded). */
export function plannedDays(schedule: Record<string, string>): DayKey[] {
  return DAY_KEYS.filter((k) => !!schedule[k] && schedule[k] !== REST)
}

/** Workouts needed for a week to count: one fewer than planned, at least 1. */
export function weekThreshold(planned: number): number {
  return Math.max(1, planned - 1)
}

/** Set of local day-start timestamps that have at least one session. */
export function sessionDays(sessions: Pick<CompletedSession, 'date'>[]): Set<number> {
  return new Set(sessions.map((s) => dayStart(s.date)))
}

export type DayStatus = 'done' | 'missed' | 'today' | 'pending' | 'rest' | 'free'

export interface WeekDay {
  key: DayKey
  date: number           // local midnight
  status: DayStatus
  workoutId?: string     // assigned workout, if any
  isToday: boolean
  done: boolean
}

/**
 * Status of each day of the week containing `today`.
 * - done: any session that day (planned or not, rest days included)
 * - missed: past planned day without a session
 * - today: today, planned or free, not done yet (a rest day stays 'rest')
 * - pending: future planned day
 * - rest: rest day without a session
 * - free: nothing planned and nothing done
 */
export function weekDays(sessions: Pick<CompletedSession, 'date'>[], schedule: Record<string, string>, today: number, days = sessionDays(sessions)): WeekDay[] {
  const monday = weekStart(today)
  const todayStart = dayStart(today)
  return DAY_KEYS.map((key, i) => {
    const date = dayOfWeek(monday, i)
    const assigned = schedule[key]
    const isRest = assigned === REST
    const workoutId = assigned && !isRest ? assigned : undefined
    const done = days.has(date)
    const isToday = date === todayStart
    let status: DayStatus
    if (done) status = 'done'
    else if (isRest) status = 'rest'
    else if (isToday) status = 'today'
    else if (!workoutId) status = 'free'
    else status = date < todayStart ? 'missed' : 'pending'
    return { key, date, status, workoutId, isToday, done }
  })
}

export interface WeekProgress {
  planned: number   // days with a workout assigned
  done: number      // planned days with at least one session
  threshold: number // done needed for the week to count
  missed: number    // past planned days without a session
  left: number      // planned days from today on, not done yet
}

/** Progress for the week containing `today`. Only planned days count; rest and unplanned days don't. */
export function weekProgress(sessions: Pick<CompletedSession, 'date'>[], schedule: Record<string, string>, today: number, days = sessionDays(sessions)): WeekProgress {
  const list = weekDays(sessions, schedule, today, days)
  const planned = plannedDays(schedule).length
  return {
    planned,
    done: list.filter((d) => d.done && d.workoutId).length,
    threshold: weekThreshold(planned),
    missed: list.filter((d) => d.status === 'missed').length,
    left: list.filter((d) => !d.done && d.workoutId && d.date >= dayStart(today)).length,
  }
}

const isPlanned = (schedule: Record<string, string>, key: DayKey) => !!schedule[key] && schedule[key] !== REST

function weekMet(monday: number, schedule: Record<string, string>, days: Set<number>, threshold: number): boolean {
  const done = DAY_KEYS.filter((key, i) => isPlanned(schedule, key) && days.has(dayOfWeek(monday, i))).length
  return done >= threshold
}

/**
 * Consecutive Monday–Sunday weeks with at least `planned - 1` (min 1) planned
 * days done, where planned = days with a workout in the weekly schedule. The current
 * week counts once it's met; until then it neither counts nor breaks the streak
 * while it can still be met. Returns 0 when nothing is planned.
 */
export function computeWeeklyStreak(sessions: Pick<CompletedSession, 'date'>[], schedule: Record<string, string>, today: number): number {
  const planned = plannedDays(schedule).length
  if (planned === 0) return 0
  const threshold = weekThreshold(planned)
  const days = sessionDays(sessions)
  const monday = weekStart(today)

  let streak = 0
  if (weekMet(monday, schedule, days, threshold)) {
    streak = 1
  } else {
    // Still reachable? Planned days done + planned days left from today (today included if not done)
    const todayStart = dayStart(today)
    const reachable = DAY_KEYS.filter((key, i) => {
      const date = dayOfWeek(monday, i)
      return isPlanned(schedule, key) && (days.has(date) || date >= todayStart)
    }).length
    if (reachable < threshold) return 0
  }

  // Walk back through the previous weeks until one falls short
  const earliest = days.size ? Math.min(...days) : Infinity
  for (let w = 1; ; w++) {
    const d = new Date(monday)
    d.setDate(d.getDate() - 7 * w)
    const m = d.getTime()
    if (m + 7 * DAY_MS < earliest) break
    if (!weekMet(m, schedule, days, threshold)) break
    streak++
  }
  return streak
}

/** Longest run of completed weeks in the history (the current week only if already met). */
export function computeBestStreak(sessions: Pick<CompletedSession, 'date'>[], schedule: Record<string, string>, today: number): number {
  const planned = plannedDays(schedule).length
  if (planned === 0 || sessions.length === 0) return 0
  const threshold = weekThreshold(planned)
  const days = sessionDays(sessions)
  let best = 0, run = 0
  for (let m = weekStart(Math.min(...days)); m <= weekStart(today); ) {
    if (weekMet(m, schedule, days, threshold)) { run++; best = Math.max(best, run) }
    else if (m !== weekStart(today)) run = 0
    const d = new Date(m)
    d.setDate(d.getDate() + 7)
    m = d.getTime()
  }
  return best
}
