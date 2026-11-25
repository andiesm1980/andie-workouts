'use client'

import { useState, useEffect, useRef, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import { useTimer, segmentExercise } from '@/hooks/useTimer'
import { useWakeLock } from '@/hooks/useWakeLock'
import { initAudio, setSoundEnabled, setVoiceEnabled as setAudioVoiceEnabled, setTimingDebug, subscribeTimingLog, getTimingLog } from '@/lib/audio'
import { formatDuration, formatWarmup, usesGroups, PACE_COLOR, PACE_LABEL, WARMUP_COLOR } from '@/lib/workoutUtils'
import { haptic } from '@/lib/haptics'
import { useWorkoutStore } from '@/store/workoutStore'
import type { Workout, Phase } from '@/types/workout'
import { goHome } from '@/lib/nav'

function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

// Long exercise names step down in size and clamp to two lines so they can't
// push the ring and controls off screen
const NAME_SIZES = { lg: ['text-3xl', 'text-2xl', 'text-xl'], md: ['text-2xl', 'text-xl', 'text-lg'] }
function nameClass(text: string, scale: keyof typeof NAME_SIZES) {
  const step = text.length <= 22 ? 0 : text.length <= 40 ? 1 : 2
  return `${NAME_SIZES[scale][step]} line-clamp-2 break-words`
}

// "8–10 reps" in a name (or failing that, its notes) gets its own line on desktop
const REPS_RE = /(\d+(?:\s*[–-]\s*\d+)?)\s*reps?\b/i
function splitReps(name: string, notes?: string) {
  const m = name.match(REPS_RE)
  if (m) {
    const title = name.replace(m[0], '').replace(/\(\s*\)/g, '').replace(/^[\s·,–—-]+|[\s·,–—(-]+$/g, '').trim()
    return { title: title || name, reps: m[0] }
  }
  return { title: name, reps: notes?.match(REPS_RE)?.[0] }
}

// Desktop focus name: as big as possible within two lines
function focusSize(text: string) {
  if (text.length <= 18) return 'clamp(44px, 4.6vw, 76px)'
  if (text.length <= 32) return 'clamp(36px, 3.6vw, 62px)'
  return 'clamp(28px, 2.7vw, 48px)'
}

function TimingDebugPanel() {
  const lines = useSyncExternalStore(subscribeTimingLog, getTimingLog, getTimingLog)
  return (
    <div className="absolute left-2 right-2 bottom-2 z-40 rounded-xl px-3 py-2 pointer-events-none font-mono text-[10px] leading-relaxed"
      style={{ backgroundColor: 'rgba(0,0,0,0.75)', color: 'rgba(255,255,255,0.7)' }}>
      <p className="text-white/40">Timing diagnostics · gaps should be 1000 ms</p>
      {lines.length === 0 ? <p className="text-white/30">Waiting for a countdown…</p> : lines.map((l, i) => <p key={i}>{l}</p>)}
    </div>
  )
}

const RADIUS = 80
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
const OUTER_RADIUS = 92
const OUTER_CIRCUMFERENCE = 2 * Math.PI * OUTER_RADIUS

interface Props {
  workout: Workout
}

export function TimerDisplay({ workout }: Props) {
  const router = useRouter()
  const timer = useTimer(workout)
  useWakeLock(timer.isRunning)
  const [showQuitConfirm, setShowQuitConfirm] = useState(false)
  const { soundEnabled, setSoundEnabled: storeSoundEnabled, voiceEnabled, setVoiceEnabled: storeSetVoiceEnabled, recordSession, timingDebug } = useWorkoutStore()
  const sessionRecorded = useRef(false)
  const autoStartFired = useRef(false)

  const accentColor = workout.accentColor ?? '#f0407a'
  const isRun = workout.type === 'run'
  const hasGroups = usesGroups(workout)
  const blockWord = isRun ? 'block' : 'superset'

  // Run workouts colour and label each work step by its pace
  const currentSeg = timer.segments[timer.segmentIndex]
  const currentEx = segmentExercise(workout, currentSeg)
  const currentPace = isRun && currentSeg?.phase === 'work' ? currentEx?.pace : undefined
  const [warmupSkipped, setWarmupSkipped] = useState(false)

  const PHASE_CONFIG: Record<Phase, { color: string; label: string }> = {
    idle:     { color: '#4b5a70', label: 'Ready' },
    warmup:   { color: '#4e8fff', label: 'Get Ready' },
    work:     timer.isWarmup ? { color: WARMUP_COLOR, label: 'Warm-up' }
      : currentPace ? { color: PACE_COLOR[currentPace], label: PACE_LABEL[currentPace] }
      : { color: accentColor, label: 'Work' },
    rest:     { color: '#00d9a0', label: 'Rest' },
    break:    { color: '#4e8fff', label: 'Break' },
    cooldown: { color: '#a87dff', label: 'Cool Down' },
    complete: { color: '#4ade80', label: 'Done' },
  }

  useEffect(() => { setSoundEnabled(soundEnabled) }, [soundEnabled])
  useEffect(() => { setAudioVoiceEnabled(voiceEnabled) }, [voiceEnabled])
  useEffect(() => { setTimingDebug(timingDebug) }, [timingDebug])
  const toggleVoice = () => storeSetVoiceEnabled(!voiceEnabled)

  useEffect(() => {
    if (workout.autoStart && !autoStartFired.current) {
      autoStartFired.current = true
      initAudio()
      timer.start()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (timer.isComplete && !sessionRecorded.current) {
      sessionRecorded.current = true
      const total = timer.segments.reduce((s, seg) => s + (seg.warmup && warmupSkipped ? 0 : seg.duration), 0)
      recordSession({ workoutId: workout.id, workoutName: workout.name, date: Date.now(), durationSeconds: total, rounds: workout.rounds })
    }
  }, [timer.isComplete]) // eslint-disable-line react-hooks/exhaustive-deps

  const { color, label } = PHASE_CONFIG[timer.phase]

  const handleToggle = () => { initAudio(); haptic('tap'); timer.toggle() }
  const toggleSound = () => storeSoundEnabled(!soundEnabled)
  const handleSkipNext = () => { haptic('tap'); timer.skipToNext() }
  const handleSkipPrev = () => { haptic('tap'); timer.skipToPrev() }
  const handleSkipSuperset = () => { haptic('tap'); timer.skipToNextBreak() }
  const handleSkipWarmup = () => { haptic('tap'); setWarmupSkipped(true); timer.skipWarmup() }
  const handleRestart = () => { setWarmupSkipped(false); timer.reset() }
  const handleQuit = () => { timer.reset(); goHome(router) }

  const isSkippable = timer.phase === 'rest' || timer.phase === 'break'

  // Desktop keyboard shortcuts: Space play/pause, arrows skip
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!window.matchMedia('(min-width: 1024px)').matches || showQuitConfirm) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return
      if (e.code === 'Space') {
        e.preventDefault()
        // A focused button would also "click" on Space and toggle twice
        if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
        if (!e.repeat) handleToggle()
      } else if (e.key === 'ArrowRight') {
        e.preventDefault(); handleSkipNext()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault(); handleSkipPrev()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const ringProgress = timer.isComplete ? 0 : timer.totalTime > 0 ? 1 - timer.timeRemaining / timer.totalTime : 0
  const dashOffset = CIRCUMFERENCE * ringProgress
  const segsBefore = timer.segments.slice(0, timer.segmentIndex)
  const elapsed = segsBefore.reduce((s, seg) => s + seg.duration, 0) +
    ((timer.segments[timer.segmentIndex]?.duration ?? 0) - timer.timeRemaining)
  const segsAfter = timer.segments.slice(timer.segmentIndex + 1)
  const workoutRemaining = timer.isComplete ? 0 : timer.timeRemaining + segsAfter.reduce((s, seg) => s + seg.duration, 0)
  const totalWorkoutDuration = timer.segments.reduce((s, seg) => s + seg.duration, 0)
  const overallProgress = timer.isComplete ? 1 : totalWorkoutDuration > 0 ? elapsed / totalWorkoutDuration : 0
  const outerDashOffset = OUTER_CIRCUMFERENCE * (1 - overallProgress)
  const showCounters = timer.currentRound > 0 && !timer.isComplete && !timer.isWarmup && timer.phase !== 'warmup' && timer.phase !== 'cooldown'

  // Completion stats
  const warmupDur = warmupSkipped ? 0 : timer.segments.reduce((s, seg) => s + (seg.warmup ? seg.duration : 0), 0)
  const allSegsDur = timer.segments.reduce((s, seg) => s + (seg.warmup ? 0 : seg.duration), 0)
  const workSegs = timer.segments.filter((s) => s.phase === 'work' && !s.warmup)
  const totalWorkDur = workSegs.reduce((s, seg) => s + seg.duration, 0)
  // Run workouts report time spent jogging or running instead of all work
  const runningDur = workSegs
    .filter((seg) => {
      const pace = segmentExercise(workout, seg)?.pace
      return pace === 'run' || pace === 'jog'
    })
    .reduce((s, seg) => s + seg.duration, 0)
  const completionExCount = workout.type === 'circuit'
    ? (workout.exerciseGroups ?? []).flatMap((g) => g.exercises ?? []).length
    : isRun
      ? (workout.exerciseGroups ?? []).length
      : workSegs.length
  const completionStatLabel = workout.type === 'circuit' ? 'Exercises' : isRun ? 'Blocks' : 'Intervals'

  // Circuit exercise list
  const currentGroupExercises = hasGroups
    ? (workout.exerciseGroups ?? [])[timer.currentGroup - 1]?.exercises ?? []
    : []
  const nextGroupExercises = hasGroups
    ? (workout.exerciseGroups ?? [])[timer.currentGroup]?.exercises ?? []
    : []
  const nextGroupRounds = hasGroups
    ? ((workout.exerciseGroups ?? [])[timer.currentGroup]?.rounds ?? workout.rounds)
    : workout.rounds

  // Display counters: during break, show the NEXT group/round (not the completed one)
  const displayGroup = timer.phase === 'break' ? timer.currentGroup + 1 : timer.currentGroup
  const displayRound = timer.phase === 'break' ? 1 : timer.currentRound

  const activeRing = (
    <div
      className="relative flex items-center justify-center"
      onClick={isSkippable ? handleSkipNext : undefined}
      style={{ cursor: isSkippable ? 'pointer' : 'default' }}
    >
      <svg viewBox="0 0 200 200" className="w-[82vw] max-w-[340px] @[600px]:w-[min(52vh,360px)] @[600px]:max-w-none @[1024px]:w-[min(70vh,40cqw)]">
        <circle cx="100" cy="100" r={OUTER_RADIUS} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="2.5" />
        <circle cx="100" cy="100" r={OUTER_RADIUS} fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="2.5"
          strokeLinecap="round" strokeDasharray={OUTER_CIRCUMFERENCE} strokeDashoffset={outerDashOffset}
          transform="rotate(-90 100 100)" style={{ transition: 'stroke-dashoffset 1s linear' }} />
        <circle cx="100" cy="100" r={RADIUS} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="10" />
        <circle cx="100" cy="100" r={RADIUS} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE} strokeDashoffset={dashOffset} transform="rotate(-90 100 100)"
          style={{ transition: 'stroke-dashoffset 0.9s linear, stroke 0.5s ease', filter: `drop-shadow(0 0 9px ${color}cc)` }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center" style={{ gap: 5 }}>
        <p key={timer.timeRemaining} className="text-white font-light tabular-nums @[1024px]:!text-[min(14vh,8cqw)]"
          style={{ fontSize: 'clamp(34px, 10.5vw, 52px)', fontVariantNumeric: 'tabular-nums', letterSpacing: '-1px', animation: 'timeStep 0.22s ease-out' }}>
          {formatTime(timer.timeRemaining)}
        </p>
        {!timer.isComplete && timer.phase !== 'idle' && (
          <p className="text-xs @[1024px]:text-[min(2.6vh,1.5cqw)] font-semibold tracking-widest uppercase transition-colors duration-500" style={{ color }}>{label}</p>
        )}
        {!timer.isComplete && (
          <p className="text-white/35 text-[11px] @[1024px]:text-[min(2.2vh,1.25cqw)] tabular-nums mt-0.5">{formatTime(workoutRemaining)} left</p>
        )}
      </div>
    </div>
  )

  const completeRing = (
    <div className="relative flex items-center justify-center">
      <svg viewBox="0 0 200 200" className="w-[82vw] max-w-[340px] @[600px]:w-[min(52vh,360px)] @[600px]:max-w-none @[1024px]:w-[min(70vh,40cqw)]">
        <circle cx="100" cy="100" r={OUTER_RADIUS} fill="none" stroke="rgba(74,222,128,0.08)" strokeWidth="2.5" />
        <circle cx="100" cy="100" r={RADIUS} fill="none" stroke="rgba(74,222,128,0.12)" strokeWidth="10" />
        <circle cx="100" cy="100" r={RADIUS} fill="none" stroke="#4ade80" strokeWidth="10" strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE} strokeDashoffset={0} transform="rotate(-90 100 100)"
          style={{ filter: 'drop-shadow(0 0 14px rgba(74,222,128,0.65))' }} />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <svg viewBox="0 0 24 24" fill="none" stroke="#4ade80" className="w-11 h-11 @[1024px]:w-[min(9vh,5cqw)] @[1024px]:h-[min(9vh,5cqw)]" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
          style={{ filter: 'drop-shadow(0 0 8px rgba(74,222,128,0.7))' }}>
          <polyline points="20 6 9 17 4 12" />
        </svg>
      </div>
    </div>
  )

  // ── Desktop right column ──────────────────────────────────────────────────
  // One focus text: the current exercise while working, otherwise the one coming up
  const segs = timer.segments
  const groups = workout.exerciseGroups ?? []
  const findWork = (from: number) => {
    for (let i = Math.max(0, from); i < segs.length; i++) if (segs[i].phase === 'work') return i
    return -1
  }
  const nextAfter = (i: number) => hasGroups ? findWork(i + 1) : (i + 1 < segs.length ? i + 1 : -1)
  const focusIdx = timer.phase === 'work' ? timer.segmentIndex
    : timer.phase === 'cooldown' ? -1
    : findWork(timer.segmentIndex)
  const focusSeg = focusIdx >= 0 ? segs[focusIdx] : undefined
  const focusEx = focusSeg && hasGroups ? segmentExercise(workout, focusSeg) : undefined
  const focus = !focusSeg
    ? { title: PHASE_CONFIG[timer.phase].label, reps: undefined }
    : focusEx?.reps ? { title: focusSeg.label, reps: focusEx.reps }
    : splitReps(hasGroups ? focusSeg.label : 'Work', focusEx?.notes)
  const focusColor = focusSeg?.warmup ? WARMUP_COLOR : focusEx?.pace ? PACE_COLOR[focusEx.pace] : accentColor
  const focusTag = timer.phase === 'work' ? null
    : timer.phase === 'idle' ? 'Up first'
    : timer.phase === 'warmup' ? 'Get ready'
    : timer.phase === 'rest' ? 'Rest'
    : timer.phase === 'break' ? 'Break'
    : null
  const focusChips: string[] = []
  if (focusSeg?.warmup) {
    const rounds = workout.warmupBlock?.rounds ?? 1
    focusChips.push('Warm-up')
    if (rounds > 1) focusChips.push(`Round ${focusSeg.round}/${rounds}`)
  } else if (focusSeg && hasGroups) {
    const groupRounds = groups[focusSeg.groupIndex]?.rounds ?? workout.rounds
    if (timer.totalGroups > 1) focusChips.push(`${isRun ? 'Block' : 'Superset'} ${focusSeg.groupIndex + 1}/${timer.totalGroups}`)
    if (groupRounds > 1) focusChips.push(`Round ${focusSeg.round}/${groupRounds}`)
  } else if (focusSeg) {
    focusChips.push(`Round ${focusSeg.round}/${timer.totalRounds}`)
    if (workout.intervals > 1) focusChips.push(`Interval ${focusSeg.exerciseIndex + 1}/${workout.intervals}`)
  }
  const upNextIdx = nextAfter(focusIdx >= 0 ? focusIdx : timer.segmentIndex)
  const thenIdx = upNextIdx >= 0 ? nextAfter(upNextIdx) : -1

  // Progress bar slices: one per superset/block (or per round for HIIT)
  const slices: { start: number; dur: number }[] = []
  {
    let t = 0, lastKey = ''
    for (const s of segs) {
      const key = s.warmup ? 'warmup-block' : s.phase === 'warmup' || s.phase === 'cooldown' ? s.phase : String(hasGroups ? s.groupIndex : s.round)
      if (key !== lastKey) { slices.push({ start: t, dur: 0 }); lastKey = key }
      slices[slices.length - 1].dur += s.duration
      t += s.duration
    }
  }

  const desktopPanel = (
    <div className="w-full max-w-[640px] flex flex-col" style={{ gap: 'clamp(20px, 2.6vh, 36px)' }}>
      {/* Context chips */}
      {focusChips.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {focusChips.map((c) => (
            <span key={c} className="font-semibold tabular-nums rounded-full"
              style={{ fontSize: 'clamp(16px, 1.4vw, 24px)', padding: '0.3em 0.8em', backgroundColor: `${focusSeg?.warmup ? WARMUP_COLOR : accentColor}24`, color: focusSeg?.warmup ? WARMUP_COLOR : accentColor }}>
              {c}
            </span>
          ))}
        </div>
      )}

      {/* Focus */}
      <div>
        {focusTag && (
          <p className="font-semibold tracking-widest uppercase mb-2 transition-colors duration-500"
            style={{ fontSize: 'clamp(16px, 1.4vw, 24px)', color }}>
            {focusTag}
          </p>
        )}
        <p className="text-white font-bold leading-[1.05] line-clamp-2 break-words"
          style={{ fontSize: focusSize(focus.title), letterSpacing: '-0.02em' }}>
          {focus.title}
        </p>
        {focus.reps && (
          <p className="font-semibold mt-3 tabular-nums" style={{ fontSize: 'clamp(20px, 1.8vw, 30px)', color: focusColor }}>
            {focus.reps}
          </p>
        )}
      </div>

      {/* Up next */}
      <div className="rounded-3xl" style={{ padding: 'clamp(16px, 1.6vw, 28px)', backgroundColor: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)' }}>
        <p className="text-white/35 uppercase tracking-widest font-semibold mb-1" style={{ fontSize: 'clamp(12px, 0.9vw, 15px)' }}>Next</p>
        <div className="flex items-baseline justify-between gap-4">
          <p className="text-white/85 font-semibold leading-tight line-clamp-2 break-words" style={{ fontSize: 'clamp(22px, 2vw, 32px)' }}>
            {upNextIdx >= 0 ? segs[upNextIdx].label : 'Finish'}
          </p>
          {upNextIdx >= 0 && (
            <span className="text-white/45 tabular-nums shrink-0" style={{ fontSize: 'clamp(20px, 1.7vw, 28px)' }}>
              {formatTime(segs[upNextIdx].duration)}
            </span>
          )}
        </div>
        {thenIdx >= 0 && (
          <p className="text-white/30 mt-2 truncate" style={{ fontSize: 'clamp(15px, 1.2vw, 20px)' }}>
            Then {segs[thenIdx].label} · {formatTime(segs[thenIdx].duration)}
          </p>
        )}
      </div>

      {/* Controls */}
      <div className="flex items-center justify-center" style={{ gap: 'clamp(28px, 3vw, 56px)' }}>
        <button onClick={handleSkipPrev} aria-label="Previous (←)"
          className="rounded-full flex items-center justify-center transition-all active:scale-90 hover:bg-white/12"
          style={{ width: 'clamp(56px, 4.4vw, 80px)', height: 'clamp(56px, 4.4vw, 80px)', backgroundColor: 'rgba(255,255,255,0.07)', color: 'rgba(255,255,255,0.55)' }}>
          <svg width="42%" height="42%" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" /></svg>
        </button>
        <button onClick={handleToggle} aria-label={timer.isRunning ? 'Pause (Space)' : 'Play (Space)'}
          className={`rounded-full flex items-center justify-center transition-all active:scale-95${timer.phase === 'idle' ? ' animate-pulse' : ''}`}
          style={{ width: 'clamp(84px, 6.6vw, 120px)', height: 'clamp(84px, 6.6vw, 120px)', backgroundColor: color, boxShadow: `0 0 40px ${color}70` }}>
          {timer.isRunning ? (
            <svg width="34%" height="34%" viewBox="0 0 24 24" fill="#0a0a14">
              <rect x="5" y="4" width="4" height="16" rx="1.5" /><rect x="15" y="4" width="4" height="16" rx="1.5" />
            </svg>
          ) : (
            <svg width="34%" height="34%" viewBox="0 0 24 24" fill="#0a0a14"><path d="M6 4l14 8-14 8V4z" /></svg>
          )}
        </button>
        <button onClick={handleSkipNext} aria-label="Next (→)"
          className="rounded-full flex items-center justify-center transition-all active:scale-90 hover:bg-white/12"
          style={{ width: 'clamp(56px, 4.4vw, 80px)', height: 'clamp(56px, 4.4vw, 80px)', backgroundColor: 'rgba(255,255,255,0.07)', color: 'rgba(255,255,255,0.75)' }}>
          <svg width="42%" height="42%" viewBox="0 0 24 24" fill="currentColor"><path d="M6 18l8.5-6L6 6v12zM16 6h2v12h-2z" /></svg>
        </button>
      </div>
      {timer.isWarmup ? (
        <button onClick={handleSkipWarmup} className="self-center -mt-2 rounded-full font-semibold tracking-wide transition-all active:scale-95 hover:brightness-125"
          style={{ fontSize: 'clamp(14px, 1.1vw, 18px)', padding: '0.4em 1.1em', backgroundColor: WARMUP_COLOR + '1f', color: WARMUP_COLOR }}>
          Skip warm-up →
        </button>
      ) : hasGroups && (timer.phase === 'break' || timer.phase === 'work' || timer.phase === 'rest') && (
        <button onClick={handleSkipSuperset} className="self-center -mt-2 text-white/25 hover:text-white/50 tracking-wide transition-colors"
          style={{ fontSize: 'clamp(13px, 1vw, 16px)' }}>
          Skip {blockWord} →
        </button>
      )}

      {/* Segmented progress */}
      <div>
        <div className="flex" style={{ gap: 5, height: 'clamp(10px, 0.8vw, 12px)' }}>
          {slices.map((sl, i) => {
            const fill = sl.dur > 0 ? Math.min(1, Math.max(0, (elapsed - sl.start) / sl.dur)) : 0
            const isCurrent = elapsed >= sl.start && elapsed < sl.start + sl.dur
            return (
              <div key={i} className="h-full rounded-full overflow-hidden"
                style={{ flexGrow: sl.dur, flexBasis: 0, minWidth: 8, backgroundColor: isCurrent ? `${color}2a` : 'rgba(255,255,255,0.08)' }}>
                <div className="h-full rounded-full"
                  style={{ width: `${fill * 100}%`, backgroundColor: isCurrent ? color : 'rgba(255,255,255,0.3)', transition: 'width 1s linear, background-color 0.5s ease' }} />
              </div>
            )
          })}
        </div>
        <div className="flex justify-between mt-3 tabular-nums" style={{ fontSize: 'clamp(18px, 1.5vw, 26px)' }}>
          <span className="text-white/45">{formatTime(elapsed)}</span>
          <span className="text-white/45">−{formatTime(workoutRemaining)}</span>
        </div>
      </div>
    </div>
  )

  return (
    <div className="@container flex flex-col h-[100dvh] select-none relative overflow-hidden" style={{ backgroundColor: '#12121a' }}>

      {/* Ambient phase glow — fills top of screen in current phase color */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: timer.isComplete
            ? 'radial-gradient(ellipse 100% 50% at 50% 0%, rgba(74,222,128,0.12) 0%, transparent 70%)'
            : `radial-gradient(ellipse 100% 50% at 50% 0%, ${color}18 0%, transparent 68%)`,
          transition: 'background 0.8s ease',
          zIndex: 0,
        }}
      />

      {/* Top bar */}
      <div className="shrink-0 flex items-center justify-between px-5 @[600px]:px-8 relative z-10"
        style={{ paddingTop: 'max(env(safe-area-inset-top), 18px)', paddingBottom: 10 }}>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowQuitConfirm(true)}
            className="w-9 h-9 flex items-center justify-center rounded-full transition-colors active:scale-90"
            style={{ backgroundColor: 'rgba(239,68,68,0.14)' }} aria-label="Close">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="rgba(248,113,113,0.8)" strokeWidth="2.5" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
          <button onClick={toggleSound}
            className="w-9 h-9 flex items-center justify-center rounded-full transition-colors active:scale-90"
            style={{ backgroundColor: 'rgba(255,255,255,0.08)' }} aria-label={soundEnabled ? 'Mute' : 'Unmute'}>
            {soundEnabled ? (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" />
              </svg>
            ) : (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <line x1="23" y1="9" x2="17" y2="15" /><line x1="17" y1="9" x2="23" y2="15" />
              </svg>
            )}
          </button>
          <button onClick={toggleVoice}
            className="w-9 h-9 flex items-center justify-center rounded-full transition-colors active:scale-90"
            style={{ backgroundColor: 'rgba(255,255,255,0.08)' }} aria-label={voiceEnabled ? 'Disable voice' : 'Enable voice'}>
            {voiceEnabled ? (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8" />
              </svg>
            ) : (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="1" y1="1" x2="23" y2="23" />
                <path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6" />
                <path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23M12 19v4M8 23h8" />
              </svg>
            )}
          </button>
        </div>
        <span className="text-white/30 text-sm truncate max-w-[160px] @[600px]:max-w-xs">{workout.name}</span>
        <div className="min-w-[48px] flex flex-col items-end gap-1">
          {showCounters && hasGroups && timer.totalGroups > 1 && (
            <span className="text-white/55 text-sm font-semibold tabular-nums leading-tight">{displayGroup}/{timer.totalGroups}</span>
          )}
          {showCounters && (
            <span
              className="text-xs font-semibold tabular-nums px-2 py-0.5 rounded-full"
              style={{ backgroundColor: `${color}28`, color }}
            >
              {displayRound}/{timer.totalRounds}
            </span>
          )}
        </div>
      </div>

      {/* Main: single column → two column at 600px container width */}
      <div className="flex-1 min-h-0 flex flex-col @[600px]:flex-row relative z-10">

        {/* Ring — flex-1 so it expands to fill available space, ring centers within */}
        <div className="flex-1 flex flex-col items-center justify-center pt-6 px-6 @[600px]:pt-0">
          {timer.isComplete ? completeRing : activeRing}
          {(timer.phase === 'rest' || timer.phase === 'break') && timer.isRunning && (
            <p className="text-white/20 text-[11px] mt-2 text-center tracking-widest uppercase">tap ring to skip</p>
          )}
        </div>

        {/* Desktop: large, readable-from-a-distance column */}
        {!timer.isComplete && (
          <div className="hidden @[1024px]:flex flex-1 items-center justify-center px-12 pb-8">
            {desktopPanel}
          </div>
        )}

        {/* Phase info + controls — shrink-0 so they pin to the bottom */}
        <div className={`shrink-0 flex flex-col @[600px]:flex-1 @[600px]:justify-center${timer.isComplete ? '' : ' @[1024px]:hidden'}`}>

          {/* Info */}
          <div className="text-center @[600px]:text-left px-6 @[600px]:px-10 mb-8 @[600px]:mb-6">
            {timer.isComplete ? (
              <>
                <p className="text-white font-bold text-2xl mb-1">Workout complete!</p>
                <p className="text-white/35 text-sm mb-5 truncate">{workout.name}</p>
                <div className="grid grid-cols-2 gap-2.5 @[600px]:justify-start">
                  {[
                    { label: 'Duration', value: formatDuration(allSegsDur), extra: warmupDur > 0 ? `+ ${formatWarmup(warmupDur)}` : undefined },
                    isRun
                      ? { label: 'Jog + run', value: formatDuration(runningDur) }
                      : { label: 'Active work', value: formatDuration(totalWorkDur) },
                    { label: 'Rounds', value: String(timer.totalRounds) },
                    { label: completionStatLabel, value: String(completionExCount) },
                  ].map(({ label, value, extra }: { label: string; value: string; extra?: string }) => (
                    <div key={label} className="flex flex-col items-center px-3 py-3 rounded-2xl"
                      style={{ backgroundColor: 'rgba(74,222,128,0.07)', border: '1px solid rgba(74,222,128,0.13)' }}>
                      <span className="text-white font-bold text-lg tabular-nums">{value}</span>
                      {extra && <span className="text-xs font-semibold tabular-nums" style={{ color: WARMUP_COLOR }}>{extra}</span>}
                      <span className="text-white/40 text-[11px] mt-0.5 uppercase tracking-wide">{label}</span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <>
                {timer.isWarmup && (
                  <p className="text-xs font-semibold tracking-widest uppercase mb-1.5" style={{ color: WARMUP_COLOR }}>
                    Warm-up · Round {timer.currentRound}/{timer.totalRounds}
                  </p>
                )}
                {/* Exercise notes are spoken, not shown — they crowded the screen */}
                {timer.phase === 'work' && hasGroups ? (
                  <>
                    <p className={`text-white font-semibold leading-snug ${nameClass(timer.exerciseName, 'lg')}`}>{timer.exerciseName}</p>
                    {currentEx?.reps && (
                      <p className="text-base font-semibold mt-1 tabular-nums" style={{ color }}>{currentEx.reps}</p>
                    )}
                  </>
                ) : timer.phase === 'work' ? (
                  <p className="text-white/40 text-base font-light">{showCounters ? `Round ${timer.currentRound} of ${timer.totalRounds}` : 'Interval'}</p>
                ) : timer.phase === 'rest' && hasGroups && timer.segments[timer.segmentIndex + 1]?.phase === 'work' ? (
                  (() => {
                    const nextText = `Next: ${timer.segments[timer.segmentIndex + 1].label}`
                    return <p className={`text-white font-semibold leading-snug ${nameClass(nextText, 'lg')}`}>{nextText}</p>
                  })()
                ) : timer.phase === 'rest' ? (
                  <p className="text-white/40 text-base font-light">{showCounters ? `Round ${timer.currentRound} of ${timer.totalRounds}` : 'Recover'}</p>
                ) : timer.phase === 'break' && hasGroups ? (
                  <>
                    <p className="text-white/40 text-sm font-light tracking-wide uppercase">Next {blockWord}</p>
                    <p className="text-white/25 text-xs mt-0.5">
                      {isRun ? `${nextGroupRounds}×` : `${nextGroupRounds} rounds · ${workout.workTime}s work · ${workout.restTime}s rest`}
                    </p>
                  </>
                ) : null}

                {/* Circuit exercise list */}
                {hasGroups && timer.phase === 'break' && nextGroupExercises.length > 0 ? (
                  <div className="mt-4 flex flex-col gap-3 @[600px]:text-left">
                    {nextGroupExercises.map((ex) => (
                      <div key={ex.id} className="flex items-start gap-3 py-1 px-2 rounded-lg -mx-2">
                        <div className="w-2 h-2 rounded-full shrink-0 mt-3" style={{ backgroundColor: ex.pace ? PACE_COLOR[ex.pace] : 'rgba(255,255,255,0.5)' }} />
                        <p className={`font-semibold leading-snug ${nameClass(ex.name, 'md')}`} style={{ color: 'rgba(255,255,255,0.9)' }}>{ex.name}</p>
                      </div>
                    ))}
                  </div>
                ) : hasGroups && timer.phase !== 'break' && currentGroupExercises.length > 1 ? (
                  <div className="mt-3 flex flex-col gap-0.5 @[600px]:text-left">
                    {currentGroupExercises.map((ex, i) => {
                      const isCurrent = i === timer.exerciseIndex && timer.phase === 'work'
                      const isDone = i < timer.exerciseIndex || (i === timer.exerciseIndex && timer.phase === 'rest')
                      const rowColor = ex.pace ? PACE_COLOR[ex.pace] : accentColor
                      return (
                        <div key={ex.id} className="flex items-center gap-2 py-0.5 px-2 rounded-lg -mx-2 transition-colors"
                          style={{ backgroundColor: isCurrent ? `${rowColor}18` : 'transparent' }}>
                          <div className="w-1.5 h-1.5 rounded-full shrink-0 transition-colors"
                            style={{ backgroundColor: isCurrent ? rowColor : isDone ? 'rgba(255,255,255,0.15)' : 'rgba(255,255,255,0.1)' }} />
                          <span className="text-sm transition-colors truncate"
                            style={{ color: isCurrent ? 'rgba(255,255,255,0.9)' : isDone ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.35)' }}>
                            {ex.name}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                ) : null}

                {/* Next up */}
                {!(hasGroups && (timer.phase === 'break' ? nextGroupExercises.length > 0 : currentGroupExercises.length > 1)) && timer.segmentIndex < timer.segments.length - 1 && (
                  <p className="text-white/35 text-xs mt-2">
                    Next — <span className="text-white/55">{timer.segments[timer.segmentIndex + 1].label} · {formatTime(timer.segments[timer.segmentIndex + 1].duration)}</span>
                  </p>
                )}
              </>
            )}
          </div>

          {/* Controls */}
          <div className="shrink-0 px-6 @[600px]:px-10"
            style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 28px)' }}>
            {timer.isComplete ? (
              <div className="flex gap-3">
                <button onClick={handleRestart}
                  className="flex-1 py-4 rounded-2xl text-white/55 font-medium text-sm border border-white/10 transition-colors hover:border-white/20">
                  Restart
                </button>
                <button onClick={() => goHome(router)}
                  className="flex-1 py-4 rounded-2xl font-semibold text-sm transition-colors"
                  style={{ backgroundColor: '#4ade80', color: '#0a0a14', boxShadow: '0 6px 24px rgba(74,222,128,0.45)' }}>
                  Done
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-center gap-12 mb-5">
                  <button onClick={handleSkipPrev} className="transition-all active:scale-90" style={{ color: 'rgba(255,255,255,0.35)' }}>
                    <svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" /></svg>
                  </button>
                  <button onClick={handleToggle}
                    className={`rounded-full flex items-center justify-center transition-all active:scale-95${timer.phase === 'idle' ? ' animate-pulse' : ''}`}
                    style={{
                      backgroundColor: color,
                      width: 70, height: 70,
                      boxShadow: `0 0 32px ${color}70`,
                    }}>
                    {timer.isRunning ? (
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="#0a0a14">
                        <rect x="5" y="4" width="4" height="16" rx="1.5" /><rect x="15" y="4" width="4" height="16" rx="1.5" />
                      </svg>
                    ) : (
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="#0a0a14"><path d="M6 4l14 8-14 8V4z" /></svg>
                    )}
                  </button>
                  <button onClick={handleSkipNext} className="transition-all active:scale-90" style={{ color: 'rgba(255,255,255,0.6)' }}>
                    <svg width="34" height="34" viewBox="0 0 24 24" fill="currentColor"><path d="M6 18l8.5-6L6 6v12zM16 6h2v12h-2z" /></svg>
                  </button>
                </div>

                {/* Skip the whole warm-up, or the current superset/block */}
                {timer.isWarmup ? (
                  <button
                    onClick={handleSkipWarmup}
                    className="block mx-auto px-4 py-1.5 rounded-full text-xs font-semibold tracking-wide transition-all active:scale-95 mb-4"
                    style={{ backgroundColor: WARMUP_COLOR + '1f', color: WARMUP_COLOR }}
                  >
                    Skip warm-up →
                  </button>
                ) : hasGroups && (timer.phase === 'break' || timer.phase === 'work' || timer.phase === 'rest') && (
                  <button
                    onClick={handleSkipSuperset}
                    className="w-full text-center text-white/20 text-xs tracking-wide transition-colors active:text-white/50 mb-4"
                  >
                    Skip {blockWord} →
                  </button>
                )}

                {/* Progress bar footer */}
                <div className="flex items-center gap-3 pt-3" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                  <span className="text-white/30 text-xs tabular-nums shrink-0 w-10">{formatTime(elapsed)}</span>
                  <div className="flex-1 h-1 rounded-full overflow-hidden" style={{ backgroundColor: 'rgba(255,255,255,0.08)' }}>
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${overallProgress * 100}%`,
                        backgroundColor: color,
                        transition: 'width 1s linear, background-color 0.5s ease',
                      }}
                    />
                  </div>
                  <span className="text-white/30 text-xs tabular-nums shrink-0 w-10 text-right">{formatTime(workoutRemaining)}</span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {timingDebug && <TimingDebugPanel />}

      {/* Quit confirm sheet */}
      {showQuitConfirm && (
        <div className="fixed inset-0 z-50 flex items-end" style={{ backgroundColor: 'rgba(0,0,0,0.55)' }} onClick={() => setShowQuitConfirm(false)}>
          <div className="w-full rounded-t-3xl px-6 pt-5" style={{ backgroundColor: '#1a1a26', paddingBottom: 'max(env(safe-area-inset-bottom), 28px)' }} onClick={(e) => e.stopPropagation()}>
            <div className="w-10 h-1 rounded-full mx-auto mb-5" style={{ backgroundColor: 'rgba(255,255,255,0.12)' }} />
            <p className="text-white text-lg font-semibold text-center mb-1">Quit workout?</p>
            <p className="text-white/35 text-sm text-center mb-6">Your progress will be lost.</p>
            <button onClick={handleQuit} className="w-full py-4 rounded-2xl font-semibold text-sm mb-3 transition-all active:scale-98" style={{ backgroundColor: 'rgba(239,68,68,0.18)', color: '#f87171' }}>Quit</button>
            <button onClick={() => setShowQuitConfirm(false)} className="w-full py-3 text-sm transition-colors" style={{ color: 'rgba(255,255,255,0.35)' }}>Continue workout</button>
          </div>
        </div>
      )}
    </div>
  )
}
