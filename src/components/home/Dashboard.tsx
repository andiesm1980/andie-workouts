'use client'

import { useMemo, useState } from 'react'
import type { CompletedSession, Workout } from '@/types/workout'
import { accentText, computeTotalTime, computeWarmupTime } from '@/lib/workoutUtils'
import { hasRepsExercises } from '@/lib/exerciseModel'
import {
  computeBestStreak, computeWeeklyStreak, dayOfWeek, dayStart, sessionDays,
  weekDays, weekProgress, weekStart, DAY_KEYS, REST, plannedDays, weekThreshold,
} from '@/lib/week'

const SURFACE = '#1b1b25'
const BAR = '#f0407a'
const DAY_ABBR: Record<string, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' }

function fmtHM(sec: number): { h: number; m: number } {
  const m = Math.round(sec / 60)
  return { h: Math.floor(m / 60), m: m % 60 }
}
function hm(sec: number): string {
  const { h, m } = fmtHM(sec)
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}
const shortDate = (ts: number) => new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

function addWeeks(monday: number, n: number): number {
  const d = new Date(monday)
  d.setDate(d.getDate() + 7 * n)
  return d.getTime()
}

function Card({ title, aside, children, className = '' }: { title: string; aside?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-3xl p-6 ${className}`} style={{ backgroundColor: SURFACE }}>
      <div className="flex items-baseline justify-between mb-4">
        <h2 className="text-white font-bold text-lg">{title}</h2>
        {aside && <span className="text-white/70 text-sm">{aside}</span>}
      </div>
      {children}
    </section>
  )
}

function Tile({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl p-5 flex flex-col" style={{ backgroundColor: SURFACE }}>
      <h2 className="text-white/85 font-semibold text-[15px]">{label}</h2>
      {children}
    </section>
  )
}

const Big = ({ value, unit }: { value: string | number; unit?: string }) => (
  <p className="mt-2 leading-none"><span className="text-white font-black tabular-nums" style={{ fontSize: 44 }}>{value}</span>{unit && <span className="text-white/70 font-bold text-2xl ml-1">{unit}</span>}</p>
)

interface Props {
  sessions: CompletedSession[]
  schedule: Record<string, string>
  workouts: Workout[]
  now: number
  onOpenWorkout: (id: string) => void
  onMarkDone: (workoutId: string) => void // workouts tracked outside the app
}

export function Dashboard({ sessions, schedule, workouts, now, onOpenWorkout, onMarkDone }: Props) {
  const [hoverBar, setHoverBar] = useState<number | null>(null)

  const data = useMemo(() => {
    const days = sessionDays(sessions)
    const monday = weekStart(now)
    const todayStart = dayStart(now)
    const inRange = (from: number, to: number) => sessions.filter((s) => s.date >= from && s.date < to)
    const secs = (list: CompletedSession[]) => list.reduce((t, s) => t + s.durationSeconds, 0)

    // Weeks: 8 for minutes, 12 for consistency (oldest first, current last)
    const weeks = Array.from({ length: 12 }, (_, i) => addWeeks(monday, i - 11))
    const minutes = weeks.slice(-8).map((m) => {
      const list = inRange(m, addWeeks(m, 1))
      return { monday: m, minutes: Math.round(secs(list) / 60), count: list.length }
    })

    const planned = plannedDays(schedule).length
    // Days before the first ever session are "no data", not missed
    const firstDay = days.size ? Math.min(...days) : todayStart
    const grid = DAY_KEYS.map((key, row) => weeks.map((m) => {
      const date = dayOfWeek(m, row)
      const done = days.has(date)
      const isPlanned = !!schedule[key] && schedule[key] !== REST
      const counts = isPlanned && date >= firstDay && (date < todayStart || done)
      return { date, done, counts, missed: !done && counts, rest: schedule[key] === REST, future: date > todayStart }
    }))
    const plannedPast = grid.flat().filter((c) => c.counts)
    const consistency = plannedPast.length ? Math.round(100 * plannedPast.filter((c) => c.done).length / plannedPast.length) : null

    const monthStart = new Date(now); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0)
    const month = inRange(monthStart.getTime(), Infinity)
    const byWorkout = [...month.reduce((m, s) => m.set(s.workoutId, [...(m.get(s.workoutId) ?? []), s]), new Map<string, CompletedSession[]>())]
      .map(([id, list]) => {
        const w = workouts.find((x) => x.id === id)
        return { id, name: w?.name ?? list[0].workoutName, color: w?.accentColor ?? '#f0407a', count: list.length }
      })
      .sort((a, b) => b.count - a.count)

    const thisWeek = secs(inRange(monday, Infinity))
    const prev4 = secs(inRange(addWeeks(monday, -4), monday)) / 4

    return {
      progress: weekProgress(sessions, schedule, now),
      week: weekDays(sessions, schedule, now),
      streak: computeWeeklyStreak(sessions, schedule, now),
      best: computeBestStreak(sessions, schedule, now),
      threshold: weekThreshold(planned), planned,
      thisWeek, prev4, minutes, grid, weeks, consistency,
      month, monthSecs: secs(month), byWorkout,
    }
  }, [sessions, schedule, workouts, now])

  const monthName = new Date(now).toLocaleDateString('en-US', { month: 'long' })
  const tw = fmtHM(data.thisWeek)
  const ms = fmtHM(data.monthSecs)
  const workoutOf = (id?: string) => workouts.find((w) => w.id === id)
  const estMin = (w: Workout) => Math.round((computeTotalTime(w) + computeWarmupTime(w)) / 60)

  // Minutes per week scale: one faint gridline at a round value near the middle
  const maxMin = Math.max(30, ...data.minutes.map((w) => w.minutes))
  const step = maxMin > 300 ? 120 : maxMin > 120 ? 60 : 30
  const top = Math.ceil(maxMin / step) * step
  const grid = Math.max(step, Math.round(top / 2 / step) * step)
  const maxIdx = data.minutes.reduce((best, w, i, arr) => (w.minutes > arr[best].minutes ? i : best), 0)
  const todayIdx = data.week.findIndex((d) => d.isToday)

  return (
    <div className="flex flex-col gap-5 pb-4">
      {/* KPI tiles */}
      <div className="grid grid-cols-4 gap-5">
        <Tile label="This week">
          {data.planned > 0 ? (
            <>
              <Big value={data.progress.done} unit={`/ ${data.planned}`} />
              <div className="flex gap-1.5 mt-4" role="img" aria-label={`${data.progress.done} of ${data.planned} planned workouts done`}>
                {data.week.filter((d) => d.workoutId || d.done).map((d) => (
                  <span key={d.key} className="flex-1 h-2 rounded-full" style={{
                    backgroundColor: d.done ? '#ffffff' : d.status === 'missed' ? 'transparent' : 'rgba(255,255,255,0.16)',
                    border: d.status === 'missed' ? '1.5px solid rgba(255,255,255,0.6)' : 'none',
                  }} />
                ))}
              </div>
              <p className="text-white/70 text-sm mt-3">{data.progress.missed} missed · {data.progress.left} to go</p>
            </>
          ) : <p className="text-white/70 text-sm mt-3">Plan your week to track progress here.</p>}
        </Tile>

        <Tile label="Streak">
          <Big value={data.streak} unit={data.streak === 1 ? 'week' : 'weeks'} />
          <p className="text-white/70 text-sm mt-3">
            {data.planned > 0 ? `Weeks with at least ${data.threshold} of ${data.planned} planned done` : 'Needs a weekly plan'}
          </p>
          {data.best > 0 && <p className="text-white/70 text-sm mt-1">Best: {data.best} {data.best === 1 ? 'week' : 'weeks'}</p>}
        </Tile>

        <Tile label="Time this week">
          <p className="mt-2 leading-none">
            {tw.h > 0 && <><span className="text-white font-black tabular-nums" style={{ fontSize: 44 }}>{tw.h}</span><span className="text-white/70 font-bold text-2xl mr-1.5">h</span></>}
            <span className="text-white font-black tabular-nums" style={{ fontSize: 44 }}>{tw.m}</span><span className="text-white/70 font-bold text-2xl">m</span>
          </p>
          <p className="text-white/70 text-sm mt-3">Avg. last 4 weeks: {hm(data.prev4)}</p>
          <p className="text-white/70 text-sm mt-1">{data.progress.left} {data.progress.left === 1 ? 'workout' : 'workouts'} left this week</p>
        </Tile>

        <Tile label={monthName}>
          <Big value={data.month.length} unit={data.month.length === 1 ? 'session' : 'sessions'} />
          <p className="text-white/70 text-sm mt-3">{ms.h}h {ms.m}m total</p>
        </Tile>
      </div>

      <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-5">
        {/* Minutes per week */}
        <Card title="Minutes per week" aside="Last 8 weeks">
          <div className="relative" style={{ height: 220 }} onMouseLeave={() => setHoverBar(null)}>
            <div className="absolute left-0 right-0 border-t border-dashed" style={{ bottom: `${(grid / top) * 100}%`, borderColor: 'rgba(255,255,255,0.12)' }}>
              <span className="absolute -top-2.5 left-0 text-white/60 text-xs tabular-nums pr-2" style={{ backgroundColor: SURFACE }}>{grid}</span>
            </div>
            <div className="absolute inset-0 left-10 flex items-end justify-around gap-2 border-b" style={{ borderColor: 'rgba(255,255,255,0.18)' }}>
              {data.minutes.map((w, i) => {
                const current = i === data.minutes.length - 1
                const showValue = current || (i === maxIdx && w.minutes > 0)
                return (
                  <div key={w.monday} className="relative flex-1 h-full flex flex-col justify-end items-center"
                    onMouseEnter={() => setHoverBar(i)} onFocus={() => setHoverBar(i)} onBlur={() => setHoverBar(null)} tabIndex={0}
                    aria-label={`Week of ${shortDate(w.monday)}: ${w.minutes} minutes, ${w.count} sessions${current ? ' (in progress)' : ''}`}>
                    {showValue && <span className="text-white font-bold text-sm tabular-nums mb-1">{w.minutes}</span>}
                    <div className="w-full max-w-[44px] rounded-t" style={{
                      height: `${(w.minutes / top) * 100}%`, minHeight: w.minutes > 0 ? 3 : 0,
                      backgroundColor: current ? `${BAR}33` : BAR, border: current ? `2px solid ${BAR}` : 'none',
                      opacity: hoverBar === null || hoverBar === i ? 1 : 0.55, transition: 'opacity 0.15s',
                    }} />
                    {hoverBar === i && (
                      <div className="absolute z-10 bottom-full mb-2 px-3 py-2 rounded-xl text-sm whitespace-nowrap pointer-events-none"
                        style={{ backgroundColor: '#2a2a38', boxShadow: '0 8px 24px rgba(0,0,0,0.4)' }}>
                        <p className="text-white font-semibold">{shortDate(w.monday)} – {shortDate(addWeeks(w.monday, 1) - 86_400_000)}</p>
                        <p className="text-white/80 tabular-nums">{w.minutes} min · {w.count} {w.count === 1 ? 'session' : 'sessions'}</p>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
          <div className="flex justify-around gap-2 ml-10 mt-2">
            {data.minutes.map((w, i) => (
              <span key={w.monday} className="flex-1 text-center text-white/70 text-xs">{i === data.minutes.length - 1 ? 'This wk' : shortDate(w.monday)}</span>
            ))}
          </div>
          <p className="text-white/70 text-sm mt-4">This week is still in progress (outlined).</p>
        </Card>

        {/* Consistency */}
        <Card title="Consistency" aside="Last 12 weeks">
          <div className="flex gap-2">
            <div className="flex flex-col gap-1.5 pt-px">
              {DAY_KEYS.map((k) => <span key={k} className="h-5 text-white/70 text-xs leading-5">{k[0].toUpperCase()}</span>)}
            </div>
            <div className="flex-1 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${data.weeks.length}, minmax(0, 1fr))` }} role="img"
              aria-label={`Done, missed and rest days over the last 12 weeks${data.consistency !== null ? `; ${data.consistency}% of planned workouts done` : ''}`}>
              {data.grid[0].map((_, col) => DAY_KEYS.map((k, row) => {
                const c = data.grid[row][col]
                return (
                  <span key={`${col}-${k}`} className="h-5 rounded-[5px]" title={`${shortDate(c.date)}: ${c.done ? 'done' : c.missed ? 'missed' : c.rest ? 'rest' : c.future ? 'upcoming' : 'nothing planned'}`}
                    style={{
                      gridColumn: col + 1, gridRow: row + 1,
                      backgroundColor: c.done ? 'rgba(255,255,255,0.9)' : c.missed ? 'transparent' : 'rgba(255,255,255,0.07)',
                      border: c.missed ? '1.5px solid rgba(255,255,255,0.55)' : 'none',
                    }} />
                )
              }))}
            </div>
          </div>
          <div className="flex items-center gap-5 mt-4 text-white/75 text-sm">
            <span className="flex items-center gap-2"><span className="w-3.5 h-3.5 rounded" style={{ backgroundColor: 'rgba(255,255,255,0.9)' }} />Done</span>
            <span className="flex items-center gap-2"><span className="w-3.5 h-3.5 rounded" style={{ border: '1.5px solid rgba(255,255,255,0.55)' }} />Missed</span>
            <span className="flex items-center gap-2"><span className="w-3.5 h-3.5 rounded" style={{ backgroundColor: 'rgba(255,255,255,0.07)' }} />Rest / not planned</span>
          </div>
          <p className="text-white/70 text-sm mt-3">
            {data.consistency !== null ? `${data.consistency}% of planned workouts done` : 'Plan your week to measure consistency.'}
          </p>
        </Card>
      </div>

      <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-5">
        {/* By workout */}
        <Card title="By workout" aside={`${monthName} · sessions`}>
          {data.byWorkout.length === 0 ? <p className="text-white/70 text-sm">No sessions yet this month.</p> : (
            <ul className="flex flex-col gap-2.5">
              {data.byWorkout.map((w) => (
                <li key={w.id} className="grid items-center gap-4" style={{ gridTemplateColumns: 'minmax(0, 13rem) 1fr 2rem' }}>
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: w.color }} />
                    <span className="text-white/90 text-[15px] truncate">{w.name}</span>
                  </span>
                  <span className="h-3 rounded-full overflow-hidden" style={{ backgroundColor: 'rgba(255,255,255,0.07)' }}>
                    <span className="block h-full rounded-full" style={{ width: `${(w.count / data.byWorkout[0].count) * 100}%`, backgroundColor: w.color }} />
                  </span>
                  <span className="text-white font-bold text-[15px] tabular-nums text-right">{w.count}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Rest of the week */}
        <Card title="Rest of the week">
          <ul className="flex flex-col gap-2.5">
            {data.week.slice(todayIdx).map((d) => {
              const w = workoutOf(d.workoutId)
              const accent = w?.accentColor ?? '#f0407a'
              return (
                <li key={d.key} className="flex items-center gap-2 rounded-2xl pr-2"
                  style={{ backgroundColor: d.isToday ? `${accent}14` : 'rgba(255,255,255,0.04)', border: d.isToday && w ? `1.5px solid ${accent}` : '1.5px solid transparent' }}>
                  <button onClick={() => w && onOpenWorkout(w.id)} disabled={!w}
                    className="flex-1 min-w-0 flex items-center gap-4 rounded-2xl px-4 text-left transition-colors enabled:hover:bg-white/5"
                    style={{ minHeight: 56 }}>
                    <span className="w-12 text-sm font-bold" style={{ color: d.isToday ? '#fff' : 'rgba(255,255,255,0.7)' }}>{d.isToday ? 'Today' : DAY_ABBR[d.key]}</span>
                    {w ? (
                      <>
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: accent }} />
                        <span className={`flex-1 min-w-0 truncate text-[15px] font-semibold ${d.done ? 'text-white/70 line-through' : 'text-white'}`}>{w.name}</span>
                        <span className="text-white/75 text-sm tabular-nums">{d.done ? 'Done' : hasRepsExercises(w) ? '' : `${estMin(w)} min`}</span>
                      </>
                    ) : (
                      <span className="flex-1 text-white/70 text-[15px]">{d.status === 'rest' || schedule[d.key] === REST ? 'Rest day' : d.done ? 'Trained' : 'Nothing planned'}</span>
                    )}
                  </button>
                  {w?.trackOutside && d.isToday && !d.done && (
                    <button onClick={() => onMarkDone(w.id)}
                      className="shrink-0 flex items-center gap-1.5 px-4 rounded-full text-sm font-bold"
                      style={{ minHeight: 44, backgroundColor: accent, color: accentText(accent) }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                      Mark as done
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </Card>
      </div>
    </div>
  )
}

const FEELING_LABEL = { easy: 'Easy', right: 'Just right', hard: 'Hard' }

export function HistoryView({ sessions, workouts, onClear }: { sessions: CompletedSession[]; workouts: Workout[]; onClear: () => void }) {
  if (sessions.length === 0) return <p className="text-white/70 text-base py-16 text-center">No sessions yet. Finish a workout to see it here.</p>
  return (
    <div className="rounded-3xl overflow-hidden" style={{ backgroundColor: SURFACE }}>
      <table className="w-full text-left">
        <thead>
          <tr className="text-white/70 text-xs uppercase tracking-widest">
            <th className="font-semibold px-6 py-4">Date</th>
            <th className="font-semibold px-6 py-4">Workout</th>
            <th className="font-semibold px-6 py-4 text-right">Time</th>
            <th className="font-semibold px-6 py-4 text-right">Rounds</th>
            <th className="font-semibold px-6 py-4">Felt</th>
          </tr>
        </thead>
        <tbody>
          {sessions.map((s) => {
            const w = workouts.find((x) => x.id === s.workoutId)
            return (
              <tr key={s.id} className="border-t" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
                <td className="px-6 py-3.5 text-white/80 text-[15px] whitespace-nowrap">
                  {new Date(s.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                </td>
                <td className="px-6 py-3.5">
                  <span className="flex items-center gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: w?.accentColor ?? 'rgba(255,255,255,0.4)' }} />
                    <span className="text-white text-[15px] font-medium">{s.workoutName}</span>
                    {s.source === 'manual' && (
                      <span className="text-xs font-semibold px-1.5 py-px rounded text-white/75" style={{ backgroundColor: 'rgba(255,255,255,0.08)' }}>
                        {s.trackedWith ? s.trackedWith[0].toUpperCase() + s.trackedWith.slice(1) : 'Marked done'}
                      </span>
                    )}
                  </span>
                </td>
                <td className="px-6 py-3.5 text-white/85 text-[15px] tabular-nums text-right">
                  {s.durationSeconds > 0 ? hm(s.durationSeconds) : '—'}
                  {s.distanceKm ? <span className="block text-white/60 text-xs">{s.distanceKm.toFixed(1)} km</span> : null}
                </td>
                <td className="px-6 py-3.5 text-white/85 text-[15px] tabular-nums text-right">{s.rounds ?? '—'}</td>
                <td className="px-6 py-3.5 text-white/80 text-[15px]">{s.feeling ? FEELING_LABEL[s.feeling] : '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="px-6 py-4 border-t" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
        <button onClick={() => { if (window.confirm('Clear all history?')) onClear() }} className="text-white/70 text-sm hover:text-white transition-colors" style={{ minHeight: 44 }}>
          Clear history
        </button>
      </div>
    </div>
  )
}
