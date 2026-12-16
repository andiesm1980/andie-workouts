'use client'

import { useState } from 'react'
import type { Exercise, ExerciseMode, RoundSet } from '@/types/workout'
import { accentText } from '@/lib/workoutUtils'
import {
  DEFAULT_REPS, disablePerRound, enablePerRound, exerciseMode, parseDuration, parseReps, parseWeight, pillText,
} from '@/lib/exerciseModel'

const CARD_BG = '#1d1d28'
const FIELD_BG = 'rgba(255,255,255,0.07)'
const DIVIDER = '1px solid rgba(255,255,255,0.08)'

const fmtTime = (sec: number) => `${Math.floor(sec / 60)}:${(sec % 60).toString().padStart(2, '0')}`
const fmtKg = (v: number | undefined) => (v === undefined ? '' : String(v))

export const ClockIcon = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2" />
  </svg>
)
export const RepsIcon = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
    <path d="M5 7v10M9.5 7v10M14 7v10M18.5 7v10" />
  </svg>
)

// Number field that accepts free typing and commits on blur / Enter; invalid input reverts
function NumberField({ value, onCommit, inputMode, ariaLabel, placeholder, className = '' }: {
  value: string
  onCommit: (raw: string) => boolean // false = rejected: the field shows the stored value again
  inputMode: 'decimal' | 'numeric' | 'text'
  ariaLabel: string
  placeholder?: string
  className?: string
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft !== null) onCommit(draft)
    setDraft(null)
  }
  return (
    <input
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur() } }}
      inputMode={inputMode}
      aria-label={ariaLabel}
      placeholder={placeholder}
      className={`bg-transparent text-white text-center font-bold tabular-nums focus:outline-none placeholder-white/40 ${className}`}
    />
  )
}

// − value + with 46px buttons; the value itself is editable
function Stepper({ value, onCommit, onStep, inputMode, ariaLabel, placeholder }: {
  value: string; onCommit: (raw: string) => boolean; onStep: (dir: 1 | -1) => void
  inputMode: 'decimal' | 'numeric' | 'text'; ariaLabel: string; placeholder?: string
}) {
  return (
    <div className="flex items-center rounded-2xl shrink-0" style={{ backgroundColor: FIELD_BG }}>
      <button onClick={() => onStep(-1)} aria-label={`Less ${ariaLabel}`} className="flex items-center justify-center text-white text-2xl font-light" style={{ width: 46, height: 46 }}>−</button>
      <NumberField value={value} onCommit={onCommit} inputMode={inputMode} ariaLabel={ariaLabel} placeholder={placeholder} className="w-16 text-lg" />
      <button onClick={() => onStep(1)} aria-label={`More ${ariaLabel}`} className="flex items-center justify-center text-white text-2xl font-light" style={{ width: 46, height: 46 }}>+</button>
    </div>
  )
}

interface Props {
  ex: Exercise
  rounds: number            // this superset's rounds
  defaultWorkTime: number   // workout.workTime
  defaultReps?: number      // workout.defaultReps
  accent: string
  open: boolean
  onToggle: () => void
  onChange: (next: Exercise) => void
  onDelete: () => void
  handle: React.ReactNode   // drag handle (32×44)
  name: React.ReactNode     // name, tappable to rename
}

