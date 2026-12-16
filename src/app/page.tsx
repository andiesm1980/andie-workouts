'use client'

import { useState, useMemo, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useWorkoutStore } from '@/store/workoutStore'
import { WorkoutCard } from '@/components/workout/WorkoutCard'
import { WorkoutDetail } from '@/components/workout/WorkoutDetail'
import { generateId, computeTotalTime, computeWarmupTime, accentText, TYPE_LABEL } from '@/lib/workoutUtils'
import { exportWorkouts, parseImportFile } from '@/lib/exportImport'
import { useDrag } from '@/hooks/useDrag'
import type { Workout, WorkoutType } from '@/types/workout'
import { TypePickerSheet } from '@/components/home/TypePickerSheet'
import { OverflowSheet } from '@/components/home/OverflowSheet'
import { SchedulingSheet } from '@/components/home/SchedulingSheet'
import { SettingsSheet } from '@/components/home/SettingsSheet'
import { RemindersSheet } from '@/components/home/RemindersSheet'
import { WarmupTemplatesSheet } from '@/components/home/WarmupTemplatesSheet'
import { ReminderBanner } from '@/components/reminders/ReminderBanner'
import { useActiveReminders } from '@/hooks/useActiveReminders'
import { pushPage } from '@/lib/nav'
import { WeekCard, StreakPill } from '@/components/home/WeekCard'
import { MarkDoneSheet } from '@/components/home/MarkDoneSheet'
import { hasRepsExercises } from '@/lib/exerciseModel'
import { Dashboard, HistoryView } from '@/components/home/Dashboard'
import { computeWeeklyStreak, dayStart, weekDays, DAY_KEYS } from '@/lib/week'

const TYPE_COLOR: Record<string, string> = {
  hiit: '#f0407a',
  circuit: '#4e8fff',
  run: '#84cc16',
}

