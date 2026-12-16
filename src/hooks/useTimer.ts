'use client'

import { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import type { Workout, Phase, Exercise } from '@/types/workout'
import { scheduleCountdown, playPhaseStart, playComplete, speakText, stopSpeech, initAudio, logTiming } from '@/lib/audio'
import { haptic } from '@/lib/haptics'
import { usesGroups, notesWithSets, activeWarmup, warmupSteps } from '@/lib/workoutUtils'
import { roundValues } from '@/lib/exerciseModel'

interface Segment {
  phase: Exclude<Phase, 'idle' | 'complete'>
  duration: number
  label: string
  round: number
  exerciseIndex: number
  groupIndex: number
  warmup?: boolean // part of the warm-up block (groupIndex is -1)
  // Rep-based exercise: no countdown, the clock counts up and Done moves on.
  // duration is only an estimate (the exercise's time) for overviews.
  open?: boolean
}

// The exercise a segment plays, from the warm-up block or its superset
export function segmentExercise(workout: Workout, seg: Pick<Segment, 'warmup' | 'groupIndex' | 'exerciseIndex'> | undefined): Exercise | undefined {
  if (!seg) return undefined
  if (seg.warmup) return workout.warmupBlock?.exercises[seg.exerciseIndex]
  return workout.exerciseGroups?.[seg.groupIndex]?.exercises?.[seg.exerciseIndex]
}

export function buildSegments(workout: Workout): Segment[] {
  const segments: Segment[] = []
  const intervals = Math.max(1, workout.intervals || 1)
  const rounds = Math.max(1, workout.rounds || 1)
  const cycleBreak = workout.cycleBreak || 0

  // Warm-up block plays before Get ready
  const warmupBlock = activeWarmup(workout)
  if (warmupBlock) {
    for (const step of warmupSteps(warmupBlock)) {
      const base = { round: step.round, exerciseIndex: step.exIdx, groupIndex: -1, warmup: true }
      segments.push({ phase: 'work', duration: step.work, label: step.ex.name, ...base })
      if (step.rest > 0) segments.push({ phase: 'rest', duration: step.rest, label: 'Rest', ...base })
    }
  }

  if (workout.warmup > 0) {
    segments.push({ phase: 'warmup', duration: workout.warmup, label: 'Get Ready', round: 0, exerciseIndex: 0, groupIndex: -1 })
  }

  if (workout.type === 'hiit') {
    for (let cycle = 1; cycle <= rounds; cycle++) {
      const isLastCycle = cycle === rounds
      for (let interval = 1; interval <= intervals; interval++) {
        const isLastInterval = interval === intervals
        segments.push({ phase: 'work', duration: workout.workTime, label: 'Work', round: cycle, exerciseIndex: interval - 1, groupIndex: 0 })
        if (!isLastInterval) {
          segments.push({ phase: 'rest', duration: workout.restTime, label: 'Rest', round: cycle, exerciseIndex: interval - 1, groupIndex: 0 })
        }
      }
      if (!isLastCycle && cycleBreak > 0) {
        segments.push({ phase: 'break', duration: cycleBreak, label: 'Break', round: cycle, exerciseIndex: 0, groupIndex: 0 })
      }
    }
  } else {
    const groups = workout.exerciseGroups ?? []
    for (let gIdx = 0; gIdx < groups.length; gIdx++) {
      const group = groups[gIdx]
      const isLastGroup = gIdx === groups.length - 1
      const exCount = (group.exercises ?? []).length
      const groupRounds = group.rounds ?? rounds

      for (let set = 1; set <= groupRounds; set++) {
        const isLastSet = set === groupRounds
        for (let exIdx = 0; exIdx < exCount; exIdx++) {
          const ex = group.exercises[exIdx]
          const isLastEx = exIdx === exCount - 1
          // Workout Builder: time or reps, possibly different per round
          const v = workout.type === 'circuit' ? roundValues(ex, set, workout.workTime) : undefined
          const workDur = v ? v.duration : ex.workTime ?? workout.workTime
          segments.push({ phase: 'work', duration: workDur, label: ex.name, round: set, exerciseIndex: exIdx, groupIndex: gIdx, ...(v?.mode === 'reps' ? { open: true } : {}) })
          if (!isLastEx || !isLastSet) {
            const restDur = ex.restTime ?? workout.restTime
            if (restDur > 0) {
              segments.push({ phase: 'rest', duration: restDur, label: 'Rest', round: set, exerciseIndex: exIdx, groupIndex: gIdx })
            }
          }
        }
      }
      // Break once after all rounds are done, before the next group (each superset can set its own)
      const groupBreak = group.restAfter ?? cycleBreak
      if (!isLastGroup && groupBreak > 0) {
        segments.push({ phase: 'break', duration: groupBreak, label: 'Break', round: groupRounds, exerciseIndex: 0, groupIndex: gIdx })
      }
    }
  }

  if (workout.cooldown > 0) {
    segments.push({ phase: 'cooldown', duration: workout.cooldown, label: 'Cool Down', round: 0, exerciseIndex: 0, groupIndex: -1 })
  }

  return segments
}

// For a rep-based (open) segment timeRemaining holds the seconds elapsed instead,
// and endAtRef holds when that segment started
const initialTime = (seg: Segment | undefined) => (seg?.open ? 0 : seg?.duration ?? 0)

interface TimerState {
  segmentIndex: number
  timeRemaining: number
  isRunning: boolean
  isComplete: boolean
}

export function useTimer(workout: Workout) {
  const segments = useMemo(() => buildSegments(workout), [workout])

  const [state, setState] = useState<TimerState>({
    segmentIndex: 0,
    timeRemaining: initialTime(segments[0]),
    isRunning: false,
    isComplete: false,
  })

  // Seconds added to the current segment with +15 s; tied to its index so it resets on its own
  const [extra, setExtra] = useState<{ idx: number; sec: number }>({ idx: -1, sec: 0 })

  const stateRef = useRef(state)
  stateRef.current = state
  const segmentsRef = useRef(segments)
  segmentsRef.current = segments
  const workoutRef = useRef(workout)
  workoutRef.current = workout
  const spokenNotesRef = useRef<Set<string>>(new Set())

  // Time actually spent running (pauses excluded) — the real length of a workout with reps
  const activeMsRef = useRef(0)
  const runningSinceRef = useRef<number | null>(null)
  const [activeSeconds, setActiveSeconds] = useState(0)
  useEffect(() => {
    const now = Date.now()
    if (state.isRunning && !state.isComplete) {
      if (runningSinceRef.current === null) runningSinceRef.current = now
    } else if (runningSinceRef.current !== null) {
      activeMsRef.current += now - runningSinceRef.current
      runningSinceRef.current = null
    }
  }, [state.isRunning, state.isComplete])
  const readActiveSeconds = () => Math.floor((activeMsRef.current + (runningSinceRef.current !== null ? Date.now() - runningSinceRef.current : 0)) / 1000)

  // Wall-clock timestamp when the current segment ends. Anchored to the
  // previous segment's end (not Date.now()) so segments never accumulate drift.
  const endAtRef = useRef<number>(0)

  // The 3-2-1 beeps themselves play on the audio clock (scheduleCountdown); these
  // setTimeouts only arm them a few seconds ahead and drive the haptics, where a
  // little JS timer jitter doesn't matter.
  const beepTimers = useRef<ReturnType<typeof setTimeout>[]>([])
  const cancelCountdownRef = useRef<(() => void) | null>(null)

  const clearBeeps = useCallback(() => {
    beepTimers.current.forEach(clearTimeout)
    beepTimers.current = []
    cancelCountdownRef.current?.()
    cancelCountdownRef.current = null
  }, [])

  const scheduleBeeps = useCallback((endAt: number) => {
    clearBeeps()
    const nowMs = Date.now()
    // Arm close to the countdown so an audio interruption earlier in the segment can't shift it
    const arm = () => { cancelCountdownRef.current = scheduleCountdown(endAt) }
    const armDelay = endAt - nowMs - 4500
    if (armDelay <= 0) arm()
    else beepTimers.current.push(setTimeout(arm, armDelay))
    beepTimers.current.push(...[3, 2, 1].flatMap((sec) => {
      const delay = endAt - nowMs - sec * 1000
      if (delay < 0) return []
      // Cut any long spoken note so it doesn't talk over the countdown
      return [setTimeout(() => { if (sec === 3) stopSpeech(); haptic('countdown') }, delay)]
    }))
  }, [clearBeeps])

  // Stop pending beeps when leaving the timer some other way than Quit (e.g. back gesture)
  useEffect(() => clearBeeps, [clearBeeps])

  const advanceSegment = useCallback((fromIndex: number, segs: Segment[]) => {
    const nextIndex = fromIndex + 1
    if (nextIndex >= segs.length) {
      clearBeeps()
      setState((s) => ({ ...s, isRunning: false, isComplete: true, timeRemaining: 0 }))
      playComplete(); haptic('complete')
    } else {
      const dur = segs[nextIndex].duration
      // Anchor to previous endAt to prevent drift accumulation across segments
      const nextPhase = segs[nextIndex].phase
      const nextLabel = segs[nextIndex].label
      if (segs[nextIndex].open) {
        clearBeeps() // starts now (endAtRef = its start); no countdown
      } else {
        endAtRef.current = endAtRef.current + dur * 1000
        scheduleBeeps(endAtRef.current)
      }
      playPhaseStart()
      haptic(nextPhase === 'work' ? 'work' : nextPhase === 'rest' ? 'rest' : nextPhase === 'break' ? 'break' : 'phase')
      if (nextPhase === 'work' && nextLabel !== 'Work') {
        const nextSeg = segs[nextIndex]
        const w = workoutRef.current
        const key = nextSeg.warmup ? `w-${nextSeg.exerciseIndex}` : `${nextSeg.groupIndex}-${nextSeg.exerciseIndex}`
        const ex = segmentExercise(w, nextSeg)
        const sets = nextSeg.warmup
          ? ex?.sets ?? w.warmupBlock?.rounds ?? 1
          : w.exerciseGroups?.[nextSeg.groupIndex]?.rounds ?? w.rounds
        if (ex?.notes && !spokenNotesRef.current.has(key)) {
          spokenNotesRef.current.add(key)
          speakText(`${nextLabel}. ${notesWithSets(ex.notes, sets)}`)
        } else {
          speakText(nextLabel)
        }
      }
      setState((s) => ({ ...s, segmentIndex: nextIndex, timeRemaining: initialTime(segs[nextIndex]) }))
    }
  }, [clearBeeps, scheduleBeeps])

  // After the page was hidden or timers were throttled, several segments may have
  // ended. Jump straight to the right one instead of replaying each transition's
  // sounds and speech in a burst.
  const catchUp = useCallback((fromIndex: number, segs: Segment[]) => {
    const now = Date.now()
    const lateSec = Math.round((now - endAtRef.current) / 1000)
    let idx = fromIndex
    let end = endAtRef.current
    let openAt = -1
    while (end <= now && idx < segs.length - 1) {
      idx++
      if (segs[idx].open) { openAt = end; break } // waits for Done: stop here
      end += segs[idx].duration * 1000
    }
    logTiming(`caught up ${idx - fromIndex} segment(s), ${lateSec} s late`)
    if (openAt >= 0) {
      clearBeeps()
      endAtRef.current = openAt
      playPhaseStart()
      setState((s) => ({ ...s, segmentIndex: idx, timeRemaining: Math.floor((now - openAt) / 1000) }))
      return
    }
    if (end <= now) {
      clearBeeps()
      setState((s) => ({ ...s, segmentIndex: segs.length - 1, isRunning: false, isComplete: true, timeRemaining: 0 }))
      playComplete(); haptic('complete')
      return
    }
    endAtRef.current = end
    scheduleBeeps(end)
    playPhaseStart()
    setState((s) => ({ ...s, segmentIndex: idx, timeRemaining: Math.ceil((end - now) / 1000) }))
  }, [clearBeeps, scheduleBeeps])

  const tick = useCallback(() => {
    const { segmentIndex, isRunning, isComplete } = stateRef.current
    const segs = segmentsRef.current
    if (!isRunning || isComplete) return
    setActiveSeconds(readActiveSeconds())

    // Rep-based exercise: count up, never advance on its own
    if (segs[segmentIndex]?.open) {
      setState((s) => ({ ...s, timeRemaining: Math.max(0, Math.floor((Date.now() - endAtRef.current) / 1000)) }))
      return
    }

    const remainingMs = endAtRef.current - Date.now()

    if (remainingMs > 0) {
      setState((s) => ({ ...s, timeRemaining: Math.ceil(remainingMs / 1000) }))
    } else if (remainingMs > -2000) {
      advanceSegment(segmentIndex, segs)
    } else {
      catchUp(segmentIndex, segs)
    }
  }, [advanceSegment, catchUp])

  const tickRef = useRef(tick)
  tickRef.current = tick

  useEffect(() => {
    if (!state.isRunning) return
    let id: ReturnType<typeof setTimeout>
    // Wake just after the displayed second flips (relative to the segment end),
    // so the number changes in step with the beeps instead of up to 500 ms late
    const loop = () => {
      tickRef.current()
      const r = endAtRef.current - Date.now()
      id = setTimeout(loop, (((r % 1000) + 1000) % 1000) + 15)
    }
    id = setTimeout(loop, 0)
    // Coming back to the foreground: resume audio and resync immediately
    const onVisibility = () => {
      if (document.hidden) return
      initAudio()
      clearTimeout(id)
      loop()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearTimeout(id)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [state.isRunning])

  // (Re)arm the current segment from now: a countdown ends after timeRemaining,
  // a rep-based one started `timeRemaining` seconds ago
  const armCurrent = useCallback(() => {
    const s = stateRef.current
    if (segmentsRef.current[s.segmentIndex]?.open) {
      endAtRef.current = Date.now() - s.timeRemaining * 1000
      clearBeeps()
    } else {
      endAtRef.current = Date.now() + s.timeRemaining * 1000
      scheduleBeeps(endAtRef.current)
    }
  }, [clearBeeps, scheduleBeeps])

  const start = useCallback(() => {
    armCurrent()
    setState((s) => ({ ...s, isRunning: true }))
  }, [armCurrent])

  const pause = useCallback(() => {
    clearBeeps()
    setState((s) => ({ ...s, isRunning: false }))
  }, [clearBeeps])

  const toggle = useCallback(() => {
    const s = stateRef.current
    if (s.isRunning) {
      clearBeeps()
      setState((prev) => ({ ...prev, isRunning: false }))
    } else {
      armCurrent()
      setState((prev) => ({ ...prev, isRunning: true }))
    }
  }, [clearBeeps, armCurrent])

  const reset = useCallback(() => {
    clearBeeps()
    endAtRef.current = 0
    spokenNotesRef.current.clear()
    activeMsRef.current = 0
    runningSinceRef.current = null
    setActiveSeconds(0)
    setState({ segmentIndex: 0, timeRemaining: initialTime(segmentsRef.current[0]), isRunning: false, isComplete: false })
  }, [clearBeeps])

  // run: also start the timer if it was paused ("Start now", "Skip rest", "Done")
  const skipToNext = useCallback((run = false) => {
    const wasRunning = stateRef.current.isRunning
    clearBeeps()
    endAtRef.current = Date.now() // anchor to now so next segment isn't inflated by remaining time
    advanceSegment(stateRef.current.segmentIndex, segmentsRef.current)
    if (run && !wasRunning) setState((s) => (s.isComplete ? s : { ...s, isRunning: true }))
    // Still paused: don't leave the new segment's countdown beeps armed
    else if (!wasRunning) clearBeeps()
  }, [advanceSegment, clearBeeps])

  const skipToNextBreak = useCallback(() => {
    clearBeeps()
    const segs = segmentsRef.current
    const { segmentIndex } = stateRef.current
    // During a break the upcoming group is the one being skipped
    const cur = segs[segmentIndex]
    const skipGroup = cur.phase === 'break' ? cur.groupIndex + 1 : cur.groupIndex
    let targetIdx = segs.length - 1
    for (let i = segmentIndex + 1; i < segs.length; i++) {
      const seg = segs[i]
      // Land on the break after the skipped group, or the next group's first segment when there's no break
      if (seg.phase === 'cooldown' || seg.groupIndex > skipGroup || (seg.phase === 'break' && seg.groupIndex === skipGroup)) {
        targetIdx = i
        break
      }
    }
    const dur = initialTime(segs[targetIdx])
    endAtRef.current = segs[targetIdx].open ? Date.now() : Date.now() + dur * 1000
    // Paused: move without arming the countdown; play/resume arms it
    if (stateRef.current.isRunning && !segs[targetIdx].open) scheduleBeeps(endAtRef.current)
    playPhaseStart()
    haptic('break')
    setState((s) => ({ ...s, segmentIndex: targetIdx, timeRemaining: dur }))
  }, [clearBeeps, scheduleBeeps])

  // "+15 s" during a rest: push the segment end out and re-arm the countdown
  const addTime = useCallback((sec: number) => {
    const s = stateRef.current
    if (s.isComplete || segmentsRef.current[s.segmentIndex]?.open) return
    if (s.isRunning) {
      endAtRef.current += sec * 1000
      scheduleBeeps(endAtRef.current)
    }
    setExtra((e) => ({ idx: s.segmentIndex, sec: (e.idx === s.segmentIndex ? e.sec : 0) + sec }))
    setState((prev) => ({ ...prev, timeRemaining: prev.timeRemaining + sec }))
  }, [scheduleBeeps])

  // Jump past the whole warm-up block to Get ready (or the first superset)
  const skipWarmup = useCallback(() => {
    const segs = segmentsRef.current
    const targetIdx = segs.findIndex((seg) => !seg.warmup)
    clearBeeps()
    if (targetIdx === -1) {
      setState((s) => ({ ...s, segmentIndex: segs.length - 1, isRunning: false, isComplete: true, timeRemaining: 0 }))
      playComplete(); haptic('complete')
      return
    }
    const dur = initialTime(segs[targetIdx])
    if (stateRef.current.isRunning) {
      endAtRef.current = segs[targetIdx].open ? Date.now() : Date.now() + dur * 1000
      if (!segs[targetIdx].open) scheduleBeeps(endAtRef.current)
      playPhaseStart()
      haptic('phase')
    }
    setState((s) => ({ ...s, segmentIndex: targetIdx, timeRemaining: dur }))
  }, [clearBeeps, scheduleBeeps])

  const skipToPrev = useCallback(() => {
    clearBeeps()
    const { segmentIndex, timeRemaining, isRunning } = stateRef.current
    const segs = segmentsRef.current
    const cur = segs[segmentIndex]
    const elapsed = cur?.open ? timeRemaining : (cur?.duration ?? 0) - timeRemaining
    // More than 2 s in: restart this one; otherwise go back one
    const target = elapsed > 2 || segmentIndex === 0 ? segmentIndex : segmentIndex - 1
    const seg = segs[target]
    const t = initialTime(seg)
    endAtRef.current = seg?.open ? Date.now() : Date.now() + t * 1000
    if (isRunning && !seg?.open) scheduleBeeps(endAtRef.current)
    if (target !== segmentIndex) playPhaseStart()
    setState((s) => ({ ...s, segmentIndex: target, timeRemaining: t }))
  }, [clearBeeps, scheduleBeeps])

  const currentSegment = segments[state.segmentIndex]
  const totalDuration = (currentSegment?.duration ?? 1) + (extra.idx === state.segmentIndex ? extra.sec : 0)
  // Rep-based exercises have no end, so no progress fill
  const progress = currentSegment?.open ? 0 : 1 - state.timeRemaining / totalDuration

  const effectiveGroupRounds =
    currentSegment?.warmup ? (workout.warmupBlock?.rounds ?? 1)
    : usesGroups(workout) && (currentSegment?.groupIndex ?? -1) >= 0
      ? ((workout.exerciseGroups ?? [])[currentSegment?.groupIndex ?? 0]?.rounds ?? workout.rounds)
      : workout.rounds

  return {
    phase: state.isComplete ? ('complete' as Phase) : (currentSegment?.phase ?? ('idle' as Phase)),
    timeRemaining: state.timeRemaining,
    totalTime: totalDuration,
    currentRound: currentSegment?.round ?? 0,
    totalRounds: state.isComplete ? workout.rounds : effectiveGroupRounds,
    currentGroup: (currentSegment?.groupIndex ?? -1) + 1,
    totalGroups: (workout.exerciseGroups ?? []).length,
    exerciseName: currentSegment?.label ?? '',
    exerciseIndex: currentSegment?.exerciseIndex ?? 0,
    isWarmup: !!currentSegment?.warmup,
    isOpen: !!currentSegment?.open,          // rep-based: timeRemaining is elapsed seconds
    hasOpen: segments.some((seg) => seg.open),
    activeSeconds,                          // time spent running, pauses excluded
    hasWarmup: segments.some((seg) => seg.warmup),
    isRunning: state.isRunning,
    isComplete: state.isComplete,
    progress,
    segments,
    segmentIndex: state.segmentIndex,
    start,
    pause,
    toggle,
    reset,
    skipToPrev,
    skipToNext,
    skipToNextBreak,
    skipWarmup,
    addTime,
  }
}
