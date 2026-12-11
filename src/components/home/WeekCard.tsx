'use client'

import type { CompletedSession, Workout } from '@/types/workout'
import { dayStart, weekDays, weekProgress, type WeekDay } from '@/lib/week'
import { CheckIcon, CloseIcon, FlameIcon } from '@/components/timer/icons'

const LETTER: Record<string, string> = { mon: 'M', tue: 'T', wed: 'W', thu: 'T', fri: 'F', sat: 'S', sun: 'S' }
const NAME: Record<string, string> = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' }

const MoonIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
)

export function StreakPill({ weeks }: { weeks: number }) {
  if (weeks <= 0) return null
  return (
    <span className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full font-bold text-sm shrink-0 whitespace-nowrap"
      style={{ backgroundColor: 'rgba(251,191,36,0.14)', color: '#fcd34d' }}
      aria-label={`Streak: ${weeks} ${weeks === 1 ? 'week' : 'weeks'}`}>
      <FlameIcon size={15} /> {weeks} {weeks === 1 ? 'week' : 'weeks'}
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

  // Circles drop to 24px when the card is under 320px wide (304px inside its 8px padding)
  return (
    <div className="@container rounded-3xl px-2 pt-4 pb-2" style={{ backgroundColor: '#1b1b25', border: '1px solid rgba(255,255,255,0.06)' }}>
      <div className="flex items-baseline justify-between px-3">
        <p className="text-white font-bold text-base">This week</p>
        {progress.planned > 0 && (
          <p className="text-white/70 text-sm"><span className="text-white font-bold">{progress.done}</span> of {progress.planned} done</p>
        )}
      </div>
      <div className="flex gap-0.5 mt-3">
        {days.map((d) => {
          const c = d.status === 'done' ? accentOf(doneWorkout(d)) ?? '#ffffff' : accentOf(d.workoutId)
          return (
            <button key={d.key} onClick={() => onDay(d.key)} aria-label={describe(d)}
              className="flex-[1_1_0] min-w-0 h-16 flex flex-col items-center justify-center gap-2 rounded-2xl transition-colors active:bg-white/10"
              style={{ backgroundColor: d.isToday ? 'rgba(255,255,255,0.08)' : 'transparent' }}>
              <span className="text-[13px] font-bold" style={{ color: d.isToday ? '#fff' : 'rgba(255,255,255,0.7)' }}>{LETTER[d.key]}</span>
              <span className="flex items-center justify-center rounded-full shrink-0 w-[26px] h-[26px] @max-[303px]:w-6 @max-[303px]:h-6" style={{
                backgroundColor: d.status === 'done' ? c : 'transparent',
                border: d.status === 'done' || d.status === 'rest' ? 'none'
                  : d.status === 'missed' ? `2px dashed ${c ?? 'rgba(255,255,255,0.4)'}`
                  : d.status === 'today' ? `3px solid ${c ?? '#ffffff'}`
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
    </div>
  )
}
