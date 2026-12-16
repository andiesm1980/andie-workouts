export type WorkoutType = 'hiit' | 'circuit' | 'run'
export type Pace = 'walk' | 'jog' | 'run'
export type Phase = 'idle' | 'warmup' | 'work' | 'rest' | 'break' | 'cooldown' | 'complete'

export interface Exercise {
  id: string
  name: string
  workTime?: number // overrides workout.workTime when set
  restTime?: number // overrides workout.restTime when set
  notes?: string
  pace?: Pace // run workouts only
  reps?: string // warm-up only: shown big while the timer runs, e.g. "15 per side"
  sets?: number // warm-up only: rounds this exercise takes part in (default: all)
  // Workout Builder (circuit) only. All optional: an exercise without `mode` is timed.
  mode?: ExerciseMode     // 'time' uses workTime; 'reps' uses repCount and waits for Done
  repCount?: number       // target reps (positive integer)
  weight?: number         // kg; undefined = not entered, 0 is a real value
  perRound?: boolean      // different weight per round: values come from roundSets
  roundSets?: RoundSet[]  // one entry per superset round when perRound is on
}

export type ExerciseMode = 'time' | 'reps'

// One round of a perRound exercise; reps and duration are both kept so switching mode loses nothing
export interface RoundSet {
  weight?: number
  reps?: number
  duration?: number // seconds
}

export interface CompletedSession {
  id: string
  workoutId: string
  workoutName: string
  date: number        // timestamp ms
  durationSeconds: number
  rounds?: number
  feeling?: Feeling // asked on the completion screen; absent in older sessions
  // Sessions marked done without the timer (runs tracked on a watch or treadmill).
  // Absent source = 'timer' (all older sessions). durationSeconds may be 0 when not entered.
  source?: SessionSource
  trackedWith?: TrackedWith
  distanceKm?: number
}

export type SessionSource = 'timer' | 'manual'
export type TrackedWith = 'watch' | 'treadmill' | 'other'

export type Feeling = 'easy' | 'right' | 'hard'

export interface ExerciseGroup {
  id: string
  exercises: Exercise[]
  rounds?: number  // overrides workout.rounds for this superset when set
  restAfter?: number // rest before the next superset; overrides workout.cycleBreak when set
}

// Always played first, before Get ready; kept apart from exerciseGroups so it can't
// be reordered and supersets keep their numbering
export interface WarmupBlock {
  rounds: number
  exercises: Exercise[]
  templateId?: string // still identical to this template; cleared on any edit
}

export interface WarmupTemplate {
  id: string
  name: string
  rounds: number
  exercises: Exercise[]
  updatedAt: number
}

export interface Workout {
  id: string
  name: string
  type: WorkoutType
  workTime: number    // seconds per work interval
  restTime: number    // seconds per rest interval
  intervals: number   // work+rest pairs per cycle (hiit only)
  rounds: number      // sets per group
  cycleBreak: number  // break after all sets of a superset are done (seconds)
  warmup: number      // get ready countdown (seconds)
  cooldown: number    // cool down (seconds)
  exerciseGroups: ExerciseGroup[]
  warmupBlock?: WarmupBlock // circuit workouts only
  trackOutside?: boolean    // done with a watch/treadmill: Today card offers "Mark as done"
  defaultMode?: ExerciseMode // Workout Builder: how new exercises are measured (default time)
  defaultReps?: number       // Workout Builder: reps for new exercises in reps mode (default 12)
  autoStart?: boolean
  pinned?: boolean
  accentColor?: string
  notes?: string
  createdAt: number
}

export interface Reminder {
  id: string
  title: string
  message: string
  startAt: number        // first occurrence, timestamp ms
  repeatWeeks?: number   // repeat every N weeks; undefined = once
  workoutIds: string[]   // workouts that show this reminder's banner
  dueAt: number          // current occurrence, timestamp ms
  snoozedUntil?: number  // hidden until this time
  completed?: boolean    // one-off reminder marked done
  createdAt: number
}
