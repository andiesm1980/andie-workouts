'use client'

import { useState, useRef, useCallback, useEffect } from 'react'
import type { Workout, ExerciseGroup, Exercise, Pace } from '@/types/workout'
import { generateId, PACES, PACE_COLOR, PACE_LABEL } from '@/lib/workoutUtils'
import { groupRounds, newExerciseValues, syncRoundSets } from '@/lib/exerciseModel'
import { BuilderExercise } from './BuilderExercise'
import { StepInput } from './StepInput'
import { useDrag } from '@/hooks/useDrag'
import { WarmupBlockSection } from './WarmupBlockSection'

interface Props {
  workout: Workout
  onChange: (updates: Partial<Workout>) => void
}

function DragDots({ small }: { small?: boolean }) {
  const r = small ? 1.2 : 1.5
  const gap = small ? 5 : 6
  return (
    <svg width={small ? 12 : 16} height={small ? 16 : 20} viewBox={`0 0 16 20`} fill="none" className="shrink-0">
      {[0, gap, gap * 2].map((x) =>
        [0, gap, gap * 2].map((y) => (
          <circle key={`${x}-${y}`} cx={x + 2} cy={y + 4} r={r} fill="rgba(255,255,255,0.45)" />
        ))
      )}
    </svg>
  )
}

// Run steps show durations as m:ss since they're usually minutes long
function fmtStep(seconds: number): string {
  if (seconds < 60) return `${seconds}s`
  return `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, '0')}`
}

interface ExDragState { groupId: string; exId: string; fromIdx: number }
interface ExDropTarget { groupId: string; idx: number }
interface GroupDragState { fromIdx: number }

function isExDropNoop(drag: ExDragState, drop: ExDropTarget): boolean {
  return drop.groupId === drag.groupId &&
    (drop.idx === drag.fromIdx || drop.idx === drag.fromIdx + 1)
}

