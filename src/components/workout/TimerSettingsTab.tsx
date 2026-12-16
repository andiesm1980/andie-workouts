'use client'

import { useState } from 'react'
import type { Workout, ExerciseGroup } from '@/types/workout'
import { accentText } from '@/lib/workoutUtils'
import { DEFAULT_REPS } from '@/lib/exerciseModel'
import { StepInput } from './StepInput'

interface Props {
  workout: Workout
  onChange: (updates: Partial<Workout>) => void
}

function Row({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div
      className="flex items-center justify-between"
      style={{ paddingTop: 18, paddingBottom: 18, borderBottom: '1px solid rgba(255,255,255,0.07)' }}
    >
      <span className="text-white text-base">{label}</span>
      {children}
    </div>
  )
}

function SectionTitle({ color, children }: { color: string; children: React.ReactNode }) {
  return <p className="text-[13px] font-bold tracking-[0.1em] uppercase pt-7" style={{ color }}>{children}</p>
}

// Workout Builder defaults are only for new exercises/supersets. Existing ones that were still
// following a default get the old value written in first, so changing the default leaves them alone.
function freezeDefaults(workout: Workout, updates: Partial<Workout>): Partial<Workout> {
  const groups = workout.exerciseGroups ?? []
  const touchesEx = 'workTime' in updates || 'restTime' in updates
  const touchesGroup = 'rounds' in updates || 'cycleBreak' in updates
  if (!touchesEx && !touchesGroup) return updates
  const exerciseGroups: ExerciseGroup[] = groups.map((g) => ({
    ...g,
    ...('rounds' in updates && g.rounds === undefined ? { rounds: workout.rounds } : {}),
    ...('cycleBreak' in updates && g.restAfter === undefined ? { restAfter: workout.cycleBreak } : {}),
    exercises: g.exercises.map((e) => ({
      ...e,
      ...('workTime' in updates && e.workTime === undefined ? { workTime: workout.workTime } : {}),
      ...('restTime' in updates && e.restTime === undefined ? { restTime: workout.restTime } : {}),
    })),
  }))
  return { ...updates, exerciseGroups }
}

// 44×26 track inside a 44px-tall hit area
function Switch({ on, color, label, onChange }: { on: boolean; color: string; label: string; onChange: (v: boolean) => void }) {
  return (
    <button onClick={() => onChange(!on)} role="switch" aria-checked={on} aria-label={label}
      className="relative shrink-0 flex items-center -my-2" style={{ width: 44, height: 44 }}>
      <span className="absolute inset-x-0 rounded-full transition-colors duration-200" style={{ height: 26, top: 9, backgroundColor: on ? color : 'rgba(255,255,255,0.12)' }} />
      <span className="absolute rounded-full transition-all duration-200" style={{ width: 20, height: 20, top: 12, backgroundColor: '#fff', left: on ? 21 : 3 }} />
    </button>
  )
}

