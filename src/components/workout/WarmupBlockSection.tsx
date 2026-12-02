'use client'

import { useState } from 'react'
import type { Workout, WarmupBlock } from '@/types/workout'
import { useWorkoutStore } from '@/store/workoutStore'
import { computeWarmupTime, formatClock, generateId, warmupFromTemplate, WARMUP_COLOR } from '@/lib/workoutUtils'
import { WarmupExercises, FlameIcon } from './WarmupExercises'

interface Props {
  workout: Workout
  onChange: (updates: Partial<Workout>) => void
}

// Warm-up block at the top of the Exercises tab: always first, at most one
export function WarmupBlockSection({ workout, onChange }: Props) {
  const { warmupTemplates, saveWarmupTemplate } = useWorkoutStore()
  const [picking, setPicking] = useState(false)
  const [showActions, setShowActions] = useState(false)
  const [editingRounds, setEditingRounds] = useState(false)
  const [templateName, setTemplateName] = useState<string | null>(null)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)

  const block = workout.warmupBlock
  const linked = block?.templateId ? warmupTemplates.find((t) => t.id === block.templateId) : undefined

  // Any hand edit means the block no longer matches its template
  const edit = (updates: Partial<WarmupBlock>) => {
    if (!block) return
    onChange({ warmupBlock: { ...block, ...updates, templateId: undefined } })
  }

  const applyTemplate = (id: string | null) => {
    const t = warmupTemplates.find((x) => x.id === id)
    onChange({ warmupBlock: t ? warmupFromTemplate(t) : { rounds: 1, exercises: [] } })
    setPicking(false)
    setShowActions(false)
  }

  const saveAsTemplate = () => {
    if (!block || !templateName?.trim()) return
    const id = generateId()
    saveWarmupTemplate({ id, name: templateName.trim(), rounds: block.rounds, exercises: block.exercises.map((e) => ({ ...e })), updatedAt: Date.now() })
    onChange({ warmupBlock: { ...block, templateId: id } })
    setTemplateName(null)
    setShowActions(false)
    setSavedMsg('Template saved')
    setTimeout(() => setSavedMsg(null), 2000)
  }

  const chooser = (
    <div className="flex flex-col gap-1.5 pb-2">
      {warmupTemplates.map((t) => (
        <button key={t.id} onClick={() => applyTemplate(t.id)}
          className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl text-left transition-colors active:scale-[0.99]"
          style={{ backgroundColor: WARMUP_COLOR + '12', border: `1px solid ${WARMUP_COLOR}26` }}>
          <span className="text-white/85 text-sm font-medium truncate">{t.name}</span>
          <span className="text-xs tabular-nums shrink-0" style={{ color: WARMUP_COLOR + 'c0' }}>
            {t.exercises.length} ex · {formatClock(computeWarmupTime({ ...workout, warmupBlock: warmupFromTemplate(t) }))}
          </span>
        </button>
      ))}
      <button onClick={() => applyTemplate(null)}
        className="px-4 py-3 rounded-2xl text-left text-sm text-white/50 transition-colors hover:text-white/75"
        style={{ backgroundColor: 'rgba(255,255,255,0.04)' }}>
        Empty block
      </button>
      <button onClick={() => setPicking(false)} className="py-2 text-xs text-white/60 hover:text-white/85 transition-colors">Cancel</button>
    </div>
  )

  if (!block) {
    return (
      <div className="pt-4">
        {picking ? (
          <>
            <p className="text-xs font-semibold tracking-widest uppercase mb-2 pl-1" style={{ color: WARMUP_COLOR }}>Add warm-up block</p>
            {chooser}
          </>
        ) : (
          <button onClick={() => setPicking(true)}
            className="flex items-center justify-center gap-2 w-full py-3 rounded-2xl text-sm font-medium transition-all active:scale-[0.99]"
            style={{ border: `1.5px dashed ${WARMUP_COLOR}55`, color: WARMUP_COLOR }}>
            <FlameIcon />
            Add warm-up block
          </button>
        )}
      </div>
    )
  }

  const total = computeWarmupTime(workout)

  return (
    <div className="mt-4 rounded-2xl px-4 pb-1" style={{ backgroundColor: WARMUP_COLOR + '0c', border: `1px solid ${WARMUP_COLOR}24` }}>
      {/* Header */}
      <div className="flex items-center gap-2 pt-3 mb-1">
        <FlameIcon />
        <span className="text-xs font-semibold tracking-widest uppercase whitespace-nowrap shrink-0" style={{ color: WARMUP_COLOR }}>Warm-up</span>
        {linked && (
          <span className="text-xs px-1.5 py-px rounded truncate min-w-0" style={{ backgroundColor: WARMUP_COLOR + '1c', color: WARMUP_COLOR + 'd0' }}>{linked.name}</span>
        )}
        <span className="flex-1" />
        {total > 0 && <span className="text-xs tabular-nums text-white/60 shrink-0">{formatClock(total)}</span>}
        <button
          onClick={() => setEditingRounds((v) => !v)}
          className="shrink-0 min-h-11 min-w-11 -my-2 flex items-center justify-center"
          aria-label={`Warm-up rounds: ${block.rounds}. Tap to change`}
        >
          <span className="px-2 py-1 rounded-lg text-xs tabular-nums" style={{ backgroundColor: WARMUP_COLOR + '1f', color: WARMUP_COLOR }}>{block.rounds}×</span>
        </button>
        <button onClick={() => { setShowActions((v) => !v); setPicking(false); setTemplateName(null) }}
          className="text-white/60 hover:text-white/85 transition-colors w-11 h-11 -mx-1.5 -my-2 flex items-center justify-center shrink-0" aria-label="Warm-up options">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
        </button>
        <button onClick={() => onChange({ warmupBlock: undefined })}
          className="text-white/60 hover:text-red-400 transition-colors w-11 h-11 -mx-1.5 -my-2 flex items-center justify-center shrink-0" aria-label="Delete warm-up block">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      {editingRounds && (
        <div className="flex items-center gap-3 py-2 pl-1">
          <span className="text-white/60 text-xs">Rounds:</span>
          <input
            type="number" min={1} max={10} step={1} autoFocus
            defaultValue={block.rounds}
            className="w-12 bg-transparent text-white text-sm text-center focus:outline-none border-b border-white/30"
            onBlur={(e) => {
              const v = parseInt(e.target.value)
              if (!isNaN(v) && v >= 1 && v !== block.rounds) edit({ rounds: v })
              setEditingRounds(false)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') setEditingRounds(false)
            }}
          />
          <span className="text-white/60 text-xs">An exercise with fewer sets skips the later rounds</span>
        </div>
      )}

      {showActions && (
        <div className="py-2">
          {picking ? chooser : templateName !== null ? (
            <div className="flex items-center gap-2">
              <input
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') saveAsTemplate(); if (e.key === 'Escape') setTemplateName(null) }}
                placeholder="Template name"
                autoFocus
                className="flex-1 min-w-0 px-3 py-2 rounded-xl text-sm text-white placeholder-white/45 focus:outline-none"
                style={{ backgroundColor: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', caretColor: WARMUP_COLOR }}
              />
              <button onClick={saveAsTemplate} disabled={!templateName.trim()}
                className="px-3 py-2 rounded-xl text-sm font-semibold disabled:opacity-30 transition-opacity"
                style={{ backgroundColor: WARMUP_COLOR, color: '#111111' }}>
                Save
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button onClick={() => setPicking(true)} className="px-3 py-1.5 rounded-full text-xs font-medium text-white/70 transition-colors hover:text-white" style={{ backgroundColor: 'rgba(255,255,255,0.07)' }}>
                Use template
              </button>
              <button onClick={() => setTemplateName(linked ? `${linked.name} (copy)` : 'My warm-up')} disabled={block.exercises.length === 0}
                className="px-3 py-1.5 rounded-full text-xs font-medium text-white/70 transition-colors hover:text-white disabled:opacity-30" style={{ backgroundColor: 'rgba(255,255,255,0.07)' }}>
                Save as template
              </button>
            </div>
          )}
        </div>
      )}
      {savedMsg && <p className="text-xs py-1" style={{ color: '#00d9a0' }}>{savedMsg}</p>}

      <div className="mb-1" style={{ height: 1, backgroundColor: WARMUP_COLOR + '22' }} />
      <WarmupExercises
        exercises={block.exercises}
        rounds={block.rounds}
        onChange={(exercises) => edit({ exercises })}
      />
    </div>
  )
}