export function ExercisesTab({ workout, onChange }: Props) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingExtra, setEditingExtra] = useState<{ id: string; field: 'work' | 'rest' } | null>(null)
  const [editingNotes, setEditingNotes] = useState<string | null>(null)
  const [editingGroupRounds, setEditingGroupRounds] = useState<string | null>(null)
  const [openExId, setOpenExId] = useState<string | null>(null)       // Workout Builder: exercise card open
  const [editingBreak, setEditingBreak] = useState<string | null>(null) // rest after this superset

  const inputRef = useRef<HTMLInputElement>(null)
  const extraInputRef = useRef<HTMLInputElement>(null)
  const notesInputRef = useRef<HTMLInputElement>(null)
  const groupRoundsInputRef = useRef<HTMLInputElement>(null)
  const rowEls = useRef<Map<string, HTMLElement>>(new Map())
  const groupEls = useRef<Map<string, HTMLElement>>(new Map())

  const isRun = workout.type === 'run'
  const isBuilder = workout.type === 'circuit'
  const accent = workout.accentColor ?? '#f0407a'
  const groups = workout.exerciseGroups ?? []
  const groupsRef = useRef(groups)
  groupsRef.current = groups

  const updateGroups = useCallback((next: ExerciseGroup[]) => onChange({ exerciseGroups: next }), [onChange])
  const updateGroupsRef = useRef(updateGroups)
  updateGroupsRef.current = updateGroups

  const updateGroup = useCallback((groupId: string, exercises: Exercise[]) => {
    onChange({ exerciseGroups: (workout.exerciseGroups ?? []).map((g) => (g.id === groupId ? { ...g, exercises } : g)) })
  }, [workout.exerciseGroups, onChange])

  const updateGroupRounds = useCallback((groupId: string, rounds: number | undefined) => {
    updateGroups((workout.exerciseGroups ?? []).map((g) => {
      if (g.id !== groupId) return g
      const n = rounds ?? workout.rounds
      // Per-round weights follow the new count: copy the last row, or trim
      return { ...g, rounds, exercises: g.exercises.map((e) => syncRoundSets(e, n)) }
    }))
  }, [workout.exerciseGroups, workout.rounds, updateGroups])

  // Cross-group exercise drag
  const [exDragActive, setExDragActive] = useState<ExDragState | null>(null)
  const [exDropTarget, setExDropTarget] = useState<ExDropTarget | null>(null)
  const exDragActiveRef = useRef<ExDragState | null>(null)
  const exDropTargetRef = useRef<ExDropTarget | null>(null)

  useEffect(() => {
    if (!exDragActive) return

    const computeTarget = (y: number): ExDropTarget | null => {
      const currentGroups = groupsRef.current
      if (!currentGroups.length) return null

      // Find which group the pointer is in, or the nearest one
      let bestGroupId: string | null = null
      let bestDist = Infinity
      for (const group of currentGroups) {
        const el = groupEls.current.get(group.id)
        if (!el) continue
        const rect = el.getBoundingClientRect()
        if (y >= rect.top && y <= rect.bottom) { bestGroupId = group.id; break }
        const dist = y < rect.top ? rect.top - y : y - rect.bottom
        if (dist < bestDist) { bestDist = dist; bestGroupId = group.id }
      }
      if (!bestGroupId) return null

      const group = currentGroups.find((g) => g.id === bestGroupId)!
      let target = group.exercises.length
      for (let i = 0; i < group.exercises.length; i++) {
        const el = rowEls.current.get(group.exercises[i].id)
        if (!el) continue
        if (y < el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2) { target = i; break }
      }
      return { groupId: bestGroupId, idx: target }
    }

    const move = (e: PointerEvent) => {
      e.preventDefault()
      const t = computeTarget(e.clientY)
      if (t) { setExDropTarget(t); exDropTargetRef.current = t }
    }

    const up = () => {
      const drag = exDragActiveRef.current
      const drop = exDropTargetRef.current
      if (drag && drop && !isExDropNoop(drag, drop)) {
        const newGroups = groupsRef.current.map((g) => ({ ...g, exercises: [...g.exercises] }))
        const src = newGroups.find((g) => g.id === drag.groupId)
        const dst = newGroups.find((g) => g.id === drop.groupId)
        if (src && dst) {
          const [moved] = src.exercises.splice(drag.fromIdx, 1)
          const isSame = drop.groupId === drag.groupId
          const insertIdx = isSame && drop.idx > drag.fromIdx ? drop.idx - 1 : drop.idx
          // Moving into a superset with another round count: per-round rows follow it
          dst.exercises.splice(insertIdx, 0, syncRoundSets(moved, groupRounds(dst, workout)))
          updateGroupsRef.current(newGroups)
        }
      }
      setExDragActive(null); exDragActiveRef.current = null
      setExDropTarget(null); exDropTargetRef.current = null
    }

    window.addEventListener('pointermove', move, { passive: false })
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [exDragActive]) // eslint-disable-line react-hooks/exhaustive-deps

  const startExDrag = (e: React.PointerEvent, groupId: string, exId: string, fromIdx: number) => {
    e.preventDefault()
    const state: ExDragState = { groupId, exId, fromIdx }
    setExDragActive(state); exDragActiveRef.current = state
    const initial: ExDropTarget = { groupId, idx: fromIdx }
    setExDropTarget(initial); exDropTargetRef.current = initial
  }

  // Superset drag-to-reorder
  const groupDrag = useDrag<GroupDragState>(
    (drag, drop) => {
      const newGroups = [...(workout.exerciseGroups ?? [])]
      const [moved] = newGroups.splice(drag.fromIdx, 1)
      newGroups.splice(drop > drag.fromIdx ? drop - 1 : drop, 0, moved)
      updateGroups(newGroups)
    },
    (y, drag) => {
      const currentGroups = workout.exerciseGroups ?? []
      let target = currentGroups.length
      for (let i = 0; i < currentGroups.length; i++) {
        const el = groupEls.current.get(currentGroups[i].id)
        if (!el) continue
        const rect = el.getBoundingClientRect()
        if (y < rect.top + rect.height / 2) { target = i; break }
      }
      return target
    }
  )

  const addGroup = () => {
    if (isBuilder) {
      // A superset starts with one exercise, ready to name; a single exercise is fine on its own.
      // Rounds and rest are set from the workout defaults now, so changing them later doesn't touch it
      const ex: Exercise = { id: generateId(), name: '', ...newExerciseValues(workout) }
      updateGroups([...groups, { id: generateId(), rounds: workout.rounds, restAfter: workout.cycleBreak, exercises: [ex] }])
      setEditingId(ex.id)
      return
    }
    updateGroups([...groups, { id: generateId(), exercises: [] }])
  }

  const deleteGroup = (groupId: string) => updateGroups(groups.filter((g) => g.id !== groupId))

  const addExercise = (groupId: string) => {
    const group = groups.find((g) => g.id === groupId)
    if (!group) return
    if (isRun) {
      // Alternate run/walk so building intervals is a couple of taps
      const last = group.exercises[group.exercises.length - 1]
      const pace: Pace = last?.pace === 'run' ? 'walk' : 'run'
      updateGroup(groupId, [...group.exercises, { id: generateId(), name: PACE_LABEL[pace], pace }])
      return
    }
    // Workout Builder: start from the workout's "defaults for new exercises"
    const newEx: Exercise = isBuilder ? { id: generateId(), name: '', ...newExerciseValues(workout) } : { id: generateId(), name: '' }
    updateGroup(groupId, [...group.exercises, newEx])
    setEditingId(newEx.id)
    setTimeout(() => inputRef.current?.focus(), 50)
  }

  const updateExercise = (groupId: string, exId: string, updates: Partial<Exercise>) => {
    const group = groups.find((g) => g.id === groupId)
    if (!group) return
    updateGroup(groupId, group.exercises.map((e) => (e.id === exId ? { ...e, ...updates } : e)))
  }

  const removeExercise = (groupId: string, exId: string) => {
    const group = groups.find((g) => g.id === groupId)
    if (!group) return
    updateGroup(groupId, group.exercises.filter((e) => e.id !== exId))
    if (editingId === exId) setEditingId(null)
    if (editingExtra?.id === exId) setEditingExtra(null)
  }

  const cyclePace = (groupId: string, ex: Exercise) => {
    const current = ex.pace ?? 'walk'
    const next = PACES[(PACES.indexOf(current) + 1) % PACES.length]
    // Keep the name in sync unless it was customised
    const keepName = ex.name && ex.name !== PACE_LABEL[current]
    updateExercise(groupId, ex.id, { pace: next, ...(keepName ? {} : { name: PACE_LABEL[next] }) })
  }

  const commitEdit = (groupId: string, exId: string, name: string) => {
    if (!name.trim()) removeExercise(groupId, exId)
    else updateExercise(groupId, exId, { name: name.trim() })
    setEditingId(null)
    setEditingNotes(null)
  }

  const isDraggingAny = !!exDragActive || !!groupDrag.active

  return (
    <div className="px-5 pb-8" style={{ userSelect: isDraggingAny ? 'none' : undefined }}>
      {/* Warm-up sits above the supersets and isn't part of their drag order */}
      {workout.type === 'circuit' && <WarmupBlockSection workout={workout} onChange={onChange} />}

      {groups.length === 0 && (
        <p className="text-white/60 text-sm py-8 text-center">No {isRun ? 'blocks' : 'supersets'} yet. Add one below.</p>
      )}

      {groups.map((group, gIdx) => {
        const isDraggingThisGroup = groupDrag.active?.fromIdx === gIdx
        const showGroupDropAbove = groupDrag.active !== null &&
          groupDrag.dropTarget === gIdx &&
          !(groupDrag.dropTarget === groupDrag.active.fromIdx || groupDrag.dropTarget === groupDrag.active.fromIdx + 1)

        return (
          <div
            key={group.id}
            ref={(el) => { if (el) groupEls.current.set(group.id, el); else groupEls.current.delete(group.id) }}
            className="mb-2"
            style={{ opacity: isDraggingThisGroup ? 0.3 : 1, transition: isDraggingThisGroup ? 'none' : 'opacity 0.15s' }}
          >
            {/* Drop indicator above group */}
            {showGroupDropAbove && (
              <div style={{ height: 2, backgroundColor: '#4e8fff', borderRadius: 1, margin: '4px 0' }} />
            )}

            {/* Superset header */}
            <div className="flex items-center gap-2 mb-1 pt-5">
              <div
                onPointerDown={(e) => groupDrag.start(e, { fromIdx: gIdx })}
                style={{ cursor: groupDrag.active ? 'grabbing' : 'grab', touchAction: 'none', width: 32, height: 44 }}
                className="shrink-0 -ml-1 flex items-center justify-center"
                aria-label={`Reorder ${isRun ? 'block' : 'superset'} ${gIdx + 1}`}
              >
                <DragDots small />
              </div>
              <span className="flex-1 text-xs font-semibold tracking-widest uppercase" style={{ color: '#4e8fff' }}>
                {isRun ? 'Block' : 'Superset'} {gIdx + 1}
              </span>
              <button
                onClick={() => { setEditingGroupRounds(group.id); setTimeout(() => groupRoundsInputRef.current?.focus(), 50) }}
                className="shrink-0 min-h-11 min-w-11 -my-2 flex items-center justify-center"
                aria-label={`${isRun ? 'Repeats' : isBuilder ? 'Rounds' : 'Sets'}: ${group.rounds ?? workout.rounds}. Tap to change`}
              >
                <span className="px-2 py-1 rounded-lg text-xs tabular-nums transition-colors" style={{
                  backgroundColor: group.rounds !== undefined ? 'rgba(78,143,255,0.18)' : 'rgba(255,255,255,0.05)',
                  color: group.rounds !== undefined ? '#4e8fff' : 'rgba(255,255,255,0.6)',
                }}>
                  {group.rounds ?? workout.rounds}×
                </span>
              </button>
              {groups.length > 1 && (
                <button
                  onClick={() => deleteGroup(group.id)}
                  className="text-white/60 hover:text-red-400 transition-colors w-11 h-11 -mx-1.5 -my-2 flex items-center justify-center shrink-0"
                  aria-label={isRun ? 'Delete block' : 'Delete superset'}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              )}
            </div>

            <div className="mb-1" style={{ height: 1, backgroundColor: 'rgba(78,143,255,0.12)' }} />

            {editingGroupRounds === group.id && (
              <div className="flex items-center gap-3 py-2 pl-1 mb-1">
                <span className="text-white/60 text-xs">{isRun ? 'Repeats:' : isBuilder ? 'Rounds:' : 'Sets:'}</span>
                <input
                  ref={groupRoundsInputRef}
                  type="number"
                  min={1} max={20} step={1}
                  defaultValue={group.rounds ?? workout.rounds}
                  className="w-12 bg-transparent text-white text-sm text-center focus:outline-none border-b border-white/30"
                  onBlur={(e) => {
                    const val = parseInt(e.target.value)
                    if (!isNaN(val) && val >= 1) updateGroupRounds(group.id, val)
                    setEditingGroupRounds(null)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur()
                    if (e.key === 'Escape') setEditingGroupRounds(null)
                  }}
                />
                <span className="text-white/60 text-xs">{isRun ? 'times' : isBuilder ? 'rounds' : 'sets'}</span>
                {group.rounds !== undefined && (
                  <button
                    onPointerDown={(e) => { e.preventDefault(); updateGroupRounds(group.id, undefined); setEditingGroupRounds(null) }}
                    className="text-white/60 text-xs hover:text-white/85 transition-colors"
                  >
                    reset to global
                  </button>
                )}
              </div>
            )}

            {group.exercises.length === 0 && (
              <p className="text-white/60 text-sm py-3 pl-1">No {isRun ? 'steps' : 'exercises'} yet</p>
            )}

            {group.exercises.map((ex, exIdx) => {
              const isDragging = exDragActive?.exId === ex.id
              const showDropAbove = exDragActive !== null &&
                exDropTarget?.groupId === group.id &&
                exDropTarget?.idx === exIdx &&
                !isExDropNoop(exDragActive, exDropTarget)
              const hasCustomWork = ex.workTime !== undefined
              const hasCustomRest = ex.restTime !== undefined
              const isLastEx = exIdx === group.exercises.length - 1
              // The last exercise's rest plays between rounds, so it needs to be visible too
              const showRest = !isLastEx || (group.rounds ?? workout.rounds) > 1
              const restWord = isLastEx ? 'between rounds' : ''
              const isEditingWork = editingExtra?.id === ex.id && editingExtra.field === 'work'
              const isEditingRest = editingExtra?.id === ex.id && editingExtra.field === 'rest'

              const openExtra = (field: 'work' | 'rest') => {
                setEditingExtra({ id: ex.id, field })
                setEditingNotes(null)
                setTimeout(() => extraInputRef.current?.focus(), 50)
              }

              const openNotes = () => {
                setEditingNotes(ex.id)
                setEditingId(null)
                setEditingExtra(null)
                setTimeout(() => notesInputRef.current?.focus(), 50)
              }

              const dragHandle = (
                <div
                  onPointerDown={(e) => startExDrag(e, group.id, ex.id, exIdx)}
                  style={{ cursor: exDragActive ? 'grabbing' : 'grab', touchAction: 'none', width: 32, height: 44 }}
                  className="shrink-0 flex items-center justify-center"
                  aria-label={`Reorder ${ex.name || 'exercise'}`}
                >
                  <DragDots />
                </div>
              )
              const nameField = editingId === ex.id ? (
                <input
                  ref={inputRef}
                  className="w-full bg-transparent text-white text-[17px] font-semibold focus:outline-none border-b border-white/30 pb-0.5"
                  defaultValue={ex.name}
                  placeholder="Exercise name"
                  onBlur={(e) => commitEdit(group.id, ex.id, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitEdit(group.id, ex.id, e.currentTarget.value)
                    if (e.key === 'Escape') setEditingId(null)
                  }}
                  autoFocus
                />
              ) : (
                <button
                  className="w-full min-h-11 text-left text-white text-[17px] font-semibold leading-snug hover:text-white/80 transition-colors line-clamp-2 break-words"
                  onClick={() => setEditingId(ex.id)}
                  aria-label={`Rename ${ex.name || 'exercise'}`}
                >
                  {ex.name || <span className="text-white/60 italic font-normal">Unnamed</span>}
                </button>
              )

              const restSeparator = showRest && (
                isEditingRest ? (
                  <div className="flex items-center gap-3 py-2 pl-10">
                    <span className="text-white/60 text-xs">{isLastEx ? 'Rest between rounds:' : 'Rest:'}</span>
                    <input
                      ref={extraInputRef}
                      type="number"
                      min={0} max={300} step={5}
                      defaultValue={ex.restTime ?? workout.restTime}
                      className="w-16 bg-transparent text-white text-sm text-center focus:outline-none border-b border-white/30"
                      onBlur={(e) => {
                        const val = parseInt(e.target.value)
                        if (!isNaN(val) && val >= 0) updateExercise(group.id, ex.id, { restTime: val })
                        setEditingExtra(null)
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur()
                        if (e.key === 'Escape') setEditingExtra(null)
                      }}
                      autoFocus
                    />
                    <span className="text-white/60 text-xs">sec</span>
                    {hasCustomRest && (
                      <button
                        onPointerDown={(e) => { e.preventDefault(); updateExercise(group.id, ex.id, { restTime: undefined }); setEditingExtra(null) }}
                        className="text-white/60 text-xs hover:text-white/85 transition-colors">reset</button>
                    )}
                  </div>
                ) : (
                  <button
                    onClick={() => openExtra('rest')}
                    aria-label={`${isLastEx ? 'Rest between rounds' : 'Rest'}: ${ex.restTime ?? workout.restTime} seconds. Tap to change`}
                    className="relative z-10 flex items-center w-full min-h-11 -my-2.5 gap-2 group"
                  >
                    <div className="h-px flex-1 ml-9 transition-colors" style={{ backgroundColor: hasCustomRest ? 'rgba(0,217,160,0.25)' : 'rgba(255,255,255,0.06)' }} />
                    <span className="text-xs tabular-nums transition-colors shrink-0"
                      style={{ color: hasCustomRest ? (ex.restTime === 0 ? 'rgba(255,255,255,0.6)' : '#00d9a0') : 'rgba(255,255,255,0.6)' }}>
                      {ex.restTime === 0 ? `no rest ${restWord}`.trim() : `rest ${ex.restTime ?? workout.restTime}s ${restWord}`.trim()}
                    </span>
                    <div className="h-px flex-1 mr-1 transition-colors" style={{ backgroundColor: hasCustomRest ? 'rgba(0,217,160,0.25)' : 'rgba(255,255,255,0.06)' }} />
                  </button>
                )
              )

              // Workout Builder: row with a Time/Reps pill that opens into an edit card
              if (isBuilder) {
                return (
                  <div key={ex.id} ref={(el) => { if (el) rowEls.current.set(ex.id, el); else rowEls.current.delete(ex.id) }}
                    style={{ opacity: isDragging ? 0.3 : 1, transition: isDragging ? 'none' : 'opacity 0.15s' }}>
                    {showDropAbove && <div style={{ height: 2, backgroundColor: '#4e8fff', borderRadius: 1 }} />}
                    <BuilderExercise
                      ex={ex}
                      rounds={groupRounds(group, workout)}
                      defaultWorkTime={workout.workTime}
                      defaultReps={workout.defaultReps}
                      accent={accent}
                      open={openExId === ex.id}
                      onToggle={() => setOpenExId(openExId === ex.id ? null : ex.id)}
                      onChange={(next) => updateGroup(group.id, group.exercises.map((e) => (e.id === ex.id ? next : e)))}
                      onDelete={() => { removeExercise(group.id, ex.id); setOpenExId(null) }}
                      handle={dragHandle}
                      name={nameField}
                    />
                    {restSeparator}
                  </div>
                )
              }

              return (
                <div
                  key={ex.id}
                  ref={(el) => { if (el) rowEls.current.set(ex.id, el); else rowEls.current.delete(ex.id) }}
                  style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}
                >
                  {showDropAbove && (
                    <div style={{ height: 2, backgroundColor: '#4e8fff', borderRadius: 1 }} />
                  )}
                  <div
                    className="flex items-center gap-3 py-3.5"
                    style={{ opacity: isDragging ? 0.3 : 1, transition: isDragging ? 'none' : 'opacity 0.15s' }}
                  >
                    <div
                      onPointerDown={(e) => startExDrag(e, group.id, ex.id, exIdx)}
                      style={{ cursor: exDragActive ? 'grabbing' : 'grab', touchAction: 'none' }}
                      className="shrink-0"
                    >
                      <DragDots />
                    </div>

                    {isRun && (
                      <button
                        onClick={() => cyclePace(group.id, ex)}
                        className="shrink-0 w-12 py-1 rounded-lg text-xs font-semibold transition-colors"
                        style={{ backgroundColor: PACE_COLOR[ex.pace ?? 'walk'] + '22', color: PACE_COLOR[ex.pace ?? 'walk'] }}
                        aria-label={`Pace: ${PACE_LABEL[ex.pace ?? 'walk']}. Tap to change`}
                      >
                        {PACE_LABEL[ex.pace ?? 'walk']}
                      </button>
                    )}

                    {editingId === ex.id ? (
                      <input
                        ref={inputRef}
                        className="flex-1 bg-transparent text-white text-base focus:outline-none border-b border-white/30 pb-0.5"
                        defaultValue={ex.name}
                        placeholder={isRun ? 'Step name' : 'Exercise name'}
                        onBlur={(e) => commitEdit(group.id, ex.id, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitEdit(group.id, ex.id, e.currentTarget.value)
                          if (e.key === 'Escape') setEditingId(null)
                        }}
                        autoFocus
                      />
                    ) : (
                      <button
                        className="flex-1 min-h-11 -my-2 text-left text-white text-base hover:text-white/80 transition-colors min-w-0 truncate"
                        onClick={() => { setEditingId(ex.id); setEditingNotes(null) }}
                      >
                        {ex.name || <span className="text-white/60 italic">Unnamed</span>}
                      </button>
                    )}

                    <button
                      onClick={() => openExtra('work')}
                      className="shrink-0 min-h-11 min-w-11 -my-2 flex items-center justify-center"
                      aria-label={`${isRun ? 'Duration' : 'Work time'}: ${isRun ? fmtStep(ex.workTime ?? workout.workTime) : `${ex.workTime ?? workout.workTime} seconds`}. Tap to change`}
                    >
                      <span className="px-2 py-1 rounded-lg text-xs tabular-nums transition-colors" style={{
                        backgroundColor: hasCustomWork ? 'rgba(240,64,122,0.12)' : 'rgba(255,255,255,0.05)',
                        color: hasCustomWork ? '#f0407a' : 'rgba(255,255,255,0.6)',
                      }}>
                        {isRun
                          ? fmtStep(ex.workTime ?? workout.workTime)
                          : hasCustomWork ? `${ex.workTime}s` : `${workout.workTime}s`}
                      </span>
                    </button>

                    <button
                      onClick={openNotes}
                      className="transition-colors w-11 h-11 -mx-1.5 -my-2 flex items-center justify-center shrink-0"
                      aria-label={ex.notes ? 'Edit form cue' : 'Add form cue'}
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
                        stroke={ex.notes ? '#f0407a' : 'rgba(255,255,255,0.5)'}>
                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                      </svg>
                    </button>

                    <button
                      onClick={() => removeExercise(group.id, ex.id)}
                      className="text-white/60 hover:text-red-400 transition-colors w-11 h-11 -mx-1.5 -my-2 flex items-center justify-center shrink-0"
                      aria-label="Remove exercise"
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </button>
                  </div>

                  {isEditingWork && (
                    <div className="flex items-center gap-3 pb-3 pl-10">
                      <span className="text-white/60 text-xs">{isRun ? 'Duration:' : 'Work time:'}</span>
                      <input
                        ref={extraInputRef}
                        type="number"
                        inputMode={isRun ? 'decimal' : 'numeric'}
                        min={isRun ? 0.25 : 5} max={isRun ? 120 : 3600} step={isRun ? 0.25 : 5}
                        defaultValue={isRun ? (ex.workTime ?? workout.workTime) / 60 : ex.workTime ?? workout.workTime}
                        className="w-16 bg-transparent text-white text-sm text-center focus:outline-none border-b border-white/30"
                        onBlur={(e) => {
                          // Run steps are entered in minutes (e.g. 1.5), everything else in seconds
                          const raw = parseFloat(e.target.value)
                          const val = isRun ? Math.round(raw * 60) : Math.trunc(raw)
                          if (!isNaN(val) && val >= 5) updateExercise(group.id, ex.id, { workTime: val })
                          setEditingExtra(null)
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur()
                          if (e.key === 'Escape') setEditingExtra(null)
                        }}
                      />
                      <span className="text-white/60 text-xs">{isRun ? 'min' : 'sec'}</span>
                      {hasCustomWork && (
                        <button
                          onPointerDown={(e) => { e.preventDefault(); updateExercise(group.id, ex.id, { workTime: undefined }); setEditingExtra(null) }}
                          className="text-white/60 text-xs hover:text-white/85 transition-colors">reset</button>
                      )}
                    </div>
                  )}

                  {editingNotes === ex.id && (
                    <div className="flex items-center gap-3 pb-3 pl-10">
                      <span className="text-white/60 text-xs">Form cue:</span>
                      <input
                        ref={notesInputRef}
                        type="text"
                        defaultValue={ex.notes ?? ''}
                        placeholder="e.g. keep hips square"
                        className="flex-1 bg-transparent text-white/70 text-sm focus:outline-none border-b border-white/20 pb-0.5"
                        onBlur={(e) => {
                          const val = e.target.value.trim()
                          updateExercise(group.id, ex.id, { notes: val || undefined })
                          setEditingNotes(null)
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur()
                          if (e.key === 'Escape') setEditingNotes(null)
                        }}
                        autoFocus
                      />
                    </div>
                  )}

                  {/* Rest separator: before the next exercise, or before the next round */}
                  {showRest && (
                    isEditingRest ? (
                      <div className="flex items-center gap-3 py-2 pl-10">
                        <span className="text-white/60 text-xs">{isLastEx ? 'Rest between rounds:' : 'Rest:'}</span>
                        <input
                          ref={extraInputRef}
                          type="number"
                          min={0} max={300} step={5}
                          defaultValue={ex.restTime ?? workout.restTime}
                          className="w-16 bg-transparent text-white text-sm text-center focus:outline-none border-b border-white/30"
                          onBlur={(e) => {
                            const val = parseInt(e.target.value)
                            if (!isNaN(val) && val >= 0) updateExercise(group.id, ex.id, { restTime: val })
                            setEditingExtra(null)
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') e.currentTarget.blur()
                            if (e.key === 'Escape') setEditingExtra(null)
                          }}
                          autoFocus
                        />
                        <span className="text-white/60 text-xs">sec</span>
                        {hasCustomRest && (
                          <button
                            onPointerDown={(e) => { e.preventDefault(); updateExercise(group.id, ex.id, { restTime: undefined }); setEditingExtra(null) }}
                            className="text-white/60 text-xs hover:text-white/85 transition-colors">reset</button>
                        )}
                      </div>
                    ) : (
                      <button
                        onClick={() => openExtra('rest')}
                        aria-label={`${isLastEx ? 'Rest between rounds' : 'Rest'}: ${ex.restTime ?? workout.restTime} seconds. Tap to change`}
                        className="relative z-10 flex items-center w-full min-h-11 -my-2.5 gap-2 group"
                      >
                        <div className="h-px flex-1 ml-9 transition-colors" style={{ backgroundColor: hasCustomRest ? 'rgba(0,217,160,0.25)' : 'rgba(255,255,255,0.06)' }} />
                        <span className="text-xs tabular-nums transition-colors shrink-0"
                          style={{ color: hasCustomRest ? (ex.restTime === 0 ? 'rgba(255,255,255,0.6)' : '#00d9a0') : 'rgba(255,255,255,0.6)' }}>
                          {ex.restTime === 0 ? `no rest ${restWord}`.trim() : `rest ${ex.restTime ?? workout.restTime}s ${restWord}`.trim()}
                        </span>
                        <div className="h-px flex-1 mr-1 transition-colors" style={{ backgroundColor: hasCustomRest ? 'rgba(0,217,160,0.25)' : 'rgba(255,255,255,0.06)' }} />
                      </button>
                    )
                  )}
                </div>
              )
            })}

            {/* Drop indicator at end of exercise list */}
            {exDragActive !== null &&
              exDropTarget?.groupId === group.id &&
              exDropTarget?.idx === group.exercises.length &&
              !isExDropNoop(exDragActive, exDropTarget) && (
              <div style={{ height: 2, backgroundColor: '#4e8fff', borderRadius: 1, margin: '2px 0' }} />
            )}

            {/* Add exercise */}
            <button
              onClick={() => addExercise(group.id)}
              className="flex items-center gap-3 py-3 text-white/60 hover:text-white/85 transition-colors"
            >
              <span className="text-lg font-light leading-none">+</span>
              <span className="text-sm">{isRun ? 'Add step' : 'Add exercise'}</span>
            </button>

            {/* Rest before the next superset, editable per superset */}
            {isBuilder && gIdx < groups.length - 1 && (() => {
              const brk = group.restAfter ?? workout.cycleBreak ?? 0
              return (
                <div className="flex flex-col items-center gap-2 py-2">
                  <div className="flex items-center w-full gap-3">
                    <div className="h-px flex-1" style={{ backgroundColor: 'rgba(78,143,255,0.25)' }} />
                    <button onClick={() => setEditingBreak(editingBreak === group.id ? null : group.id)}
                      aria-expanded={editingBreak === group.id}
                      className="shrink-0 h-10 px-5 rounded-full text-[15px] font-semibold tabular-nums transition-colors"
                      style={{ backgroundColor: 'rgba(78,143,255,0.16)', color: '#8db4ff' }}>
                      {brk > 0 ? `Rest ${Math.floor(brk / 60)}:${(brk % 60).toString().padStart(2, '0')} · then next superset` : 'No rest · then next superset'}
                    </button>
                    <div className="h-px flex-1" style={{ backgroundColor: 'rgba(78,143,255,0.25)' }} />
                  </div>
                  {editingBreak === group.id && (
                    <StepInput value={brk} min={0} max={600} step={15} format="time"
                      onChange={(v) => updateGroups(groups.map((g) => (g.id === group.id ? { ...g, restAfter: v } : g)))} />
                  )}
                </div>
              )
            })()}

          </div>
        )
      })}

      {/* Drop indicator at end of group list */}
      {groupDrag.active !== null && groupDrag.dropTarget === groups.length && (
        <div style={{ height: 2, backgroundColor: '#4e8fff', borderRadius: 1, margin: '4px 0' }} />
      )}

      {/* Add superset */}
      <div className="mt-4" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
        <button
          onClick={addGroup}
          className="flex items-center gap-3 py-5 w-full transition-colors"
          style={{ color: '#4e8fff', opacity: 0.6 }}
          onMouseEnter={(e) => (e.currentTarget.style.opacity = '1')}
          onMouseLeave={(e) => (e.currentTarget.style.opacity = '0.6')}
        >
          <span className="text-xl font-light leading-none">+</span>
          <span className="text-sm font-medium">{isRun ? 'Add block' : 'Add superset'}</span>
        </button>
      </div>
    </div>
  )
}
