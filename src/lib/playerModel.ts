// What the player shows for a given moment of a workout, derived from the timer's
// segments. Pure so the layout components stay simple.
import type { Workout, Exercise, Phase } from '@/types/workout'
import { PACE_COLOR, PACE_LABEL, WARMUP_COLOR } from '@/lib/workoutUtils'

export interface PlayerSegment {
  phase: Exclude<Phase, 'idle' | 'complete'>
  duration: number
  label: string
  round: number
  exerciseIndex: number
  groupIndex: number
  warmup?: boolean
}

export const PHASE_COLOR = {
  getReady: '#4e8fff',
  break: '#4e8fff',
  warmup: WARMUP_COLOR,
  rest: '#00d9a0',
  cooldown: '#a87dff',
  done: '#4ade80',
}

export function segExercise(workout: Workout, seg: PlayerSegment | undefined): Exercise | undefined {
  if (!seg) return undefined
  if (seg.warmup) return workout.warmupBlock?.exercises[seg.exerciseIndex]
  return workout.exerciseGroups?.[seg.groupIndex]?.exercises?.[seg.exerciseIndex]
}

/** Colour of a work segment: warm-up orange, run pace colour, or the workout accent. */
export function workColor(workout: Workout, seg: PlayerSegment | undefined): string {
  if (seg?.warmup) return WARMUP_COLOR
  const pace = workout.type === 'run' ? segExercise(workout, seg)?.pace : undefined
  return pace ? PACE_COLOR[pace] : workout.accentColor ?? '#f0407a'
}

export function phaseColor(workout: Workout, seg: PlayerSegment | undefined): string {
  switch (seg?.phase) {
    case 'warmup': return PHASE_COLOR.getReady
    case 'break': return PHASE_COLOR.break
    case 'rest': return PHASE_COLOR.rest
    case 'cooldown': return PHASE_COLOR.cooldown
    default: return workColor(workout, seg)
  }
}

export function phaseLabel(workout: Workout, seg: PlayerSegment | undefined): string {
  switch (seg?.phase) {
    case 'warmup': return 'Get ready'
    case 'break': return 'Break'
    case 'rest': return 'Rest'
    case 'cooldown': return 'Cool down'
    default: {
      if (seg?.warmup) return 'Warm-up'
      const pace = workout.type === 'run' ? segExercise(workout, seg)?.pace : undefined
      return pace ? PACE_LABEL[pace] : 'Work'
    }
  }
}

export interface ExerciseText {
  title: string
  detail?: string                          // e.g. "Left leg", a pace, or a trailing "(…)"
  reps?: { count: string; unit: string }   // shown big instead of the clock
}

const RANGE = String.raw`(\d+(?:\s*[–-]\s*\d+)?)`
const PAREN_REPS = new RegExp(String.raw`\s*\(\s*${RANGE}\s*reps?\s*\)`, 'i')
const PAREN_PER = new RegExp(String.raw`\s*\(\s*${RANGE}\s*(x|por)\s+([^)]+)\)`, 'i')
const BARE_REPS = new RegExp(String.raw`\s*${RANGE}\s*reps?\b`, 'i')
const TRAILING_PAREN = /\s*\(([^)]+)\)\s*$/

const dash = (s: string) => s.replace(/\s*-\s*/g, '–')

/** Split an exercise name into a title, an optional detail and reps when it has them. */
export function describeExercise(name: string, ex: Exercise | undefined, isRun: boolean): ExerciseText {
  if (ex?.reps) {
    const m = ex.reps.match(new RegExp(String.raw`^\s*${RANGE}\s*(.*)$`))
    return m ? { title: name, reps: { count: dash(m[1]), unit: m[2] || 'reps' } } : { title: name, detail: ex.reps }
  }
  if (isRun) return { title: name, detail: ex?.pace ? PACE_LABEL[ex.pace] : undefined }
  let m = name.match(PAREN_REPS)
  if (m) return { title: name.replace(m[0], '').trim(), reps: { count: dash(m[1]), unit: 'reps' } }
  m = name.match(PAREN_PER)
  if (m) return { title: name.replace(m[0], '').trim(), reps: { count: dash(m[1]), unit: `${m[2].toLowerCase() === 'x' ? 'per' : 'por'} ${m[3].trim()}` } }
  m = name.match(BARE_REPS)
  if (m) return { title: name.replace(m[0], '').replace(/[\s·,–-]+$/, '').trim(), reps: { count: dash(m[1]), unit: 'reps' } }
  m = name.match(TRAILING_PAREN)
  if (m) return { title: name.replace(m[0], '').trim(), detail: m[1] }
  return { title: name }
}

/** Key of the block a segment belongs to: the warm-up, a superset/block, or HIIT as one block. */
function blockKey(workout: Workout, seg: PlayerSegment): string {
  if (seg.warmup) return 'warmup'
  return workout.type === 'hiit' ? 'hiit' : `g${seg.groupIndex}`
}

function findWork(segs: PlayerSegment[], from: number): number {
  for (let i = Math.max(0, from); i < segs.length; i++) if (segs[i].phase === 'work') return i
  return -1
}

export interface BarSegment { fill: number }

export interface PlayerModel {
  /** The work segment the screen is about: current while working, otherwise the next one. */
  focusIdx: number
  bar: BarSegment[]
  position: number      // 1-based index of focus within its block
  blockSize: number
  round: number
  rounds: number
  /** Steps of the focus block's current round, for the desktop "This round" list. */
  roundSteps: { idx: number; label: string; duration: number; phase: PlayerSegment['phase'] }[]
}

export function buildPlayerModel(workout: Workout, segs: PlayerSegment[], index: number, progress: number, rounds: (seg: PlayerSegment) => number): PlayerModel {
  const cur = segs[index]
  let focusIdx = cur?.phase === 'work' ? index : findWork(segs, index)
  // Cool down (or anything after the last exercise): stay on the last block, complete
  if (focusIdx === -1) {
    for (let i = segs.length - 1; i >= 0; i--) if (segs[i].phase === 'work') { focusIdx = i; break }
  }
  const focus = segs[focusIdx]
  if (!focus) return { focusIdx: -1, bar: [], position: 0, blockSize: 0, round: 0, rounds: 0, roundSteps: [] }

  const key = blockKey(workout, focus)
  const blockWork = segs.map((s, i) => ({ s, i })).filter(({ s }) => s.phase === 'work' && blockKey(workout, s) === key)
  const afterAll = index > focusIdx // only in cool down: everything is done
  const bar = blockWork.map(({ i }) => ({
    fill: i < index || afterAll ? 1 : i === index ? Math.min(1, Math.max(0, progress)) : 0,
  }))

  const roundSteps = segs
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => (s.phase === 'work' || s.phase === 'rest') && blockKey(workout, s) === key && s.round === focus.round)
    .map(({ s, i }) => ({ idx: i, label: s.label, duration: s.duration, phase: s.phase }))

  return {
    focusIdx,
    bar,
    position: blockWork.findIndex(({ i }) => i === focusIdx) + 1,
    blockSize: blockWork.length,
    round: focus.round,
    rounds: rounds(focus),
    roundSteps,
  }
}

export function fmtClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`
}