function relativeDate(ts: number): string {
  const diff = Date.now() - ts
  const days = Math.floor(diff / 86400000)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days}d ago`
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function fmtDuration(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return m > 0 ? `${m}m ${s > 0 ? s + 's' : ''}`.trim() : `${s}s`
}

function newRunWorkout(): Workout {
  // Starter template: walk warm-up, run/walk intervals, easy jog cool-down
  return {
    id: generateId(),
    name: `New ${TYPE_LABEL.run}`,
    type: 'run',
    trackOutside: true, // runs are usually tracked on a watch or treadmill
    workTime: 60,
    restTime: 0,
    intervals: 1,
    rounds: 1,
    cycleBreak: 0,
    warmup: 10,
    cooldown: 0,
    exerciseGroups: [
      { id: generateId(), exercises: [{ id: generateId(), name: 'Walk', pace: 'walk', workTime: 300, notes: 'Warm up' }] },
      {
        id: generateId(),
        rounds: 6,
        exercises: [
          { id: generateId(), name: 'Run', pace: 'run', workTime: 60 },
          { id: generateId(), name: 'Walk', pace: 'walk', workTime: 90 },
        ],
      },
      { id: generateId(), exercises: [{ id: generateId(), name: 'Jog', pace: 'jog', workTime: 300, notes: 'Cool down, easy pace' }] },
    ],
    createdAt: Date.now(),
  }
}

function newWorkout(type: WorkoutType): Workout {
  if (type === 'run') return newRunWorkout()
  return {
    id: generateId(),
    name: `New ${TYPE_LABEL[type]}`,
    type,
    workTime: 40,
    restTime: 20,
    intervals: 1,
    rounds: 8,
    cycleBreak: 30,
    warmup: 10,
    cooldown: 0,
    exerciseGroups: [],
    createdAt: Date.now(),
  }
}

const JS_TO_KEY = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']


export default function HomePage() {
  const router = useRouter()
  const { workouts, sessions, addWorkout, deleteWorkout, clearHistory, moveWorkout, reminderDays, lastBackupAt, reminderSnoozedAt, setLastBackupAt, setReminderSnoozedAt, schedule, setSchedule, setSessions, recordSession, deleteSession } = useWorkoutStore()
  const todayKey = JS_TO_KEY[new Date().getDay()]

  // Frozen per visit to the home screen; good enough for day-level stats
  const [now] = useState(() => Date.now())
  const streak = useMemo(() => computeWeeklyStreak(sessions, schedule, now), [sessions, schedule, now])

  // Day chips on the cards: which weekdays each workout is planned for
  const daysByWorkout = useMemo(() => {
    const m = new Map<string, string[]>()
    DAY_KEYS.forEach((k) => { const id = schedule[k]; if (id && id !== '__rest__') m.set(id, [...(m.get(id) ?? []), k]) })
    return m
  }, [schedule])

  const weekStart = useMemo(() => {
    const d = new Date(); d.setHours(0, 0, 0, 0)
    const day = d.getDay(); d.setDate(d.getDate() - (day === 0 ? 6 : day - 1))
    return d.getTime()
  }, [])

  const weekSessions = useMemo(() => sessions.filter(s => s.date >= weekStart), [sessions, weekStart])
  const weekTotalTime = weekSessions.reduce((t, s) => t + s.durationSeconds, 0)

  const bests = useMemo(() => {
    const m = new Map<string, number>()
    sessions.forEach(s => {
      if (s.source === 'manual' || s.durationSeconds <= 0) return // no timer → not comparable
      const e = m.get(s.workoutId); if (!e || s.durationSeconds < e) m.set(s.workoutId, s.durationSeconds)
    })
    return m
  }, [sessions])

  const sessionCountByWorkout = useMemo(() => {
    const m = new Map<string, number>()
    sessions.forEach(s => m.set(s.workoutId, (m.get(s.workoutId) ?? 0) + 1))
    return m
  }, [sessions])

  const todaySuggestion = useMemo(() => {
    if (schedule[todayKey] || workouts.length === 0) return null
    const lastDate = new Map<string, number>()
    sessions.forEach(s => { const cur = lastDate.get(s.workoutId) ?? 0; if (s.date > cur) lastDate.set(s.workoutId, s.date) })
    return [...workouts].sort((a, b) => (lastDate.get(a.id) ?? 0) - (lastDate.get(b.id) ?? 0))[0] ?? null
  }, [schedule, todayKey, workouts, sessions])

  const [schedulingDay, setSchedulingDay] = useState<string | null>(null)
  const [showPicker, setShowPicker] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showOverflow, setShowOverflow] = useState(false)
  const [showReminders, setShowReminders] = useState(false)
  const [showWarmups, setShowWarmups] = useState(false)
  const activeReminders = useActiveReminders()
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [showSearch, setShowSearch] = useState(false)
  // "Mark as done" sheet for workouts tracked outside the app
  const [markDone, setMarkDone] = useState<{ workoutId: string; date: number } | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Desktop (≥1024px) top-level view; smaller screens always show the list
  const [tab, setTab] = useState<'dashboard' | 'workouts' | 'history'>('dashboard')
  const [importMsg, setImportMsg] = useState<string | null>(null)
  const importInputRef = useRef<HTMLInputElement>(null)

  const handleDeduplicate = () => {
    const seen = new Map<string, typeof workouts[0]>()
    workouts.forEach((w) => {
      const key = w.name.trim().toLowerCase()
      const existing = seen.get(key)
      if (!existing || w.createdAt < existing.createdAt) seen.set(key, w)
    })
    const deduped = workouts.filter((w) => seen.get(w.name.trim().toLowerCase())?.id === w.id)
    const removed = workouts.length - deduped.length
    if (removed > 0) {
      moveWorkout(deduped)
      setImportMsg(`Removed ${removed} duplicate${removed !== 1 ? 's' : ''}`)
    } else {
      setImportMsg('No duplicates found')
    }
    setTimeout(() => setImportMsg(null), 3000)
    setShowOverflow(false)
  }

  // Reminder is due when more than reminderDays have passed since the last
  // real backup OR the last snooze (✕ dismiss), whichever is more recent.
  const baseTime = Math.max(lastBackupAt, reminderSnoozedAt)
  const reminderDue = reminderDays > 0
    && workouts.length > 0
    && (baseTime === 0
      ? Math.min(...workouts.map((w) => w.createdAt)) < Date.now() - reminderDays * 86_400_000
      : Date.now() - baseTime > reminderDays * 86_400_000)
  const rowEls = useRef<Map<string, HTMLElement>>(new Map())

  const filtered = useMemo(() => {
    if (!query.trim()) return workouts
    const q = query.toLowerCase()
    return workouts.filter((w) => w.name.toLowerCase().includes(q))
  }, [workouts, query])

  const workoutTypeMap = useMemo(() => {
    const m = new Map<string, string>()
    workouts.forEach((w) => m.set(w.id, w.type))
    return m
  }, [workouts])

  const getDropIdx = useCallback((y: number) => {
    let best = workouts.length
    let bestDist = Infinity
    workouts.forEach((w, i) => {
      const el = rowEls.current.get(w.id)
      if (!el) return
      const rect = el.getBoundingClientRect()
      const mid = rect.top + rect.height / 2
      const dist = Math.abs(y - mid)
      if (dist < bestDist) { bestDist = dist; best = y < mid ? i : i + 1 }
    })
    return best
  }, [workouts])

  const { active: dragActive, dropTarget, start: startDrag } = useDrag<{ fromIdx: number; id: string }>(
    (drag, dropIdx) => {
      const next = [...workouts]
      const [item] = next.splice(drag.fromIdx, 1)
      const insertAt = dropIdx > drag.fromIdx ? dropIdx - 1 : dropIdx
      next.splice(insertAt, 0, item)
      moveWorkout(next)
    },
    getDropIdx
  )

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const { workouts: imported, schedule: importedPlan, sessions: importedSessions } = await parseImportFile(file)
      const existingIds = new Set(workouts.map((w) => w.id))
      const existingNames = new Set(workouts.map((w) => w.name.trim().toLowerCase()))
      let count = 0
      imported.forEach((w) => {
        if (existingIds.has(w.id) || existingNames.has(w.name.trim().toLowerCase())) return
        addWorkout(w)
        existingIds.add(w.id)
        count++
      })
      // Older exports have no plan: keep the local one. Otherwise restore it, minus
      // days pointing at workouts that weren't imported (e.g. skipped duplicates)
      let planMsg = ''
      if (importedPlan) {
        const plan = Object.fromEntries(Object.entries(importedPlan).filter(([, id]) => id === '__rest__' || existingIds.has(id)))
        setSchedule(plan)
        planMsg = ' · weekly plan restored'
      }
      // Sessions merge by id so importing the same backup twice doesn't duplicate history
      if (importedSessions?.length) {
        const have = new Set(sessions.map((s) => s.id))
        const fresh = importedSessions.filter((s) => s && s.id && !have.has(s.id))
        if (fresh.length) setSessions([...sessions, ...fresh].sort((a, b) => b.date - a.date).slice(0, 100))
      }
      setImportMsg(`${count} workout${count !== 1 ? 's' : ''} imported${planMsg}`)
      setTimeout(() => setImportMsg(null), 3000)
    } catch {
      setImportMsg('Invalid file')
      setTimeout(() => setImportMsg(null), 3000)
    }
    e.target.value = ''
  }

  const selectedWorkout = workouts.find((w) => w.id === selectedId) ?? null

  const handleSelect = (id: string) => {
    if (window.innerWidth >= 768) setSelectedId(id)
    else pushPage(router, `/workout/${id}`)
  }

  const handleCreate = (type: WorkoutType) => {
    const w = newWorkout(type)
    addWorkout(w)
    setShowPicker(false)
    if (window.innerWidth >= 768) setSelectedId(w.id)
    else pushPage(router, `/workout/${w.id}`)
  }

  const sidebar = (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div
        className="shrink-0 px-6 relative"
        style={{ paddingTop: 'max(env(safe-area-inset-top), 32px)', paddingBottom: 16 }}
      >
        {/* Brand glow */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{ background: 'radial-gradient(ellipse 70% 90% at 15% 40%, rgba(240,64,122,0.09) 0%, transparent 70%)' }}
        />
        <input
          ref={importInputRef}
          type="file"
          accept=".json"
          className="hidden"
          onChange={handleImport}
        />

        <div className="flex items-end justify-between gap-2 mb-5">
          <div className="lg:hidden">
            <p className="text-white/60 text-xs font-semibold tracking-widest uppercase mb-1">
              {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
            </p>
            <h1 className="text-white text-3xl font-bold tracking-tight">Workouts</h1>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <StreakPill weeks={streak} />
            {/* New — desktop only (mobile uses FAB) */}
            <button
              onClick={() => setShowPicker(true)}
              className="hidden md:flex items-center gap-1.5 text-sm font-semibold px-4 py-2.5 rounded-xl transition-all active:scale-95 border border-white/10 hover:border-white/20 text-white/60 hover:text-white/80"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              New
            </button>
            {/* ⋯ overflow */}
            <button
              onClick={() => setShowOverflow(true)}
              className="w-11 h-11 -mr-2 flex items-center justify-center rounded-xl transition-all active:scale-95 text-white/75 hover:text-white"
              aria-label="More options"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                <circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" />
              </svg>
            </button>
          </div>
        </div>
        {importMsg && (
          <p className="text-white/50 text-xs mb-3 text-center">{importMsg}</p>
        )}

      </div>

      {/* Scrollable list */}
      <div className="flex-1 overflow-y-auto px-6 pt-1 pb-32 md:pb-12">
        {/* Training reminders that are due */}
        {activeReminders.active.length > 0 && (
          <div className="mb-3 flex flex-col gap-2">
            {activeReminders.active.map((r) => {
              // Linked reminders match their workout page's accent; unlinked ones use amber
              const linked = workouts.find((w) => r.workoutIds.includes(w.id))
              return (
                <ReminderBanner
                  key={r.id}
                  reminder={r}
                  accent={linked ? (linked.accentColor ?? '#f0407a') : '#fbbf24'}
                  onDone={() => activeReminders.markDone(r)}
                  onSnooze={() => activeReminders.snooze(r)}
                />
              )
            })}
          </div>
        )}

        {/* Backup reminder banner */}
        {reminderDue && (
          <div className="mb-3 flex items-center gap-2.5 rounded-2xl pl-3.5 min-h-14" style={{ backgroundColor: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
              <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9z" />
            </svg>
            <p className="flex-1 min-w-0 text-white/85 text-sm leading-snug">
              {lastBackupAt > 0
                ? `Back up — last one ${Math.floor((Date.now() - lastBackupAt) / 86_400_000)} days ago`
                : 'Back up — none yet'}
            </p>
            <button
              onClick={() => { exportWorkouts(workouts, schedule, sessions); setLastBackupAt(Date.now()) }}
              className="shrink-0 h-9 px-4 rounded-full text-sm font-semibold transition-all active:scale-95"
              style={{ backgroundColor: '#f0407a', color: '#fff' }}
            >
              Back up
            </button>
            <button onClick={() => setReminderSnoozedAt(Date.now())} aria-label="Dismiss backup reminder" className="w-11 h-11 shrink-0 flex items-center justify-center text-white/60 hover:text-white/85">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        )}

        {/* This week: plan + progress */}
        <div className="pb-4">
          <WeekCard sessions={sessions} schedule={schedule} workouts={workouts} now={now} onDay={setSchedulingDay} />
        </div>

        {workouts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div
              className="w-28 h-28 rounded-full flex items-center justify-center mb-6"
              style={{
                background: 'radial-gradient(circle at 40% 35%, rgba(240,64,122,0.14) 0%, rgba(255,255,255,0.03) 70%)',
                border: '1px solid rgba(240,64,122,0.18)',
                boxShadow: '0 0 60px rgba(240,64,122,0.07)',
              }}
            >
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="rgba(240,64,122,0.65)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
              </svg>
            </div>
            <p className="text-white/60 text-base font-semibold mb-2">No workouts yet</p>
            <p className="text-white/60 text-sm mb-8 max-w-[200px] leading-relaxed">Create your first workout to get started</p>
            <button
              onClick={() => setShowPicker(true)}
              className="px-8 py-3.5 rounded-2xl font-semibold text-sm transition-all active:scale-95"
              style={{ backgroundColor: '#f0407a', color: '#fff', boxShadow: '0 4px 20px rgba(240,64,122,0.35)' }}
            >
              Create workout
            </button>
          </div>
        ) : (
          <>
            {(() => {
              const todayWorkoutId = schedule[todayKey]
              if (todayWorkoutId === '__rest__') {
                return (
                  <div className="flex items-center gap-4 rounded-3xl px-5 py-4 mb-5" style={{ backgroundColor: '#1b1b25', border: '1px solid rgba(255,255,255,0.07)' }}>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
                    <div>
                      <p className="text-white/70 text-xs font-bold tracking-widest uppercase">Today</p>
                      <p className="text-white text-lg font-bold">Rest day</p>
                    </div>
                  </div>
                )
              }
              const planned = todayWorkoutId ? workouts.find(w => w.id === todayWorkoutId) : undefined
              const w = planned ?? todaySuggestion
              if (!w) return null
              const accent = w.accentColor ?? '#f0407a'
              const doneToday = sessions.some(s => dayStart(s.date) === dayStart(now))
              if (w.trackOutside) {
                const todays = sessions.filter(s => s.workoutId === w.id && dayStart(s.date) === dayStart(now))
                const manual = todays.find(s => s.source === 'manual')
                const done = todays.length > 0
                const details = manual ? [
                  manual.durationSeconds > 0 ? `${Math.round(manual.durationSeconds / 60)} min` : null,
                  manual.distanceKm ? `${manual.distanceKm.toFixed(1)} km` : null,
                  manual.trackedWith ? manual.trackedWith[0].toUpperCase() + manual.trackedWith.slice(1) : null,
                ].filter(Boolean).join(' · ') : ''
                return (
                  <div className="rounded-3xl p-5 mb-5" style={{ backgroundColor: `${accent}14`, border: `1px solid ${accent}45` }}>
                    <p className="text-[13px] font-bold tracking-widest uppercase" style={{ color: accent }}>
                      {planned ? 'Today' : 'Suggested for today'}
                    </p>
                    <button onClick={() => handleSelect(w.id)} className="block text-left text-white text-[22px] font-bold leading-tight mt-1 min-h-8" aria-label={`Open ${w.name}`}>{w.name}</button>
                    <p className="flex items-center gap-2 text-white/75 text-[15px] mt-1">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <rect x="6" y="6" width="12" height="12" rx="3" /><path d="M9 6l.5-3h5L15 6M9 18l.5 3h5l.5-3M12 10v2l1.5 1" />
                      </svg>
                      {done && details ? details : 'Tracked on your watch or treadmill'}
                    </p>
                    {done ? (
                      <>
                        <div className="w-full mt-4 rounded-2xl font-bold text-lg flex items-center justify-center gap-2.5"
                          style={{ height: 56, backgroundColor: `${accent}26`, color: accent }} role="status">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                          Done
                        </div>
                        {manual && (
                          <button onClick={() => deleteSession(manual.id)}
                            className="w-full mt-1 text-white/80 font-semibold text-[15px]" style={{ minHeight: 44 }}>
                            Undo
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => setMarkDone({ workoutId: w.id, date: dayStart(now) })}
                          className="w-full mt-4 rounded-2xl font-bold text-lg flex items-center justify-center gap-2.5 transition-transform active:scale-[0.98]"
                          style={{ height: 56, backgroundColor: accent, color: accentText(accent) }}
                        >
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                          Mark as done
                        </button>
                        <button
                          onClick={() => pushPage(router, `/timer/${w.id}`)}
                          className="w-full mt-1 flex items-center justify-center gap-2 text-white/85 font-semibold text-[15px]" style={{ minHeight: 44 }}
                        >
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5l13 7.5-13 7.5v-15z" /></svg>
                          Use the timer instead
                        </button>
                      </>
                    )}
                  </div>
                )
              }
              const exCount = (w.exerciseGroups ?? []).reduce((n, g) => n + (g.exercises?.length ?? 0), 0)
              const mins = Math.round((computeTotalTime(w) + computeWarmupTime(w)) / 60)
              const meta = [TYPE_LABEL[w.type], w.type === 'circuit' && exCount ? `${exCount} exercises` : null, hasRepsExercises(w) ? null : `${mins} min`].filter(Boolean).join(' · ')
              return (
                <div
                  onClick={() => handleSelect(w.id)}
                  role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && handleSelect(w.id)}
                  aria-label={`Open ${w.name}`}
                  className="rounded-3xl p-5 mb-5 cursor-pointer"
                  style={{ backgroundColor: `${accent}14`, border: `1px solid ${accent}45` }}
                >
                  <p className="text-[13px] font-bold tracking-widest uppercase" style={{ color: accent }}>
                    {planned ? (doneToday ? 'Today · done' : 'Today') : 'Suggested for today'}
                  </p>
                  <p className="text-white text-[22px] font-bold leading-tight mt-1">{w.name}</p>
                  <p className="text-white/70 text-sm mt-1">{meta}</p>
                  <button
                    onClick={(e) => { e.stopPropagation(); pushPage(router, `/timer/${w.id}`) }}
                    className="w-full mt-4 rounded-2xl font-bold text-lg flex items-center justify-center gap-2.5 transition-transform active:scale-[0.98]"
                    style={{ height: 56, backgroundColor: accent, color: accentText(accent) }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5l13 7.5-13 7.5v-15z" /></svg>
                    Start workout
                  </button>
                </div>
              )
            })()}
            {/* ALL WORKOUTS + search that opens in place */}
            <div className="flex items-center justify-between min-h-11 mb-2">
              {showSearch || query ? (
                <div className="relative flex-1 flex items-center">
                  <svg className="absolute left-3 pointer-events-none" width="16" height="16" viewBox="0 0 24 24" fill="none"
                    stroke="rgba(255,255,255,0.6)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                  <input
                    type="text"
                    inputMode="search"
                    enterKeyHint="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Escape') { setQuery(''); setShowSearch(false) } }}
                    placeholder="Search workouts…"
                    aria-label="Search workouts"
                    autoFocus
                    className="w-full h-11 pl-9 pr-12 rounded-xl text-[15px] text-white placeholder-white/45 focus:outline-none"
                    style={{ backgroundColor: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', caretColor: '#f0407a' }}
                  />
                  <button onClick={() => { setQuery(''); setShowSearch(false) }} aria-label="Close search"
                    className="absolute right-0 w-11 h-11 flex items-center justify-center text-white/70 hover:text-white">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                  </button>
                </div>
              ) : (
                <>
                  <p className="font-bold uppercase" style={{ fontSize: 13, letterSpacing: '0.08em', color: '#a9a9b6' }}>All workouts</p>
                  <button onClick={() => setShowSearch(true)} aria-label="Search workouts"
                    className="w-11 h-11 -mr-2.5 flex items-center justify-center rounded-full text-white/80 hover:text-white transition-colors">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                  </button>
                </>
              )}
            </div>
            {filtered.length === 0 && <p className="text-white/60 text-sm py-10 text-center">No workouts match &ldquo;{query}&rdquo;</p>}
          {filtered.map((workout, i) => {
            const globalIdx = workouts.indexOf(workout)
            const isDragging = dragActive?.id === workout.id
            const canDrag = !query.trim()
            return (
              <div key={workout.id} style={{ position: 'relative', marginBottom: 8 }}>
                {canDrag && dropTarget === i && dragActive && dragActive.id !== workout.id && (
                  <div className="h-0.5 rounded-full mx-2 mb-1" style={{ backgroundColor: '#f0407a' }} />
                )}
                <div
                  ref={(el) => { if (el) rowEls.current.set(workout.id, el); else rowEls.current.delete(workout.id) }}
                  style={{ opacity: isDragging ? 0.4 : 1, transition: 'opacity 0.15s' }}
                >
                  <WorkoutCard
                    workout={workout}
                    days={daysByWorkout.get(workout.id) ?? []}
                    onSelect={handleSelect}
                    selected={selectedId === workout.id}
                    onDelete={() => setDeletingId(workout.id)}
                    onDragHandlePointerDown={canDrag ? (e) => startDrag(e, { fromIdx: globalIdx, id: workout.id }) : undefined}
                  />
                </div>
              </div>
            )
          })}
          </>
        )}
        {!query.trim() && dropTarget === workouts.length && dragActive && (
          <div className="h-0.5 rounded-full mx-2 mt-1" style={{ backgroundColor: '#f0407a' }} />
        )}

        {/* Session history */}
        {sessions.length > 0 && (
          <div className="mt-10">
            <button
              className="flex items-center justify-between w-full min-h-11 mb-1"
              onClick={() => setShowHistory((v) => !v)}
              aria-expanded={showHistory}
            >
              <span className="text-white/60 text-xs font-semibold tracking-widest uppercase">History</span>
              <div className="flex items-center gap-2">
                {weekSessions.length > 0 && (
                  <span className="text-white/60 text-xs">{weekSessions.length} this week · {fmtDuration(weekTotalTime)}</span>
                )}
                <span className="text-white/60 text-xs">{showHistory ? '▲' : '▼'}</span>
              </div>
            </button>
            {showHistory && (
              <div className="flex flex-col gap-1.5">
                {weekSessions.length > 0 && (
                  <div className="flex gap-2 mb-2">
                    <div className="flex-1 rounded-xl px-3 py-2.5" style={{ backgroundColor: 'rgba(255,255,255,0.04)' }}>
                      <p className="text-white/60 text-xs font-semibold uppercase tracking-wide">This week</p>
                      <p className="text-white/70 text-sm font-semibold mt-0.5">{weekSessions.length} session{weekSessions.length !== 1 ? 's' : ''}</p>
                    </div>
                    <div className="flex-1 rounded-xl px-3 py-2.5" style={{ backgroundColor: 'rgba(255,255,255,0.04)' }}>
                      <p className="text-white/60 text-xs font-semibold uppercase tracking-wide">Total time</p>
                      <p className="text-white/70 text-sm font-semibold mt-0.5">{fmtDuration(weekTotalTime)}</p>
                    </div>
                  </div>
                )}
                {sessions.slice(0, 20).map((s) => {
                  const sessionAccent = TYPE_COLOR[workoutTypeMap.get(s.workoutId) ?? 'hiit']
                  const isPR = (sessionCountByWorkout.get(s.workoutId) ?? 0) >= 2 && s.durationSeconds === bests.get(s.workoutId)
                  return (
                    <div
                      key={s.id}
                      className="flex items-center gap-3 rounded-xl px-3 py-2.5"
                      style={{ backgroundColor: 'rgba(255,255,255,0.04)' }}
                    >
                      <div
                        className="self-stretch w-[3px] rounded-full shrink-0"
                        style={{ backgroundColor: sessionAccent + '70' }}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-white/70 text-sm font-medium truncate">{s.workoutName}</p>
                        <p className="text-white/60 text-xs mt-0.5">{relativeDate(s.date)}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isPR && (
                          <span className="text-xs font-bold px-1.5 py-px rounded" style={{ backgroundColor: 'rgba(251,191,36,0.18)', color: '#fbbf24' }}>PR</span>
                        )}
                        {s.distanceKm ? <span className="text-white/60 text-sm tabular-nums">{s.distanceKm.toFixed(1)} km</span> : null}
                        <span className="text-white/60 text-sm tabular-nums">{s.durationSeconds > 0 ? fmtDuration(s.durationSeconds) : s.source === 'manual' ? 'Done' : fmtDuration(0)}</span>
                        {s.rounds && <span className="text-white/60 text-xs">·</span>}
                        {s.rounds && <span className="text-white/60 text-xs">{s.rounds}r</span>}
                      </div>
                    </div>
                  )
                })}
                <button
                  onClick={() => { if (window.confirm('Clear all history?')) clearHistory() }}
                  className="mt-2 text-white/60 text-xs hover:text-white/85 transition-colors"
                >
                  Clear history
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )

  const todayPlanned = (() => {
    const id = schedule[todayKey]
    return id && id !== '__rest__' ? workouts.find((w) => w.id === id) : undefined
  })()
  const openFromDashboard = (id: string) => { setSelectedId(id); setTab('workouts') }

  const desktopHeader = (
    <header className="hidden lg:flex items-end justify-between gap-6 px-10 pb-6 shrink-0" style={{ paddingTop: 32 }}>
      <div>
        <p className="text-white/70 text-xs font-semibold tracking-widest uppercase mb-1">
          {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
        </p>
        <h1 className="text-white text-4xl font-black tracking-tight">Workouts</h1>
      </div>
      <div className="flex items-center gap-3">
        <div role="tablist" aria-label="View" className="flex p-1 rounded-full" style={{ backgroundColor: '#1b1b25' }}>
          {(['dashboard', 'workouts', 'history'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
              className="px-5 rounded-full text-[15px] font-semibold capitalize transition-colors"
              style={{ minHeight: 44, backgroundColor: tab === t ? 'rgba(255,255,255,0.12)' : 'transparent', color: tab === t ? '#fff' : 'rgba(255,255,255,0.7)' }}>
              {t}
            </button>
          ))}
        </div>
        {todayPlanned && (
          <button onClick={() => pushPage(router, `/timer/${todayPlanned.id}`)}
            className="flex items-center gap-2.5 px-6 rounded-full font-bold text-[15px] transition-transform active:scale-[0.98] max-w-[360px]"
            style={{ minHeight: 48, backgroundColor: todayPlanned.accentColor ?? '#f0407a', color: accentText(todayPlanned.accentColor ?? '#f0407a') }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className="shrink-0"><path d="M7 4.5l13 7.5-13 7.5v-15z" /></svg>
            <span className="truncate">Start today · {todayPlanned.name}</span>
          </button>
        )}
        <button onClick={() => setShowOverflow(true)} aria-label="More options"
          className="w-12 h-12 flex items-center justify-center rounded-full text-white/75 hover:text-white transition-colors" style={{ backgroundColor: '#1b1b25' }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
        </button>
      </div>
    </header>
  )

  return (
    <div className="flex flex-col h-[100dvh] overflow-hidden" style={{ backgroundColor: '#12121a' }}>
      {desktopHeader}
      <div className="flex-1 min-h-0 flex">
      {tab === 'dashboard' && (
        <div className="hidden lg:block flex-1 overflow-y-auto px-10">
          <div className="max-w-[1440px] mx-auto">
            <Dashboard sessions={sessions} schedule={schedule} workouts={workouts} now={now} onOpenWorkout={openFromDashboard}
              onMarkDone={(id) => setMarkDone({ workoutId: id, date: dayStart(now) })} />
          </div>
        </div>
      )}
      {tab === 'history' && (
        <div className="hidden lg:block flex-1 overflow-y-auto px-10 pb-10">
          <div className="max-w-[1100px] mx-auto">
            <HistoryView sessions={sessions} workouts={workouts} onClear={clearHistory} />
          </div>
        </div>
      )}
      <div className={`flex flex-1 min-w-0 h-full ${tab !== 'workouts' ? 'lg:hidden' : ''}`}>

      {/* Sidebar — full width on mobile, 360px on desktop */}
      <div
        className="flex flex-col h-full w-full md:w-[45%] md:shrink-0 md:border-r"
        style={{ borderColor: 'rgba(255,255,255,0.06)' }}
      >
        {sidebar}
      </div>

      {/* Main panel — hidden on mobile (CSS), no overflow so WorkoutDetail manages its own scroll */}
      <div className="hidden md:flex flex-1 h-full flex-col">
        {selectedWorkout ? (
          <WorkoutDetail
            key={selectedWorkout.id}
            workout={selectedWorkout}
            onClose={() => setSelectedId(null)}
            onDuplicate={(newId) => setSelectedId(newId)}
          />
        ) : (
          <div className="flex flex-col items-center justify-center h-full gap-5">
            {/* Icon with accent glow */}
            <div
              className="w-20 h-20 rounded-3xl flex items-center justify-center"
              style={{
                background: 'radial-gradient(circle at 40% 35%, rgba(240,64,122,0.18) 0%, rgba(255,255,255,0.04) 70%)',
                border: '1px solid rgba(240,64,122,0.2)',
                boxShadow: '0 0 40px rgba(240,64,122,0.08)',
              }}
            >
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="rgba(240,64,122,0.7)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
              </svg>
            </div>

            <div className="text-center">
              <p className="text-white/70 text-base font-medium mb-1">No workout selected</p>
              <p className="text-white/60 text-sm">Pick one from the list or create a new one</p>
            </div>

            <button
              onClick={() => setShowPicker(true)}
              className="mt-1 px-6 py-3 rounded-xl text-sm font-semibold transition-all active:scale-95"
              style={{ backgroundColor: '#f0407a', color: '#fff' }}
            >
              + New workout
            </button>
          </div>
        )}
      </div>

      </div>
      </div>

      {/* Delete confirm sheet */}
      {deletingId && (
        <div
          className="fixed inset-0 z-50 flex items-end"
          style={{ backgroundColor: 'rgba(0,0,0,0.55)' }}
          onClick={() => setDeletingId(null)}
        >
          <div
            className="w-full rounded-t-3xl px-6 pt-5"
            style={{ backgroundColor: '#1a1a26', paddingBottom: 'max(env(safe-area-inset-bottom), 28px)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full mx-auto mb-5" style={{ backgroundColor: 'rgba(255,255,255,0.12)' }} />
            <p className="text-white text-lg font-semibold text-center mb-1">Delete workout?</p>
            <p className="text-white/60 text-sm text-center mb-6">This cannot be undone.</p>
            <button
              onClick={() => { deleteWorkout(deletingId); setDeletingId(null) }}
              className="w-full py-4 rounded-2xl font-semibold text-sm mb-3 transition-all active:scale-98"
              style={{ backgroundColor: 'rgba(239,68,68,0.18)', color: '#f87171' }}
            >
              Delete
            </button>
            <button
              onClick={() => setDeletingId(null)}
              className="w-full py-3 text-sm transition-colors"
              style={{ color: 'rgba(255,255,255,0.6)' }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* FAB — mobile only */}
      <button
        onClick={() => setShowPicker(true)}
        className="md:hidden fixed z-40 flex items-center justify-center rounded-full shadow-xl transition-all active:scale-95"
        style={{
          width: 64, height: 64,
          right: 20,
          bottom: 'max(calc(env(safe-area-inset-bottom) + 20px), 28px)',
          backgroundColor: '#f0407a',
          boxShadow: '0 4px 24px rgba(240,64,122,0.45)',
          color: '#fff',
        }}
        aria-label="New workout"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      </button>

      <OverflowSheet
        isOpen={showOverflow}
        onClose={() => setShowOverflow(false)}
        onExport={() => { exportWorkouts(workouts, schedule, sessions); setLastBackupAt(Date.now()); setShowOverflow(false) }}
        onImport={() => { importInputRef.current?.click(); setShowOverflow(false) }}
        onDeduplicate={handleDeduplicate}
        onSettings={() => { setShowOverflow(false); setShowSettings(true) }}
        onReminders={() => { setShowOverflow(false); setShowReminders(true) }}
        onWarmups={() => { setShowOverflow(false); setShowWarmups(true) }}
      />

      <RemindersSheet isOpen={showReminders} onClose={() => setShowReminders(false)} />
      <WarmupTemplatesSheet isOpen={showWarmups} onClose={() => setShowWarmups(false)} />

      <SettingsSheet isOpen={showSettings} onClose={() => setShowSettings(false)} />

      <TypePickerSheet isOpen={showPicker} onClose={() => setShowPicker(false)} onCreate={handleCreate} />

      {(() => {
        // A planned day earlier this week with nothing logged can be marked done from its sheet
        const d = schedulingDay ? weekDays(sessions, schedule, now).find((x) => x.key === schedulingDay) : undefined
        const w = d?.status === 'missed' ? workouts.find((x) => x.id === d.workoutId) : undefined
        return (
          <SchedulingSheet
            day={schedulingDay}
            onClose={() => setSchedulingDay(null)}
            markDone={w && d ? { workout: w, onMark: () => { setSchedulingDay(null); setMarkDone({ workoutId: w.id, date: d.date }) } } : undefined}
          />
        )
      })()}

      {(() => {
        const w = markDone ? workouts.find((x) => x.id === markDone.workoutId) : undefined
        return w && markDone ? (
          <MarkDoneSheet
            workout={w}
            date={markDone.date}
            now={now}
            sessions={sessions}
            onSave={(session) => { recordSession(session); setMarkDone(null) }}
            onClose={() => setMarkDone(null)}
          />
        ) : null
      })()}
    </div>
  )
}