export function TimerSettingsTab({ workout, onChange }: Props) {
  const [setsEnabled, setSetsEnabled] = useState(
    (workout.rounds || 1) > 1 || (workout.cycleBreak || 0) > 0
  )
  const [warmCoolOpen, setWarmCoolOpen] = useState((workout.cooldown || 0) > 0)

  const isRun = workout.type === 'run'
  const isHiit = workout.type === 'hiit'
  const ACCENT_COLORS = ['#f0407a', '#4e8fff', '#ff6b2b', '#84cc16', '#a87dff']
  const activeAccent = workout.accentColor ?? '#f0407a'

  // 32px swatches in 44px tap areas
  const colourRow = (
    <div className="flex items-center justify-between py-3" style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
      <span className="text-white text-base">Colour</span>
      <div className="flex">
        {ACCENT_COLORS.map((c) => (
          <button key={c} onClick={() => onChange({ accentColor: c })} aria-label={`Accent colour ${c}`} aria-pressed={activeAccent === c}
            className="w-11 h-11 flex items-center justify-center transition-transform active:scale-90">
            <span className="rounded-full" style={{
              width: 32, height: 32, backgroundColor: c,
              outline: activeAccent === c ? '2.5px solid rgba(255,255,255,0.9)' : '2.5px solid transparent',
              outlineOffset: 2, opacity: activeAccent === c ? 1 : 0.6,
            }} />
          </button>
        ))}
      </div>
    </div>
  )

  const coolDownAndToggles = (
    <>
      {/* Add cool down */}
      <button
        onClick={() => setWarmCoolOpen((o) => !o)}
        className="flex items-center gap-3 w-full transition-opacity hover:opacity-80"
        style={{ paddingTop: 22, paddingBottom: warmCoolOpen ? 4 : 22 }}
      >
        <div className="flex items-center justify-center rounded-full shrink-0" style={{ width: 28, height: 28, border: '1.5px solid rgba(255,255,255,0.45)' }}>
          <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: 18, lineHeight: 1 }}>{warmCoolOpen ? '−' : '+'}</span>
        </div>
        <span className="text-base" style={{ color: 'rgba(255,255,255,0.7)' }}>Add cool down</span>
      </button>
      {warmCoolOpen && (
        <Row label="Cool down">
          <StepInput value={workout.cooldown || 0} onChange={(v) => onChange({ cooldown: v })} min={0} max={600} step={5} format="time" />
        </Row>
      )}
      <Row label={
        <span>
          Auto-start
          <span className="block text-xs font-normal mt-0.5" style={{ color: 'rgba(255,255,255,0.6)' }}>Begin immediately when opened</span>
        </span>
      }>
        <Switch on={!!workout.autoStart} color={activeAccent} label="Auto-start" onChange={(v) => onChange({ autoStart: v })} />
      </Row>
      <Row label={
        <span>
          Track outside the app
          <span className="block text-xs font-normal mt-0.5" style={{ color: 'rgba(255,255,255,0.6)' }}>Mark it as done after using your watch or treadmill</span>
        </span>
      }>
        <Switch on={!!workout.trackOutside} color={activeAccent} label="Track outside the app" onChange={(v) => onChange({ trackOutside: v })} />
      </Row>
    </>
  )

  // ── Workout Builder: Settings tab ──────────────────────────────────────
  if (workout.type === 'circuit') {
    const change = (updates: Partial<Workout>) => onChange(freezeDefaults(workout, updates))
    const byReps = workout.defaultMode === 'reps'
    return (
      <div className="px-5 pb-8">
        {colourRow}
        <Row label="Preparation time">
          <StepInput value={workout.warmup} onChange={(v) => onChange({ warmup: v })} min={0} max={300} step={5} format="time" />
        </Row>

        <SectionTitle color={activeAccent}>Defaults for new exercises</SectionTitle>
        <p className="text-white/70 text-[15px] leading-snug mt-1 pb-2" style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
          New exercises start with these values. You can still change each exercise later.
        </p>
        <Row label="Measure by">
          <div className="flex p-1 rounded-[14px]" style={{ backgroundColor: 'rgba(255,255,255,0.06)' }} role="radiogroup" aria-label="Measure by">
            {(['time', 'reps'] as const).map((m) => {
              const on = (workout.defaultMode ?? 'time') === m
              return (
                <button key={m} role="radio" aria-checked={on} onClick={() => onChange({ defaultMode: m })}
                  className="h-11 px-6 rounded-[10px] text-base font-bold transition-colors"
                  style={{ backgroundColor: on ? activeAccent : 'transparent', color: on ? accentText(activeAccent) : 'rgba(255,255,255,0.7)' }}>
                  {m === 'time' ? 'Time' : 'Reps'}
                </button>
              )
            })}
          </div>
        </Row>
        {byReps ? (
          <Row label="Repetitions">
            <StepInput value={workout.defaultReps ?? DEFAULT_REPS} onChange={(v) => onChange({ defaultReps: v })} min={1} max={100} step={1} format="count" />
          </Row>
        ) : (
          <Row label="Work time">
            <StepInput value={workout.workTime} onChange={(v) => change({ workTime: v })} min={5} max={3600} step={5} format="time" />
          </Row>
        )}
        <Row label="Rest">
          <StepInput value={workout.restTime} onChange={(v) => change({ restTime: v })} min={0} max={3600} step={5} format="time" />
        </Row>

        <SectionTitle color="#4e8fff">Supersets</SectionTitle>
        <Row label="Rounds">
          <StepInput value={workout.rounds} onChange={(v) => change({ rounds: v })} min={1} max={99} step={1} format="count" />
        </Row>
        <Row label="Superset rest">
          <StepInput value={workout.cycleBreak || 0} onChange={(v) => change({ cycleBreak: v })} min={0} max={600} step={5} format="time" />
        </Row>

        {coolDownAndToggles}
      </div>
    )
  }

  return (
    <div className="px-5 pb-8">
      {colourRow}

      <Row label={isRun ? 'Default step' : 'Work time'}>
        <StepInput value={workout.workTime} onChange={(v) => onChange({ workTime: v })}
          min={5} max={3600} step={5} format="time" />
      </Row>

      {!isRun && (
        <Row label="Rest">
          <StepInput value={workout.restTime} onChange={(v) => onChange({ restTime: v })}
            min={0} max={3600} step={5} format="time" />
        </Row>
      )}

      {workout.type === 'hiit' && (
        <Row label="Intervals per round">
          <StepInput value={workout.intervals || 1} onChange={(v) => onChange({ intervals: v })}
            min={1} max={20} step={1} format="count" />
        </Row>
      )}

      <Row label={isHiit ? 'Preparation time' : 'Get ready'}>
        <StepInput value={workout.warmup} onChange={(v) => onChange({ warmup: v })}
          min={0} max={300} step={5} format="time" />
      </Row>

      {/* Sets + Break with connector */}
      <div className="relative">
        {/* Vertical connector line */}
        {setsEnabled && (
          <div
            className="absolute rounded-full"
            style={{
              left: 11,
              top: 56,
              width: 1.5,
              height: 52,
              backgroundColor: 'rgba(255,255,255,0.18)',
            }}
          />
        )}

        {/* Sets row */}
        <div
          className="flex items-center justify-between"
          style={{ paddingTop: 18, paddingBottom: 18, borderBottom: setsEnabled ? 'none' : '1px solid rgba(255,255,255,0.07)' }}
        >
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                const next = !setsEnabled
                setSetsEnabled(next)
                if (!next) onChange({ rounds: 1, cycleBreak: 0 })
              }}
              className="flex items-center justify-center shrink-0 -m-2.5 w-11 h-11"
              aria-label={setsEnabled ? 'Turn off sets' : 'Turn on sets'}
              aria-pressed={setsEnabled}
            >
              <span className="flex items-center justify-center rounded-full" style={{ width: 24, height: 24, border: '1.5px solid rgba(255,255,255,0.45)' }}>
                {setsEnabled && (
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth="2.5" strokeLinecap="round">
                    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                )}
              </span>
            </button>
            <span className="text-white text-base">{isRun ? 'Repeats' : 'Rounds'}</span>
          </div>
          <StepInput
            value={workout.rounds}
            onChange={(v) => { setSetsEnabled(true); onChange({ rounds: v }) }}
            min={1} max={99} step={1} format="count"
          />
        </div>

        {/* Break row */}
        {setsEnabled && (
          <div
            className="flex items-center justify-between"
            style={{ paddingTop: 18, paddingBottom: 18, borderBottom: '1px solid rgba(255,255,255,0.07)', paddingLeft: 0 }}
          >
            <div className="flex items-center gap-3" style={{ paddingLeft: 0 }}>
              {/* L-connector */}
              <div className="flex items-center shrink-0" style={{ width: 24, paddingLeft: 10 }}>
                <svg width="14" height="20" viewBox="0 0 14 20" fill="none">
                  <path d="M4 0 L4 10 Q4 16 10 16" stroke="rgba(255,255,255,0.18)" strokeWidth="1.5" strokeLinecap="round" fill="none" />
                </svg>
              </div>
              <span className="text-white text-base">{isHiit ? 'Rest after round' : 'Break'}</span>
            </div>
            <StepInput
              value={workout.cycleBreak || 0}
              onChange={(v) => onChange({ cycleBreak: v })}
              min={0} max={600} step={5} format="time"
            />
          </div>
        )}
      </div>

      {coolDownAndToggles}
    </div>
  )
}
