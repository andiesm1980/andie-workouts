'use client'

import { useState } from 'react'
import { useWorkoutStore } from '@/store/workoutStore'
import { computeWarmupTime, formatClock, generateId, warmupFromTemplate, WARMUP_COLOR } from '@/lib/workoutUtils'
import type { Exercise, Workout, WarmupTemplate } from '@/types/workout'
import { StepInput } from '@/components/workout/StepInput'
import { WarmupExercises, FlameIcon } from '@/components/workout/WarmupExercises'

interface Draft {
  id: string | null // null = new template
  name: string
  rounds: number
  exercises: Exercise[]
}

// Duration of a template, computed the same way the timer plays it
function templateTime(t: Pick<WarmupTemplate, 'rounds' | 'exercises'>): number {
  return computeWarmupTime({ type: 'circuit', warmupBlock: { rounds: t.rounds, exercises: t.exercises } } as Workout)
}

interface Props {
  isOpen: boolean
  onClose: () => void
}

export function WarmupTemplatesSheet({ isOpen, onClose }: Props) {
  const { warmupTemplates, workouts, saveWarmupTemplate, deleteWarmupTemplate, updateWorkout } = useWorkoutStore()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [askApply, setAskApply] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  if (!isOpen) return null

  const usersOf = (id: string | null) => (id ? workouts.filter((w) => w.warmupBlock?.templateId === id) : [])
  const close = () => { setDraft(null); setAskApply(false); setConfirmDelete(false); onClose() }
  const openEditor = (t: WarmupTemplate | null) => {
    setDraft(t ? { id: t.id, name: t.name, rounds: t.rounds, exercises: t.exercises.map((e) => ({ ...e })) } : { id: null, name: '', rounds: 1, exercises: [] })
    setAskApply(false)
    setConfirmDelete(false)
  }

  const canSave = !!draft && draft.name.trim() !== '' && draft.exercises.length > 0

  // applyTo: true = update linked workouts, false = keep their warm-up and unlink them
  const commit = (applyTo: boolean | null) => {
    if (!draft || !canSave) return
    const template: WarmupTemplate = {
      id: draft.id ?? generateId(),
      name: draft.name.trim(),
      rounds: draft.rounds,
      exercises: draft.exercises.filter((e) => e.name.trim()),
      updatedAt: Date.now(),
    }
    saveWarmupTemplate(template)
    for (const w of usersOf(draft.id)) {
      updateWorkout(w.id, {
        warmupBlock: applyTo ? warmupFromTemplate(template) : { ...w.warmupBlock!, templateId: undefined },
      })
    }
    setDraft(null)
    setAskApply(false)
  }

  const save = () => {
    if (!canSave) return
    if (usersOf(draft!.id).length > 0) setAskApply(true)
    else commit(null)
  }

  const inputStyle = { backgroundColor: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', caretColor: WARMUP_COLOR }
  const users = draft ? usersOf(draft.id) : []

  return (
    <div className="fixed inset-0 z-50 flex items-end" style={{ backgroundColor: 'rgba(0,0,0,0.55)' }} onClick={close}>
      <div
        className="w-full rounded-t-3xl px-5 pt-4 max-h-[88vh] flex flex-col"
        style={{ backgroundColor: '#1a1a26', paddingBottom: 'max(env(safe-area-inset-bottom), 20px)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full mx-auto mb-4 shrink-0" style={{ backgroundColor: 'rgba(255,255,255,0.12)' }} />

        {draft && askApply ? (
          <div className="flex flex-col pb-2">
            <p className="text-white text-lg font-semibold text-center mb-1">Update workouts too?</p>
            <p className="text-white/40 text-sm text-center mb-4">
              {users.length === 1 ? '1 workout uses' : `${users.length} workouts use`} this template:
            </p>
            <div className="flex flex-wrap justify-center gap-1 mb-6">
              {users.map((w) => {
                const accent = w.accentColor ?? '#f0407a'
                return <span key={w.id} className="text-[11px] font-medium px-1.5 py-px rounded truncate max-w-full" style={{ backgroundColor: accent + '18', color: accent }}>{w.name}</span>
              })}
            </div>
            <button onClick={() => commit(true)} className="w-full py-3.5 rounded-2xl font-semibold text-sm mb-3 transition-all active:scale-98" style={{ backgroundColor: WARMUP_COLOR, color: '#111111' }}>
              Apply to {users.length === 1 ? '1 workout' : `${users.length} workouts`}
            </button>
            <button onClick={() => commit(false)} className="w-full py-3.5 rounded-2xl font-medium text-sm mb-2 transition-all active:scale-98 text-white/70" style={{ backgroundColor: 'rgba(255,255,255,0.07)' }}>
              Only the template
            </button>
            <p className="text-white/25 text-xs text-center mb-2">Workouts you don&apos;t update keep their current warm-up.</p>
            <button onClick={() => setAskApply(false)} className="w-full py-3 text-sm transition-colors" style={{ color: 'rgba(255,255,255,0.35)' }}>Back</button>
          </div>
        ) : draft ? (
          <>
            <div className="flex items-center justify-between mb-4 shrink-0">
              <button onClick={() => setDraft(null)} className="text-white/40 hover:text-white/70 text-sm transition-colors">Cancel</button>
              <p className="text-white/50 text-xs font-semibold tracking-widest uppercase">{draft.id ? 'Edit template' : 'New template'}</p>
              <button onClick={save} disabled={!canSave} className="text-sm font-semibold transition-opacity disabled:opacity-30" style={{ color: WARMUP_COLOR }}>Save</button>
            </div>

            <div className="overflow-y-auto flex-1 flex flex-col gap-3 pb-2">
              <input
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder="Template name"
                className="w-full px-4 py-3 rounded-2xl text-base text-white placeholder-white/25 focus:outline-none"
                style={inputStyle}
              />
              <div className="flex items-center justify-between py-1">
                <span className="text-white text-base">Rounds</span>
                <StepInput value={draft.rounds} onChange={(v) => setDraft({ ...draft, rounds: v })} min={1} max={10} step={1} format="count" />
              </div>
              <div className="flex items-center justify-between">
                <p className="text-white/40 text-xs font-semibold tracking-widest uppercase">Exercises</p>
                {draft.exercises.length > 0 && <p className="text-xs tabular-nums text-white/30">{formatClock(templateTime(draft))}</p>}
              </div>
              <WarmupExercises exercises={draft.exercises} rounds={draft.rounds} onChange={(exercises) => setDraft({ ...draft, exercises })} />

              {draft.id && (
                <button
                  onClick={() => {
                    if (!confirmDelete) { setConfirmDelete(true); return }
                    deleteWarmupTemplate(draft.id!)
                    setDraft(null)
                  }}
                  className="w-full py-3.5 rounded-2xl font-medium text-sm mt-4 transition-all active:scale-98"
                  style={{ backgroundColor: 'rgba(239,68,68,0.14)', color: '#f87171' }}
                >
                  {confirmDelete ? 'Tap again to delete (workouts keep their warm-up)' : 'Delete template'}
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <p className="text-white/50 text-xs font-semibold tracking-widest uppercase mb-3 px-1 shrink-0">Warm-up templates</p>
            <div className="overflow-y-auto flex-1 flex flex-col gap-2">
              {warmupTemplates.length === 0 && <p className="text-white/25 text-sm py-6 text-center">No templates yet</p>}
              {warmupTemplates.map((t) => {
                const used = usersOf(t.id).length
                return (
                  <button key={t.id} onClick={() => openEditor(t)}
                    className="w-full text-left rounded-2xl px-4 py-3 transition-colors active:bg-white/5"
                    style={{ backgroundColor: 'rgba(255,255,255,0.04)' }}>
                    <div className="flex items-center gap-2">
                      <FlameIcon size={13} />
                      <p className="text-white/85 text-sm font-semibold truncate flex-1">{t.name}</p>
                      <span className="text-xs tabular-nums shrink-0" style={{ color: WARMUP_COLOR }}>{formatClock(templateTime(t))}</span>
                    </div>
                    <p className="text-white/35 text-xs mt-1 truncate">{t.exercises.map((e) => e.name).join(' · ')}</p>
                    <p className="text-white/25 text-[11px] mt-1">
                      {t.rounds} {t.rounds === 1 ? 'round' : 'rounds'}{used > 0 ? ` · used in ${used} workout${used !== 1 ? 's' : ''}` : ''}
                    </p>
                  </button>
                )
              })}
            </div>
            <button onClick={() => openEditor(null)} className="w-full py-3.5 rounded-2xl font-semibold text-sm mt-4 shrink-0 transition-all active:scale-98" style={{ backgroundColor: WARMUP_COLOR, color: '#111111' }}>
              New template
            </button>
            <button onClick={close} className="w-full py-3 text-sm shrink-0 transition-colors" style={{ color: 'rgba(255,255,255,0.35)' }}>Done</button>
          </>
        )}
      </div>
    </div>
  )
}
