// Run with: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Exercise, Workout } from '../types/workout'
import {
  disablePerRound, enablePerRound, exerciseMode, hasRepsExercises, parseWeight, pillText,
  roundValues, syncRoundSets, weightRange,
} from './exerciseModel.ts'

// A workout saved before time/reps existed: no mode, no weight, no per-round data
const OLD: Workout = {
  id: 'old', name: 'Full Body Compound 1', type: 'circuit', workTime: 45, restTime: 20, intervals: 1,
  rounds: 3, cycleBreak: 60, warmup: 10, cooldown: 0, createdAt: 1,
  exerciseGroups: [{ id: 'g1', exercises: [
    { id: 'a', name: 'Chest Press (8–12 rep)' },
    { id: 'b', name: 'Plank', workTime: 30, restTime: 0 },
  ] }],
}

test('an old workout opens the same: timed exercises with their old durations', () => {
  const [a, b] = OLD.exerciseGroups[0].exercises
  assert.equal(exerciseMode(a), 'time')
  assert.deepEqual(roundValues(a, 1, OLD.workTime), { mode: 'time', reps: undefined, duration: 45, weight: undefined })
  assert.deepEqual(roundValues(b, 2, OLD.workTime), { mode: 'time', reps: undefined, duration: 30, weight: undefined })
  assert.equal(pillText(a, OLD.workTime), '45s')
  assert.equal(hasRepsExercises(OLD), false)
  // Reps in a name are not turned into reps mode
  assert.equal(a.name, 'Chest Press (8–12 rep)')
})

test('switching Time ↔ Reps keeps the last value of each mode', () => {
  let ex: Exercise = { id: 'x', name: 'Squat', workTime: 50 }
  ex = { ...ex, mode: 'reps', repCount: 10 }
  ex = { ...ex, mode: 'time' }
  assert.equal(roundValues(ex, 1, 45).duration, 50)
  ex = { ...ex, mode: 'reps' }
  assert.equal(roundValues(ex, 1, 45).reps, 10)
  assert.equal(pillText(ex, 45), '10 reps')
})

test('empty weight vs 0', () => {
  assert.deepEqual(parseWeight(''), { ok: true, value: undefined })
  assert.deepEqual(parseWeight('  '), { ok: true, value: undefined })
  assert.deepEqual(parseWeight('0'), { ok: true, value: 0 })
  assert.deepEqual(parseWeight('17,5'), { ok: true, value: 17.5 })
  assert.deepEqual(parseWeight('17.5'), { ok: true, value: 17.5 })
  assert.deepEqual(parseWeight('-5'), { ok: false })
  assert.deepEqual(parseWeight('abc'), { ok: false })
  // 0 kg is shown; no weight is not
  assert.equal(pillText({ id: 'e', name: 'Push-up', mode: 'reps', repCount: 10, weight: 0 }, 45), '10 · 0 kg')
  assert.equal(pillText({ id: 'e', name: 'Push-up', mode: 'reps', repCount: 10 }, 45), '10 reps')
})

test('turning per-round on copies the current values into every round', () => {
  const ex = enablePerRound({ id: 'c', name: 'Chest Press', mode: 'reps', repCount: 10, weight: 15 }, 3, 45)
  assert.equal(ex.perRound, true)
  assert.deepEqual(ex.roundSets, [
    { weight: 15, reps: 10, duration: 45 }, { weight: 15, reps: 10, duration: 45 }, { weight: 15, reps: 10, duration: 45 },
  ])
  // Rounds are independent copies
  ex.roundSets![1].weight = 17.5
  assert.equal(ex.roundSets![0].weight, 15)
})

test('turning per-round off keeps round 1', () => {
  const on: Exercise = { id: 'c', name: 'Chest Press', mode: 'reps', repCount: 10, weight: 15, perRound: true,
    roundSets: [{ weight: 15, reps: 12 }, { weight: 17.5, reps: 10 }, { weight: 20, reps: 8 }] }
  const off = disablePerRound(on)
  assert.equal(off.perRound, false)
  assert.equal(off.roundSets, undefined)
  assert.equal(off.weight, 15)
  assert.equal(off.repCount, 12)
})

test('per-round rows follow the superset rounds: copy the last, or trim', () => {
  const ex: Exercise = { id: 'c', name: 'Chest Press', mode: 'reps', perRound: true,
    roundSets: [{ weight: 15, reps: 12 }, { weight: 17.5, reps: 10 }, { weight: 20, reps: 8 }] }
  const more = syncRoundSets(ex, 5)
  assert.deepEqual(more.roundSets!.map((r) => r.weight), [15, 17.5, 20, 20, 20])
  const fewer = syncRoundSets(ex, 2)
  assert.deepEqual(fewer.roundSets!.map((r) => r.weight), [15, 17.5])
  // Values per round in the player
  assert.deepEqual(roundValues(ex, 2, 45), { mode: 'reps', reps: 10, duration: 45, weight: 17.5 })
  assert.equal(weightRange(ex), '15–20 kg')
  assert.equal(pillText(ex, 45), '15–20 kg')
  // Not per-round: untouched
  const plain: Exercise = { id: 'p', name: 'Plank' }
  assert.equal(syncRoundSets(plain, 4), plain)
})
