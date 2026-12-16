import type { Workout, WorkoutType, Pace, Exercise, WarmupBlock, WarmupTemplate } from '@/types/workout'

// Names shown to the user; the internal ids (hiit, circuit, run) stay the same in stored data
export const TYPE_LABEL: Record<WorkoutType, string> = { circuit: 'Workout Builder', hiit: 'Interval Timer', run: 'Run / Walk' }
export const TYPE_ORDER: WorkoutType[] = ['circuit', 'hiit', 'run']

export const PACES: Pace[] = ['walk', 'jog', 'run']
export const PACE_LABEL: Record<Pace, string> = { walk: 'Walk', jog: 'Jog', run: 'Run' }
export const PACE_COLOR: Record<Pace, string> = { walk: '#38bdf8', jog: '#fbbf24', run: '#f0407a' }

// Circuit and run workouts are both built from exercise groups; only HIIT isn't
export function usesGroups(workout: Pick<Workout, 'type'>): boolean {
  return workout.type !== 'hiit'
}

// Exercise notes may spell out a set count ("2 sets of 10 to 12 reps"); show the
// rounds actually configured for the group instead, so edits stay in sync
export function notesWithSets(notes: string, rounds: number): string {
  return notes.replace(/\b\d+\s+sets?\b/i, `${rounds} ${rounds === 1 ? 'set' : 'sets'}`)
}

// Warm-up block: orange so it reads apart from supersets (blue), work (accent) and rest (mint)
export const WARMUP_COLOR = '#fb923c'
export const WARMUP_DEFAULT_TIME = 60 // seconds per set when an exercise has no duration
export const WARMUP_DEFAULT_REST = 0

export function activeWarmup(workout: Workout): WarmupBlock | undefined {
  const block = workout.warmupBlock
  return workout.type === 'circuit' && block && block.exercises.length > 0 ? block : undefined
}

// Play order of the warm-up: an exercise with fewer sets than the block's rounds
// drops out of the later rounds. Rest follows every step except the very last.
export function warmupSteps(block: WarmupBlock) {
  const rounds = Math.max(1, block.rounds || 1)
  const steps: { ex: Exercise; exIdx: number; round: number; work: number; rest: number }[] = []
  for (let round = 1; round <= rounds; round++) {
    block.exercises.forEach((ex, exIdx) => {
      if (round > (ex.sets ?? rounds)) return
      steps.push({ ex, exIdx, round, work: ex.workTime ?? WARMUP_DEFAULT_TIME, rest: ex.restTime ?? WARMUP_DEFAULT_REST })
    })
  }
  if (steps.length) steps[steps.length - 1].rest = 0
  return steps
}

export function computeWarmupTime(workout: Workout): number {
  const block = activeWarmup(workout)
  return block ? warmupSteps(block).reduce((sum, s) => sum + s.work + s.rest, 0) : 0
}

export function warmupFromTemplate(t: WarmupTemplate): WarmupBlock {
  return { rounds: t.rounds, exercises: t.exercises.map((e) => ({ ...e })), templateId: t.id }
}

// "44:50 + 5:00 warm-up": the workout time stays first, the warm-up is added on
// m:ss without a leading zero, for minute-ish warm-up times
export function formatClock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, '0')}`
}

export function formatWarmup(warmup: number): string {
  return `${formatClock(warmup)} warm-up`
}

export function formatWithWarmup(main: number, warmup: number): string {
  return warmup > 0 ? `${formatDuration(main)} + ${formatWarmup(warmup)}` : formatDuration(main)
}

export function computeTotalTime(workout: Workout): number {
  const rounds = Math.max(1, workout.rounds || 1)
  const cycleBreak = workout.cycleBreak || 0
  let total = (workout.warmup || 0) + (workout.cooldown || 0)

  if (workout.type === 'hiit') {
    const intervals = Math.max(1, workout.intervals || 1)
    const perCycle = intervals * workout.workTime + (intervals - 1) * workout.restTime
    total += rounds * perCycle + (rounds - 1) * cycleBreak
  } else {
    const groups = workout.exerciseGroups ?? []
    groups.forEach((group, gIdx) => {
      const exercises = group.exercises ?? []
      const restTime = workout.restTime
      const isLastGroup = gIdx === groups.length - 1
      const groupRounds = group.rounds ?? rounds
      const workPerSet = exercises.reduce((sum, ex) => sum + (ex.workTime ?? workout.workTime), 0)
      const allRests = exercises.reduce((sum, ex) => {
        const r = ex.restTime ?? restTime
        return sum + (r > 0 ? r : 0)
      }, 0)
      // Last set of last group only: no rest after the final exercise
      const lastSetRests = exercises.slice(0, -1).reduce((sum, ex) => {
        const r = ex.restTime ?? restTime
        return sum + (r > 0 ? r : 0)
      }, 0)

      // Every group: last exercise of the last round gets no rest (BREAK or end follows directly)
      const baseTime = (groupRounds - 1) * (workPerSet + allRests) + (workPerSet + lastSetRests)
      total += isLastGroup ? baseTime : baseTime + cycleBreak
    })
  }

  return total
}

export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
  }
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}

export function generateId(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

// Returns '#111111' or '#ffffff' — whichever gives ≥ 4.5:1 WCAG contrast.
// Uses proper relative luminance (IEC 61966-2-1) so vibrant accents get dark text.
export function accentText(hex: string): string {
  const toLinear = (c: number) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  const r = toLinear(parseInt(hex.slice(1, 3), 16) / 255)
  const g = toLinear(parseInt(hex.slice(3, 5), 16) / 255)
  const b = toLinear(parseInt(hex.slice(5, 7), 16) / 255)
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b
  // L > 0.18 → dark text gives ≥ 4.5:1; otherwise white text gives ≥ 4.5:1
  return L > 0.18 ? '#111111' : '#ffffff'
}
