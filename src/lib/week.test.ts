// Run with: npm test  (node --test, TypeScript via Node's type stripping)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeWeeklyStreak, computeBestStreak, weekProgress, weekDays, weekStart } from './week.ts'

// Wed 2 Dec 2026, 10:00 local. Week = Mon 30 Nov – Sun 6 Dec.
const TODAY = new Date(2026, 11, 2, 10).getTime()
const at = (y: number, m: number, d: number, h = 9) => ({ date: new Date(y, m, d, h).getTime() })
// Six planned days, Sunday rest
const SIX = { mon: 'a', tue: 'b', wed: 'c', thu: 'd', fri: 'e', sat: 'f', sun: '__rest__' }

/** Sessions on the given weekday offsets (0 = Monday) of the week starting `monday`. */
function week(monday: Date, offsets: number[]) {
  return offsets.map((o) => at(monday.getFullYear(), monday.getMonth(), monday.getDate() + o))
}
const W0 = new Date(2026, 10, 30) // current week
const W1 = new Date(2026, 10, 23)
const W2 = new Date(2026, 10, 16)
const W3 = new Date(2026, 10, 9)

test('nothing planned → no streak', () => {
  assert.equal(computeWeeklyStreak(week(W1, [0, 1, 2, 3, 4]), {}, TODAY), 0)
  assert.equal(computeWeeklyStreak(week(W1, [0, 1]), { mon: '__rest__', sun: '__rest__' }, TODAY), 0)
})

test('current week in progress neither counts nor breaks the streak', () => {
  const sessions = [...week(W2, [0, 1, 2, 3, 4]), ...week(W1, [0, 1, 2, 3, 4, 5]), ...week(W0, [0])]
  // Mon done, Tue missed, Wed–Sat still possible: 1 + 4 = 5 ≥ 5
  assert.equal(computeWeeklyStreak(sessions, SIX, TODAY), 2)
})

test('current week counts once the threshold is met', () => {
  const sat = new Date(2026, 11, 5, 20).getTime()
  const sessions = [...week(W1, [0, 1, 2, 3, 4]), ...week(W0, [0, 1, 2, 3, 4])]
  assert.equal(computeWeeklyStreak(sessions, SIX, sat), 2)
})

test('current week that can no longer be met breaks the streak', () => {
  const thu = new Date(2026, 11, 3, 10).getTime()
  // Mon–Wed missed: Thu–Sat leaves only 3 of the 5 needed
  const sessions = [...week(W2, [0, 1, 2, 3, 4]), ...week(W1, [0, 1, 2, 3, 4])]
  assert.equal(computeWeeklyStreak(sessions, SIX, thu), 0)
})

test('a short week in the past ends the streak there', () => {
  const sessions = [
    ...week(W3, [0, 1, 2, 3, 4, 5]),
    ...week(W2, [0, 1, 2, 3]), // 4 of 6 — not enough
    ...week(W1, [0, 1, 2, 3, 4]),
    ...week(W0, [0]), // current week still on track
  ]
  assert.equal(computeWeeklyStreak(sessions, SIX, TODAY), 1)
  assert.equal(computeBestStreak(sessions, SIX, TODAY), 1)
})

test('several sessions on one day count as one day', () => {
  // 7 sessions but only 4 distinct days last week → short; this week Mon done, still on track
  const sessions = [...week(W1, [0, 0, 0, 1, 1, 2, 3]), ...week(W0, [0])]
  assert.equal(computeWeeklyStreak(sessions, SIX, TODAY), 0)
  // Same with a fifth distinct day → last week counts
  assert.equal(computeWeeklyStreak([...sessions, ...week(W1, [4])], SIX, TODAY), 1)
})