// One Workout Builder exercise: a row with a mode pill that opens into an edit card
export function BuilderExercise({ ex, rounds, defaultWorkTime, defaultReps, accent, open, onToggle, onChange, onDelete, handle, name }: Props) {
  const [noteOpen, setNoteOpen] = useState(false)
  const mode = exerciseMode(ex)
  const isReps = mode === 'reps'
  const soft = `color-mix(in srgb, ${accent} 70%, #ffffff)`

  const pill = (
    <button
      onClick={onToggle}
      aria-expanded={open}
      aria-label={`${isReps ? 'Reps' : 'Time'}: ${pillText(ex, defaultWorkTime)}. ${open ? 'Close' : 'Edit'}`}
      className="shrink-0 h-9 px-3.5 rounded-full flex items-center gap-1.5 text-[15px] font-bold tabular-nums transition-colors"
      style={open
        ? { backgroundColor: accent, color: accentText(accent) }
        : isReps ? { backgroundColor: `${accent}26`, color: soft } : { backgroundColor: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.9)' }}
    >
      {isReps ? <RepsIcon /> : <ClockIcon />}
      {pillText(ex, defaultWorkTime)}
    </button>
  )

  const row = (
    <div className="flex items-center gap-2 min-h-[60px]">
      {handle}
      <div className="flex-1 min-w-0">{name}</div>
      {pill}
    </div>
  )

  if (!open) return row

  const setMode = (m: ExerciseMode) => {
    if (m === mode) return
    // The other mode's last value is kept on the exercise (workTime / repCount)
    onChange({ ...ex, mode: m, ...(m === 'reps' && ex.repCount === undefined ? { repCount: defaultReps ?? DEFAULT_REPS } : {}) })
  }
  const togglePerRound = () => onChange(ex.perRound ? disablePerRound(ex) : enablePerRound({ ...ex, repCount: ex.repCount ?? (isReps ? defaultReps ?? DEFAULT_REPS : undefined) }, rounds, defaultWorkTime))
  const setRow = (i: number, patch: Partial<RoundSet>) =>
    onChange({ ...ex, roundSets: (ex.roundSets ?? []).map((r, j) => (j === i ? { ...r, ...patch } : r)) })

  const reps = ex.repCount ?? defaultReps ?? DEFAULT_REPS
  const work = ex.workTime ?? defaultWorkTime
  const stepWeight = (w: number | undefined, dir: 1 | -1) => Math.max(0, Math.round(((w ?? 0) + dir * 2.5) * 100) / 100)

  const field = (label: string, optional: boolean, control: React.ReactNode) => (
    <div className="flex items-center justify-between gap-3" style={{ height: 68, borderBottom: DIVIDER }}>
      <span className="min-w-0">
        <span className="block text-white text-[17px]">{label}</span>
        {optional && <span className="block text-white/60 text-sm">Optional</span>}
      </span>
      {control}
    </div>
  )

  return (
    <div className="mt-3 rounded-[20px]" style={{ backgroundColor: CARD_BG, padding: '4px 14px 10px' }}>
      {row}

      {/* a) Time | Reps */}
      <div className="flex p-1 rounded-[14px]" style={{ height: 44, backgroundColor: 'rgba(255,255,255,0.06)' }} role="radiogroup" aria-label="Measure by">
        {(['time', 'reps'] as const).map((m) => (
          <button key={m} role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
            className="flex-1 rounded-[10px] text-base font-bold transition-colors"
            style={{ backgroundColor: mode === m ? accent : 'transparent', color: mode === m ? accentText(accent) : 'rgba(255,255,255,0.7)' }}>
            {m === 'time' ? 'Time' : 'Reps'}
          </button>
        ))}
      </div>

      <div style={{ marginTop: 4 }}>
        {/* b) Different weight per round */}
        <div className="flex items-center justify-between gap-3" style={{ height: 68, borderBottom: DIVIDER }}>
          <span className="text-white text-[17px]">Different weight per round</span>
          <button onClick={togglePerRound} role="switch" aria-checked={!!ex.perRound} aria-label="Different weight per round"
            className="relative shrink-0" style={{ width: 52, height: 44 }}>
            <span className="absolute inset-x-0 rounded-full transition-colors" style={{ height: 30, top: 7, backgroundColor: ex.perRound ? accent : 'rgba(255,255,255,0.14)' }} />
            <span className="absolute rounded-full transition-all" style={{ width: 24, height: 24, top: 10, left: ex.perRound ? 25 : 3, backgroundColor: ex.perRound ? '#12121a' : '#ffffff' }} />
          </button>
        </div>

        {/* c) Values: one set, or a row per round */}
        {!ex.perRound ? (
          <>
            {isReps
              ? field('Repetitions', false, (
                <Stepper value={String(reps)} inputMode="numeric" ariaLabel="repetitions"
                  onStep={(d) => onChange({ ...ex, repCount: Math.max(1, reps + d) })}
                  onCommit={(raw) => { const v = parseReps(raw); if (v === undefined) return false; onChange({ ...ex, repCount: v }); return true }} />
              ))
              : field('Duration', false, (
                <Stepper value={fmtTime(work)} inputMode="text" ariaLabel="duration"
                  onStep={(d) => onChange({ ...ex, workTime: Math.max(5, work + d * 5) })}
                  onCommit={(raw) => { const v = parseDuration(raw); if (v === undefined) return false; onChange({ ...ex, workTime: v }); return true }} />
              ))}
            {field('Weight (kg)', true, (
              <Stepper value={fmtKg(ex.weight)} inputMode="decimal" ariaLabel="weight in kg" placeholder="—"
                onStep={(d) => onChange({ ...ex, weight: stepWeight(ex.weight, d) })}
                onCommit={(raw) => { const r = parseWeight(raw); if (!r.ok) return false; onChange({ ...ex, weight: r.value }); return true }} />
            ))}
          </>
        ) : (
          <div style={{ borderBottom: DIVIDER }} className="pb-2">
            <div className="grid items-center gap-2.5 pt-3 pb-1 text-white/60 text-[13px] font-bold tracking-[0.08em] uppercase" style={{ gridTemplateColumns: '40px 1fr 1fr' }}>
              <span>Round</span><span className="text-center">Weight (kg)</span><span className="text-center">{isReps ? 'Reps' : 'Time'}</span>
            </div>
            {(ex.roundSets ?? []).map((r, i) => (
              <div key={i} className="grid items-center gap-2.5" style={{ gridTemplateColumns: '40px 1fr 1fr', height: 56 }}>
                <span className="w-8 h-8 rounded-full flex items-center justify-center text-white text-[15px] font-bold" style={{ backgroundColor: FIELD_BG }}>{i + 1}</span>
                <div className="rounded-xl flex" style={{ height: 46, backgroundColor: FIELD_BG }}>
                  <NumberField value={fmtKg(r.weight)} inputMode="decimal" ariaLabel={`Round ${i + 1} weight in kg`} placeholder="—" className="w-full text-lg"
                    onCommit={(raw) => { const p = parseWeight(raw); if (!p.ok) return false; setRow(i, { weight: p.value }); return true }} />
                </div>
                <div className="rounded-xl flex" style={{ height: 46, backgroundColor: FIELD_BG }}>
                  {isReps ? (
                    <NumberField value={String(r.reps ?? reps)} inputMode="numeric" ariaLabel={`Round ${i + 1} reps`} className="w-full text-lg"
                      onCommit={(raw) => { const v = parseReps(raw); if (v === undefined) return false; setRow(i, { reps: v }); return true }} />
                  ) : (
                    <NumberField value={fmtTime(r.duration ?? work)} inputMode="text" ariaLabel={`Round ${i + 1} time`} className="w-full text-lg"
                      onCommit={(raw) => { const v = parseDuration(raw); if (v === undefined) return false; setRow(i, { duration: v }); return true }} />
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {noteOpen && (
          <div className="flex items-center" style={{ minHeight: 68, borderBottom: DIVIDER }}>
            <input
              defaultValue={ex.notes ?? ''}
              autoFocus
              placeholder="Form cue (read aloud)"
              aria-label="Note"
              onBlur={(e) => { onChange({ ...ex, notes: e.target.value.trim() || undefined }); setNoteOpen(false) }}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setNoteOpen(false) }}
              className="w-full h-11 px-3 rounded-xl text-white text-[15px] placeholder-white/45 focus:outline-none"
              style={{ backgroundColor: FIELD_BG }}
            />
          </div>
        )}
      </div>

      {/* d) Note · History · Delete */}
      <div className="grid grid-cols-3" style={{ marginTop: 10 }}>
        <button onClick={() => setNoteOpen((v) => !v)} className="h-11 flex items-center justify-center gap-2 text-white/90 text-[15px] font-semibold">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
          Note
          {ex.notes && <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: soft }} aria-label="has a note" />}
        </button>
        <button disabled aria-disabled="true" title="Coming soon" className="h-11 flex items-center justify-center gap-2 text-[15px] font-semibold opacity-40" style={{ color: soft }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 17 9 11 13 15 21 7" /></svg>
          History
        </button>
        <button onClick={onDelete} className="h-11 flex items-center justify-center gap-2 text-[15px] font-semibold" style={{ color: '#f87171' }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>
          Delete
        </button>
      </div>
    </div>
  )
}
