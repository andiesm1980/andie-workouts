// Time / reps / weight rules for Workout Builder exercises. Pure functions (no
// store, no React, only type imports) so they can be unit-tested with node --test.
import type { Exercise, ExerciseGroup, ExerciseMode, RoundSet, Workout } from '../types/workout'

export const DEFAULT_REPS = 12

export function exerciseMode(ex: Pick<Exercise, 'mode'>): ExerciseMode {
  return ex.mode ?? 'time'
}

/**
 * Weight typed by the user, in kg. Empty → undefined (no data), "0" is valid,
 * comma or dot as decimal separator, negatives and non-numbers are rejected.
 */
export function parseWeight(input: string): { ok: true; value: number | undefined } | { ok: false } {
  const t = input.trim().replace(',', '.')
  if (t === '') return { ok: true, value: undefined }
  if (!/^\d*\.?\d+$|^\d+\.$/.test(t)) return { ok: false }
  const v = parseFloat(t)
  return Number.isFinite(v) && v >= 0 ? { ok: true, value: Math.round(v * 100) / 100 } : { ok: false }
}

/** Reps typed by the user: a single positive integer. */
export function parseReps(input: string): number | undefined {
  const t = input.trim()
  if (!/^\d+$/.test(t)) return undefined
  const v = parseInt(t, 10)
  return v > 0 ? v : undefined
}

/** Duration typed as "m:ss" or plain seconds. */
export function parseDuration(input: string): number | undefined {
  const t = input.trim()
  const m = t.match(/^(\d+):([0-5]?\d)$/)
  const v = m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : /^\d+$/.test(t) ? parseInt(t, 10) : NaN
  return Number.isFinite(v) && v > 0 ? v : undefined
}

/** Rounds of a superset (its own count, else the workout's). */
export function groupRounds(group: Pick<ExerciseGroup, 'rounds'>, workout: Pick<Workout, 'rounds'>): number {
  return Math.max(1, group.rounds ?? workout.rounds ?? 1)
}

/** Turn on "different weight per round": every round starts with the current values. */
export function enablePerRound(ex: Exercise, rounds: number, defaultWorkTime: number): Exercise {
  const row: RoundSet = { weight: ex.weight, reps: ex.repCount, duration: ex.workTime ?? defaultWorkTime }
  return { ...ex, perRound: true, roundSets: Array.from({ length: Math.max(1, rounds) }, () => ({ ...row })) }
}

/** Turn it off: round 1's values become the exercise's values. */
export function disablePerRound(ex: Exercise): Exercise {
  const first = ex.roundSets?.[0]
  const { roundSets: _drop, ...rest } = ex // eslint-disable-line @typescript-eslint/no-unused-vars
  if (!first) return { ...rest, perRound: false }
  return {
    ...rest,
    perRound: false,
    weight: first.weight,
    repCount: first.reps ?? ex.repCount,
    workTime: first.duration ?? ex.workTime,
  }
}

/** Keep one row per round when the superset's rounds change: copy the last row, or trim. */
export function syncRoundSets(ex: Exercise, rounds: number): Exercise {
  if (!ex.perRound || !ex.roundSets?.length) return ex
  const n = Math.max(1, rounds)
  const sets = ex.roundSets.slice(0, n)
  while (sets.length < n) sets.push({ ...sets[sets.length - 1] })
  return { ...ex, roundSets: sets }
}

export interface RoundValues {
  mode: ExerciseMode
  reps?: number
  duration: number // seconds; for reps mode only an estimate is meaningful
  weight?: number
}

/** What the exercise asks for in a given round (1-based). */
export function roundValues(ex: Exercise, round: number, defaultWorkTime: number): RoundValues {
  const mode = exerciseMode(ex)
  const row = ex.perRound ? ex.roundSets?.[Math.min(Math.max(round, 1), ex.roundSets.length) - 1] : undefined
  return {
    mode,
    reps: row ? row.reps ?? ex.repCount : ex.repCount,
    duration: (row ? row.duration : undefined) ?? ex.workTime ?? defaultWorkTime,
    weight: row ? row.weight : ex.weight,
  }
}

const kg = (v: number) => `${Number.isInteger(v) ? v : v.toString()}`

/** "15–20 kg" across rounds, "15 kg" if they're all the same, undefined without weights. */
export function weightRange(ex: Exercise): string | undefined {
  const ws = (ex.perRound ? ex.roundSets?.map((r) => r.weight) ?? [] : [ex.weight]).filter((w): w is number => w !== undefined)
  if (!ws.length) return undefined
  const lo = Math.min(...ws), hi = Math.max(...ws)
  return lo === hi ? `${kg(lo)} kg` : `${kg(lo)}–${kg(hi)} kg`
}

// "60s", "90s"; minutes only from 100 s ("1:40")
function clock(sec: number): string {
  return sec < 100 ? `${sec}s` : `${Math.floor(sec / 60)}:${(sec % 60).toString().padStart(2, '0')}`
}

/** Text for the exercise pill in the list: "60s", "10 · 15 kg", "8 reps", or the weight range. */
export function pillText(ex: Exercise, defaultWorkTime: number): string {
  const mode = exerciseMode(ex)
  if (ex.perRound) {
    const range = weightRange(ex)
    if (range) return range
    const v = roundValues(ex, 1, defaultWorkTime)
    return mode === 'reps' ? `${v.reps ?? DEFAULT_REPS} reps` : clock(v.duration)
  }
  if (mode === 'reps') {
    const reps = ex.repCount ?? DEFAULT_REPS
    return ex.weight !== undefined ? `${reps} · ${kg(ex.weight)} kg` : `${reps} reps`
  }
  const t = clock(ex.workTime ?? defaultWorkTime)
  return ex.weight !== undefined ? `${t} · ${kg(ex.weight)} kg` : t
}

/** Rep-based exercises wait for Done, so the workout has no exact duration. */
export function hasRepsExercises(workout: Pick<Workout, 'type' | 'exerciseGroups'>): boolean {
  return workout.type === 'circuit' && (workout.exerciseGroups ?? []).some((g) => (g.exercises ?? []).some((e) => exerciseMode(e) === 'reps'))
}

/** A new exercise starts from the workout's "defaults for new exercises". */
export function newExerciseValues(workout: Pick<Workout, 'defaultMode' | 'defaultReps' | 'workTime'>): Pick<Exercise, 'mode' | 'repCount' | 'workTime'> {
  return { mode: workout.defaultMode ?? 'time', repCount: workout.defaultReps ?? DEFAULT_REPS, workTime: workout.workTime }
}