test('only planned days count: rest and unplanned days do not', () => {
  const plan = { mon: 'a', wed: 'b', fri: 'c', sun: '__rest__' } // 3 planned → threshold 2
  const thisWeek = week(W0, [0]) // Mon done, Wed–Fri still possible
  // Training only on Sunday (rest) or Tue + Thu (unplanned) → last week doesn't count
  assert.equal(computeWeeklyStreak([...week(W1, [6]), ...thisWeek], plan, TODAY), 0)
  assert.equal(computeWeeklyStreak([...week(W1, [1, 3]), ...thisWeek], plan, TODAY), 0)
  // Mon + Fri (planned) → counts
  assert.equal(computeWeeklyStreak([...week(W1, [0, 4]), ...thisWeek], plan, TODAY), 1)
  // X of Y ignores the unplanned Tuesday
  assert.equal(weekProgress([...week(W0, [0, 1])], plan, TODAY).done, 1)
})

test('one planned day needs one workout', () => {
  const plan = { sat: 'a' }
  const sessions = [...week(W2, [5]), ...week(W1, [5])] // Saturday this week still ahead
  assert.equal(computeWeeklyStreak(sessions, plan, TODAY), 2)
})

test('Sunday belongs to the week that started on Monday', () => {
  const sun = new Date(2026, 11, 6, 22).getTime()
  assert.equal(weekStart(sun), new Date(2026, 10, 30).getTime())
  const plan = { sun: 'a' }
  assert.equal(computeWeeklyStreak([{ date: sun }], plan, sun), 1)
})

test('best streak finds the longest run', () => {
  const W4 = new Date(2026, 10, 2), W5 = new Date(2026, 9, 26)
  const sessions = [
    ...week(W5, [0, 1, 2, 3, 4]), ...week(W4, [0, 1, 2, 3, 4]), ...week(W3, [0, 1, 2, 3, 4]),
    ...week(W2, [0]),
    ...week(W1, [0, 1, 2, 3, 4]),
    ...week(W0, [0]), // current week still on track
  ]
  assert.equal(computeBestStreak(sessions, SIX, TODAY), 3)
  assert.equal(computeWeeklyStreak(sessions, SIX, TODAY), 1)
})

test('week progress and day statuses', () => {
  const sessions = [...week(W0, [0, 6])] // Mon + Sunday (rest day, later this week)
  const p = weekProgress(sessions, SIX, TODAY)
  assert.deepEqual(p, { planned: 6, done: 1, threshold: 5, missed: 1, left: 4 })
  const statuses = weekDays(sessions, SIX, TODAY).map((d) => d.status)
  assert.deepEqual(statuses, ['done', 'missed', 'today', 'pending', 'pending', 'pending', 'done'])
})

test('a rest day today shows as rest, not as today', () => {
  const plan = { ...SIX, wed: '__rest__' }
  assert.equal(weekDays([], plan, TODAY)[2].status, 'rest')
})

test('manual sessions (marked done, no timer) count exactly like timer ones', () => {
  // Last week: 3 timer workouts + 2 runs marked done by hand (one without any details)
  const timer = week(W1, [0, 2, 4]).map((s) => ({ ...s, durationSeconds: 2400 }))
  const manual = [
    { ...week(W1, [1])[0], durationSeconds: 2100, source: 'manual' as const, trackedWith: 'watch' as const, distanceKm: 5 },
    { ...week(W1, [3])[0], durationSeconds: 0, source: 'manual' as const },
  ]
  const thisWeek = week(W0, [0])
  assert.equal(computeWeeklyStreak([...timer, ...thisWeek], SIX, TODAY), 0) // 3 of 6: short
  assert.equal(computeWeeklyStreak([...timer, ...manual, ...thisWeek], SIX, TODAY), 1) // 5 of 6: met
  // And they show up in "X of Y done" for the current week
  const tue = { ...week(W0, [1])[0], durationSeconds: 0, source: 'manual' as const }
  assert.equal(weekProgress([...thisWeek, tue], SIX, TODAY).done, 2)
  assert.deepEqual(weekDays([...thisWeek, tue], SIX, TODAY).slice(0, 2).map((d) => d.status), ['done', 'done'])
})
