'use client'

import { useState } from 'react'
import type { Exercise } from '@/types/workout'
import { formatClock, generateId, WARMUP_COLOR, WARMUP_DEFAULT_TIME, WARMUP_DEFAULT_REST } from '@/lib/workoutUtils'

export function FlameIcon({ size = 14, color = WARMUP_COLOR }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
    </svg>
  )
}

const inputStyle = { backgroundColor: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', caretColor: WARMUP_COLOR }

interface Props {
  exercises: Exercise[]
  rounds: number
  onChange: (exercises: Exercise[]) => void
}

// Exercise list of a warm-up block or template. A row expands into a small form;
// each exercise has an approximate duration, optional reps text and its own sets.
export function WarmupExercises({ exercises, rounds, onChange }: Props) {
  const [openId, setOpenId] = useState<string | null>(null)

  const update = (id: string, updates: Partial<Exercise>) =>
    onChange(exercises.map((e) => (e.id === id ? { ...e, ...updates } : e)))
  const remove = (id: string) => { onChange(exercises.filter((e) => e.id !== id)); if (openId === id) setOpenId(null) }
  const move = (idx: number, dir: -1 | 1) => {
    const next = [...exercises]
    const [m] = next.splice(idx, 1)
    next.splice(idx + dir, 0, m)
    onChange(next)
  }
  const add = () => {
    const ex: Exercise = { id: generateId(), name: '', workTime: WARMUP_DEFAULT_TIME }
    onChange([...exercises, ex])
    setOpenId(ex.id)
  }

  return (
    <div>
      {exercises.length === 0 && <p className="text-white/60 text-sm py-3 pl-1">No exercises yet</p>}

      {exercises.map((ex, idx) => {
        const isOpen = openId === ex.id
        const sets = Math.min(ex.sets ?? rounds, rounds)
        const work = ex.workTime ?? WARMUP_DEFAULT_TIME
        const rest = ex.restTime ?? WARMUP_DEFAULT_REST
        const summary = [ex.reps, `${sets} ${sets === 1 ? 'set' : 'sets'}`, formatClock(work)].filter(Boolean).join(' · ')
        return (
          <div key={ex.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
            <div className="flex items-center gap-3 py-3">
              <button className="flex-1 min-w-0 min-h-11 text-left" onClick={() => setOpenId(isOpen ? null : ex.id)}>
                <p className="text-white text-base truncate">{ex.name || <span className="text-white/60 italic">Unnamed</span>}</p>
                <p className="text-xs mt-0.5 truncate tabular-nums" style={{ color: 'rgba(255,255,255,0.6)' }}>
                  {summary}{rest > 0 && idx < exercises.length - 1 ? ` · rest ${rest}s` : ''}
                </p>
              </button>
              {ex.notes && (
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={WARMUP_COLOR} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 opacity-70">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
              )}
              <button onClick={() => setOpenId(isOpen ? null : ex.id)} className="text-white/60 hover:text-white/85 transition-colors w-11 h-11 -mx-1.5 -my-2 flex items-center justify-center shrink-0" aria-label={isOpen ? 'Close' : 'Edit exercise'}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
                  style={{ transform: isOpen ? 'rotate(180deg)' : undefined, transition: 'transform 0.15s' }}>
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
            </div>

            {isOpen && (
              <div className="flex flex-col gap-2.5 pb-4">
                <input
                  defaultValue={ex.name}
                  placeholder="Exercise name"
                  autoFocus={!ex.name}
                  onBlur={(e) => update(ex.id, { name: e.target.value.trim() })}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                  className="w-full px-3 py-2.5 rounded-xl text-base text-white placeholder-white/45 focus:outline-none"
                  style={inputStyle}
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-white/60 text-xs uppercase tracking-wide">Reps</span>
                    <input
                      defaultValue={ex.reps ?? ''}
                      placeholder="e.g. 15 per side"
                      onBlur={(e) => update(ex.id, { reps: e.target.value.trim() || undefined })}
                      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                      className="w-full px-3 py-2 rounded-xl text-sm text-white placeholder-white/45 focus:outline-none"
                      style={inputStyle}
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-white/60 text-xs uppercase tracking-wide">Sets (of {rounds})</span>
                    <input
                      type="number" inputMode="numeric" min={1} max={rounds}
                      defaultValue={sets}
                      onBlur={(e) => {
                        const v = parseInt(e.target.value)
                        if (!isNaN(v) && v >= 1) update(ex.id, { sets: Math.min(v, rounds) })
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                      className="w-full px-3 py-2 rounded-xl text-sm text-white focus:outline-none tabular-nums"
                      style={inputStyle}
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-white/60 text-xs uppercase tracking-wide">Time per set (min)</span>
                    <input
                      type="number" inputMode="decimal" min={0.25} max={30} step={0.25}
                      defaultValue={work / 60}
                      onBlur={(e) => {
                        const v = Math.round(parseFloat(e.target.value) * 60)
                        if (!isNaN(v) && v >= 5) update(ex.id, { workTime: v })
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                      className="w-full px-3 py-2 rounded-xl text-sm text-white focus:outline-none tabular-nums"
                      style={inputStyle}
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-white/60 text-xs uppercase tracking-wide">Rest after (sec)</span>
                    <input
                      type="number" inputMode="numeric" min={0} max={300} step={5}
                      defaultValue={rest}
                      onBlur={(e) => {
                        const v = parseInt(e.target.value)
                        if (!isNaN(v) && v >= 0) update(ex.id, { restTime: v })
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                      className="w-full px-3 py-2 rounded-xl text-sm text-white focus:outline-none tabular-nums"
                      style={inputStyle}
                    />
                  </label>
                </div>
                <input
                  defaultValue={ex.notes ?? ''}
                  placeholder="Form cue (read aloud)"
                  onBlur={(e) => update(ex.id, { notes: e.target.value.trim() || undefined })}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                  className="w-full px-3 py-2 rounded-xl text-sm text-white/75 placeholder-white/45 focus:outline-none"
                  style={inputStyle}
                />
                <div className="flex items-center gap-4 pt-1">
                  <button onClick={() => move(idx, -1)} disabled={idx === 0} className="text-xs text-white/60 hover:text-white/70 disabled:opacity-25 transition-colors">↑ Move up</button>
                  <button onClick={() => move(idx, 1)} disabled={idx === exercises.length - 1} className="text-xs text-white/60 hover:text-white/70 disabled:opacity-25 transition-colors">↓ Move down</button>
                  <button onClick={() => remove(ex.id)} className="ml-auto text-xs text-red-400/60 hover:text-red-400 transition-colors">Remove</button>
                </div>
              </div>
            )}
          </div>
        )
      })}

      <button onClick={add} className="flex items-center gap-3 py-3 text-white/60 hover:text-white/85 transition-colors">
        <span className="text-lg font-light leading-none">+</span>
        <span className="text-sm">Add exercise</span>
      </button>
    </div>
  )
}
