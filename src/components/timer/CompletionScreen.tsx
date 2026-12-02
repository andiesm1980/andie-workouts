'use client'

import { useMemo, useState } from 'react'
import { useWorkoutStore } from '@/store/workoutStore'
import type { Feeling, Workout } from '@/types/workout'
import { computeWeeklyStreak, weekDays, weekProgress, DAY_KEYS } from '@/lib/week'
import { CheckIcon, FlameIcon } from './icons'

const DONE = '#4ade80'
const DAY_NAME: Record<string, string> = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' }
const FEELINGS: { value: Feeling; label: string }[] = [
  { value: 'easy', label: 'Easy' },
  { value: 'right', label: 'Just right' },
  { value: 'hard', label: 'Hard' },
]

function fmtTime(sec: number): string {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60
  return h > 0 ? `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}` : `${m}:${s.toString().padStart(2, '0')}`
}

interface Props {
  workout: Workout
  sessionId: string
  totalSeconds: number
  exercises: number
  exercisesLabel: string
  rounds: number
  onRestart: () => void
  onDone: () => void
}

export function CompletionScreen({ workout, sessionId, totalSeconds, exercises, exercisesLabel, rounds, onRestart, onDone }: Props) {
  const { sessions, schedule, workouts, updateSession } = useWorkoutStore()
  const feeling = sessions.find((s) => s.id === sessionId)?.feeling
  // Frozen at mount so the screen doesn't shift if it stays open past midnight
  const [now] = useState(() => Date.now())

  const week = useMemo(() => {
    const days = weekDays(sessions, schedule, now)
    const progress = weekProgress(sessions, schedule, now)
    const streak = computeWeeklyStreak(sessions, schedule, now)
    const todayIdx = days.findIndex((d) => d.isToday)
    const next = days.slice(todayIdx + 1).find((d) => d.workoutId && !d.done)
    return { days, progress, streak, next }
  }, [sessions, schedule, now])

  const todayKey = DAY_KEYS[(new Date(now).getDay() + 6) % 7]
  const colorOf = (id?: string) => workouts.find((w) => w.id === id)?.accentColor ?? '#f0407a'
  const planned = week.days.filter((d) => d.workoutId)

  return (
    <div className="flex flex-col h-[100dvh] overflow-y-auto" style={{ backgroundColor: '#12121a' }}>
      <div className="flex-1 w-full max-w-md mx-auto flex flex-col px-5"
        style={{ paddingTop: 'max(env(safe-area-inset-top), 40px)', paddingBottom: 'max(env(safe-area-inset-bottom), 24px)' }}>

        <div className="flex flex-col items-center text-center">
          <div className="w-24 h-24 rounded-full flex items-center justify-center" style={{ backgroundColor: DONE, boxShadow: `0 0 48px ${DONE}55` }}>
            <CheckIcon size={44} color="#0a0a14" stroke={3} />
          </div>
          <h1 className="text-white font-black tracking-tight mt-6" style={{ fontSize: 34 }}>{DAY_NAME[todayKey]} done</h1>
          <p className="text-white/70 mt-1 text-base">{workout.name}</p>
        </div>

        <div className="grid grid-cols-3 gap-2.5 mt-7">
          {[
            { value: fmtTime(totalSeconds), label: 'time' },
            { value: String(exercises), label: exercisesLabel },
            { value: String(rounds), label: rounds === 1 ? 'round' : 'rounds' },
          ].map((t) => (
            <div key={t.label} className="rounded-2xl py-4 flex flex-col items-center" style={{ backgroundColor: '#1b1b25' }}>
              <span className="text-white font-black tabular-nums" style={{ fontSize: 26 }}>{t.value}</span>
              <span className="text-white/70 text-sm mt-0.5">{t.label}</span>
            </div>
          ))}
        </div>

        {/* This week */}
        <div className="rounded-2xl px-4 py-4 mt-3" style={{ backgroundColor: '#1b1b25' }}>
          {week.progress.planned > 0 ? (
            <>
              <div className="flex items-center justify-between gap-3">
                <p className="text-white font-bold text-base">This week · {week.progress.done} of {week.progress.planned}</p>
                {week.streak > 0 && (
                  <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-bold shrink-0" style={{ backgroundColor: 'rgba(251,191,36,0.15)', color: '#fbbf24' }}>
                    <FlameIcon size={14} /> {week.streak} {week.streak === 1 ? 'week' : 'weeks'}
                  </span>
                )}
              </div>
              <div className="flex gap-1.5 mt-3" role="img" aria-label={`${week.progress.done} of ${week.progress.planned} planned workouts done this week`}>
                {planned.map((d) => (
                  <div key={d.key} className="flex-1 h-2.5 rounded-full"
                    style={{ backgroundColor: d.done ? colorOf(d.workoutId) : 'rgba(255,255,255,0.12)', outline: d.status === 'missed' ? '1px dashed rgba(255,255,255,0.35)' : undefined }} />
                ))}
              </div>
              <p className="text-white/70 text-sm mt-3">
                {week.next ? `Next: ${DAY_NAME[week.next.key]}` : week.progress.left === 0 ? 'Nothing left planned this week' : ''}
              </p>
            </>
          ) : (
            <p className="text-white/70 text-sm">Plan your week from the home screen to track a weekly streak.</p>
          )}
        </div>

        <p className="text-white font-bold text-base mt-6 mb-2.5">How did it feel?</p>
        <div className="grid grid-cols-3 gap-2.5">
          {FEELINGS.map((f) => {
            const on = feeling === f.value
            return (
              <button key={f.value} onClick={() => updateSession(sessionId, { feeling: on ? undefined : f.value })}
                aria-pressed={on}
                className="rounded-2xl font-semibold text-base transition-all active:scale-95"
                style={{ height: 56, backgroundColor: on ? `${DONE}22` : '#1b1b25', color: on ? DONE : 'rgba(255,255,255,0.9)', border: `2px solid ${on ? DONE : 'transparent'}` }}>
                {f.label}
              </button>
            )
          })}
        </div>

        <div className="flex-1 min-h-8" />

        <button onClick={onDone} className="w-full rounded-full font-bold text-lg transition-all active:scale-[0.98]"
          style={{ height: 64, backgroundColor: DONE, color: '#0a0a14', boxShadow: `0 8px 28px ${DONE}40` }}>
          Done
        </button>
        <button onClick={onRestart} className="w-full text-white/70 text-sm font-medium mt-2" style={{ minHeight: 44 }}>
          Restart workout
        </button>
      </div>
    </div>
  )
}
