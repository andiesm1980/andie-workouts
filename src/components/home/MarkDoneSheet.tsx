'use client'

import { useState } from 'react'
import type { CompletedSession, TrackedWith, Workout } from '@/types/workout'
import { accentText, computeTotalTime, computeWarmupTime } from '@/lib/workoutUtils'
import { dayOfWeek, dayStart, weekStart } from '@/lib/week'
import { CheckIcon } from '@/components/timer/icons'

const TRACKED: { value: TrackedWith; label: string }[] = [
  { value: 'watch', label: 'Watch' },
  { value: 'treadmill', label: 'Treadmill' },
  { value: 'other', label: 'Other' },
]

function dayLabel(date: number, today: number): string {
  const d = new Date(date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).replace(',', '')
  if (date === today) return `Today, ${d}`
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  if (date === yesterday.getTime()) return `Yesterday, ${d}`
  return d
}

function Stepper({ value, onChange, step, min, max, unit, decimals = 0, label }: {
  value: number; onChange: (v: number) => void; step: number; min: number; max: number; unit: string; decimals?: number; label: string
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step))
  return (
    <div className="flex items-center rounded-2xl" style={{ backgroundColor: 'rgba(255,255,255,0.07)' }}>
      <button onClick={() => onChange(clamp(value - step))} aria-label={`Less ${label}`}
        className="w-12 h-12 flex items-center justify-center text-white text-2xl font-light">−</button>
      <label className="flex items-baseline justify-center gap-1 w-24">
        <input
          type="number" inputMode={decimals ? 'decimal' : 'numeric'} step={step} min={min} max={max}
          value={decimals ? value.toFixed(decimals) : value}
          onChange={(e) => { const v = parseFloat(e.target.value); if (!isNaN(v)) onChange(Math.min(max, Math.max(min, v))) }}
          aria-label={label}
          className="w-14 bg-transparent text-white text-lg font-bold text-right tabular-nums focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <span className="text-white text-lg font-bold">{unit}</span>
      </label>
      <button onClick={() => onChange(clamp(value + step))} aria-label={`More ${label}`}
        className="w-12 h-12 flex items-center justify-center text-white text-2xl font-light">+</button>
    </div>
  )
}

interface Props {
  workout: Workout
  date: number // local midnight of the day to mark (today or earlier this week)
  now: number
  sessions: CompletedSession[]
  onSave: (session: Omit<CompletedSession, 'id'>) => void
  onClose: () => void
}

// "Run done": log a workout tracked outside the app (watch, treadmill…)
export function MarkDoneSheet({ workout, date: initialDate, now, sessions, onSave, onClose }: Props) {
  const today = dayStart(now)
  const accent = workout.accentColor ?? '#f0407a'
  // Start from what was logged last time for this workout, else the plan's estimate
  const last = sessions.find((s) => s.workoutId === workout.id && s.source === 'manual' && s.durationSeconds > 0)
  const estimate = Math.max(5, Math.round((computeTotalTime(workout) + computeWarmupTime(workout)) / 60 / 5) * 5)
  const [date, setDate] = useState(initialDate)
  const [minutes, setMinutes] = useState(last ? Math.round(last.durationSeconds / 60) : estimate)
  const [km, setKm] = useState(last?.distanceKm ?? 5)
  const [tracked, setTracked] = useState<TrackedWith>(last?.trackedWith ?? 'watch')

  // Today and the days before it this week
  const monday = weekStart(now)
  const days = Array.from({ length: 7 }, (_, i) => dayOfWeek(monday, i)).filter((d) => d <= today).reverse()

  const save = (withDetails: boolean) => {
    onSave({
      workoutId: workout.id,
      workoutName: workout.name,
      // Today: the actual time; an earlier day: midday, so it lands on that day
      date: date === today ? Date.now() : date + 12 * 3_600_000,
      durationSeconds: withDetails ? minutes * 60 : 0,
      source: 'manual',
      ...(withDetails ? { trackedWith: tracked, distanceKm: Math.round(km * 10) / 10 } : {}),
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center md:justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.6)' }} onClick={onClose}>
      <div className="w-full md:max-w-md rounded-t-3xl md:rounded-3xl px-5 pt-3 max-h-[92vh] overflow-y-auto"
        style={{ backgroundColor: '#1b1b25', paddingBottom: 'max(env(safe-area-inset-bottom), 20px)' }}
        onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`${workout.name} done`}>
        <div className="w-10 h-1 rounded-full mx-auto mb-5" style={{ backgroundColor: 'rgba(255,255,255,0.25)' }} />

        <div className="flex items-center gap-4 mb-5">
          <div className="w-14 h-14 rounded-full flex items-center justify-center shrink-0" style={{ backgroundColor: accent }}>
            <CheckIcon size={26} color={accentText(accent)} stroke={3} />
          </div>
          <div className="min-w-0">
            <p className="text-white font-black text-2xl leading-tight">{workout.name} done</p>
            <p className="text-white/75 text-[15px] mt-0.5">Counts for this week and your streak</p>
          </div>
        </div>

        <div className="flex items-center justify-between py-3 border-b" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
          <span className="text-white text-[17px]">Day</span>
          <select value={date} onChange={(e) => setDate(Number(e.target.value))} aria-label="Day"
            className="h-12 px-4 rounded-2xl text-white text-[17px] font-bold focus:outline-none [color-scheme:dark] text-right"
            style={{ backgroundColor: 'rgba(255,255,255,0.07)' }}>
            {days.map((d) => <option key={d} value={d}>{dayLabel(d, today)}</option>)}
          </select>
        </div>

        <div className="flex items-center justify-between py-3 border-b" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
          <span><span className="block text-white text-[17px]">Time</span><span className="block text-white/60 text-sm">Optional</span></span>
          <Stepper value={minutes} onChange={setMinutes} step={1} min={1} max={600} unit="min" label="time in minutes" />
        </div>

        <div className="flex items-center justify-between py-3 border-b" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
          <span><span className="block text-white text-[17px]">Distance</span><span className="block text-white/60 text-sm">Optional</span></span>
          <Stepper value={km} onChange={setKm} step={0.5} min={0.5} max={100} unit="km" decimals={1} label="distance in km" />
        </div>

        <p className="text-white text-[17px] mt-4 mb-2.5">Tracked with</p>
        <div className="grid grid-cols-3 gap-2.5">
          {TRACKED.map((t) => {
            const on = tracked === t.value
            return (
              <button key={t.value} onClick={() => setTracked(t.value)} aria-pressed={on}
                className="rounded-full font-semibold text-base transition-colors"
                style={{ minHeight: 44, backgroundColor: on ? `${accent}33` : 'rgba(255,255,255,0.07)', border: `2px solid ${on ? accent : 'transparent'}`, color: on ? '#ffffff' : 'rgba(255,255,255,0.85)' }}>
                {t.label}
              </button>
            )
          })}
        </div>

        <button onClick={() => save(true)} className="w-full rounded-full font-bold text-lg mt-5 transition-transform active:scale-[0.98]"
          style={{ height: 56, backgroundColor: accent, color: accentText(accent) }}>
          Save
        </button>
        <button onClick={() => save(false)} className="w-full text-white/80 font-semibold text-base mt-1" style={{ minHeight: 48 }}>
          Save without details
        </button>
      </div>
    </div>
  )
}
