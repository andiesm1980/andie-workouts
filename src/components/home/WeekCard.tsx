'use client'

import type { CompletedSession, Workout } from '@/types/workout'
import { dayStart, weekDays, weekProgress, type WeekDay } from '@/lib/week'
import { CheckIcon, CloseIcon, FlameIcon } from '@/components/timer/icons'

const LETTER: Record<string, string> = { mon: 'M', tue: 'T', wed: 'W', thu: 'T', fri: 'F', sat: 'S', sun: 'S' }
const NAME: Record<string, string> = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' }

const MoonIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
)

export function StreakPill({ weeks, size = 'md' }: { weeks: number; size?: 'sm' | 'md' }) {
  if (weeks <= 0) return null
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full font-bold shrink-0 ${size === 'sm' ? 'px-2.5 py-1 text-[13px]' : 'px-3.5 py-2 text-sm'}`}
      style={{ backgroundColor: 'rgba(251,191,36,0.15)', color: '#fbbf24' }}
      aria-label={`Streak: ${weeks} ${weeks === 1 ? 'week' : 'weeks'}`}>
      <FlameIcon size={size === 'sm' ? 13 : 15} /> {weeks} {weeks === 1 ? 'week' : 'weeks'}
    </span>
  )
}

interface Props {
  sessions: CompletedSession[]
  schedule: Record<string, string>
  workouts: Workout[]
  now: number
  onDay: (key: string) => void
}

// "This week" card: one tappable day per column showing its status; tapping plans the day
export function WeekCard({ sessions, schedule, workouts, now, onDay }: Props) {
  const days = weekDays(sessions, schedule, now)
  const progress = weekProgress(sessions, schedule, now)
  const accentOf = (id?: string) => (id ? workouts.find((w) => w.id === id)?.accentColor ?? '#f0407a' : undefined)
  // Colour of a done day: the workout actually trained that day, else the planned one
  const doneWorkout = (d: WeekDay) => sessions.find((s) => dayStart(s.date) === d.date)?.workoutId ?? d.workoutId

  const describe = (d: WeekDay) => {
    const w = workouts.find((x) => x.id === d.workoutId)
    const what = d.status === 'rest' ? 'rest day' : w ? w.name : 'nothing planned'
    const state = { done: 'done', missed: 'missed', today: 'today', pending: 'planned', rest: '', free: '' }[d.status]
    return `${NAME[d.key]}: ${what}${state ? `, ${state}` : ''}. Tap to plan.`
  }

  return (
    <div className="rounded-3xl px-4 pt-4 pb-3" style={{ backgroundColor: '#1b1b25', border: '1px solid rgba(255,255,255,0.06)' }}>
      <div className="flex items-baseline justify-between px-1">
        <p className="text-white font-bold text-base">This week</p>
        {progress.planned > 0 && (
          <p className="text-white/70 text-sm"><span className="text-white font-bold">{progress.done}</span> of {progress.planned} done</p>
        )}
      </div>
      <div className="flex justify-between mt-3">
        {days.map((d) => {
          const c = d.status === 'done' ? accentOf(doneWorkout(d)) ?? '#ffffff' : accentOf(d.workoutId)
          return (
            <button key={d.key} onClick={() => onDay(d.key)} aria-label={describe(d)}
              className="flex flex-col items-center justify-center gap-2 rounded-2xl transition-colors active:bg-white/10"
              style={{ minWidth: 44, minHeight: 64, backgroundColor: d.isToday ? 'rgba(255,255,255,0.08)' : 'transparent' }}>
              <span className="text-[13px] font-bold" style={{ color: d.isToday ? '#fff' : 'rgba(255,255,255,0.7)' }}>{LETTER[d.key]}</span>
              <span className="flex items-center justify-center rounded-full" style={{
                width: 28, height: 28,
                backgroundColor: d.status === 'done' ? c : 'transparent',
                border: d.status === 'done' || d.status === 'rest' ? 'none'
                  : d.status === 'missed' ? `2px dashed ${c ?? 'rgba(255,255,255,0.4)'}`
                  : d.status === 'today' ? `2.5px solid ${c ?? '#ffffff'}`
                  : d.status === 'pending' ? `2px solid ${c}`
                  : '2px solid rgba(255,255,255,0.18)',
              }}>
                {d.status === 'done' && <CheckIcon size={15} color="#0a0a14" stroke={3.2} />}
                {d.status === 'missed' && <CloseIcon size={12} color={c ?? 'rgba(255,255,255,0.6)'} />}
                {d.status === 'today' && <span className="rounded-full" style={{ width: 10, height: 10, backgroundColor: c ?? '#ffffff' }} />}
                {d.status === 'rest' && <MoonIcon />}
              </span>
            </button>
          )
        })}
      </div>
      <p className="text-white/60 text-xs text-center mt-1.5">Tap a day to plan it</p>
    </div>
  )
}
