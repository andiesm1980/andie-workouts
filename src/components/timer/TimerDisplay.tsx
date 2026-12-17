'use client'

import { useState, useEffect, useRef, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import { useTimer } from '@/hooks/useTimer'
import { useWakeLock } from '@/hooks/useWakeLock'
import { initAudio, setSoundEnabled, setVoiceEnabled as setAudioVoiceEnabled, setTimingDebug, subscribeTimingLog, getTimingLog } from '@/lib/audio'
import { usesGroups } from '@/lib/workoutUtils'
import { haptic } from '@/lib/haptics'
import { useWorkoutStore } from '@/store/workoutStore'
import type { Workout } from '@/types/workout'
import { goHome, goBackTo } from '@/lib/nav'
import { roundValues } from '@/lib/exerciseModel'
import { buildPlayerModel, describeExercise, fmtClock, phaseColor, phaseLabel, segExercise, workColor, PHASE_COLOR, type PlayerSegment } from '@/lib/playerModel'
import { CompletionScreen } from './CompletionScreen'
import { CloseIcon, SoundIcon, PrevIcon, NextIcon, PlayIcon, PauseIcon, CheckIcon, FullscreenIcon, StopwatchIcon } from './icons'

function TimingDebugPanel() {
  const lines = useSyncExternalStore(subscribeTimingLog, getTimingLog, getTimingLog)
  return (
    <div className="absolute left-2 right-2 bottom-2 z-40 rounded-xl px-3 py-2 pointer-events-none font-mono text-xs leading-relaxed"
      style={{ backgroundColor: 'rgba(0,0,0,0.75)', color: 'rgba(255,255,255,0.75)' }}>
      <p className="text-white/60">Timing diagnostics · gaps should be 1000 ms</p>
      {lines.length === 0 ? <p className="text-white/60">Waiting for a countdown…</p> : lines.map((l, i) => <p key={i}>{l}</p>)}
    </div>
  )
}

// Dark background tinted with the phase colour, and a stronger tint for the progress fill
const tint = (color: string, pct: number) => `color-mix(in srgb, ${color} ${pct}%, #12121a)`
// Big numbers: near-white with a hint of the phase colour
const glow = (color: string) => `color-mix(in srgb, ${color} 14%, #ffffff)`

// Shrink big text so long values still fit the phone width
function bigFont(text: string, base: number, vwCap: number): string {
  const n = text.replace(/\s/g, '').length
  const scale = n <= 3 ? 1 : n === 4 ? 0.88 : n === 5 ? 0.74 : 0.62
  return `min(${Math.round(base * scale)}px, ${Math.round(vwCap * scale)}vw)`
}

function titleSize(text: string, base: number): number {
  return text.length <= 18 ? base : text.length <= 30 ? Math.round(base * 0.82) : Math.round(base * 0.68)
}

interface Props {
  workout: Workout
}

export function TimerDisplay({ workout }: Props) {
  const router = useRouter()
  const timer = useTimer(workout)
  useWakeLock(timer.isRunning)
  const [showQuitConfirm, setShowQuitConfirm] = useState(false)
  const [warmupSkipped, setWarmupSkipped] = useState(false)
  const { soundEnabled, setSoundEnabled: storeSoundEnabled, voiceEnabled, recordSession, timingDebug } = useWorkoutStore()
  const sessionIdRef = useRef<string | null>(null)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const autoStartFired = useRef(false)
  const [isFullscreen, setIsFullscreen] = useState(false)

  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    else document.documentElement.requestFullscreen?.().catch(() => {})
  }

  const isRun = workout.type === 'run'
  const hasGroups = usesGroups(workout)
  const segs = timer.segments as PlayerSegment[]
  const idx = timer.segmentIndex
  const seg = segs[idx]

  useEffect(() => { setSoundEnabled(soundEnabled) }, [soundEnabled])
  useEffect(() => { setAudioVoiceEnabled(voiceEnabled) }, [voiceEnabled])
  useEffect(() => { setTimingDebug(timingDebug) }, [timingDebug])

  useEffect(() => {
    if (workout.autoStart && !autoStartFired.current) {
      autoStartFired.current = true
      initAudio()
      timer.start()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Session totals: the warm-up is reported on top of the workout time, unless skipped
  const warmupDur = warmupSkipped ? 0 : segs.reduce((s, x) => s + (x.warmup ? x.duration : 0), 0)
  const mainDur = segs.reduce((s, x) => s + (x.warmup ? 0 : x.duration), 0)
  // With rep-based exercises the plan has no fixed length: use the time actually spent
  const sessionSeconds = timer.hasOpen ? timer.activeSeconds : mainDur + warmupDur

  useEffect(() => {
    if (timer.isComplete && !sessionIdRef.current) {
      const id = crypto.randomUUID()
      sessionIdRef.current = id
      setSessionId(id)
      recordSession({ id, workoutId: workout.id, workoutName: workout.name, date: Date.now(), durationSeconds: sessionSeconds, rounds: workout.rounds })
    }
  }, [timer.isComplete]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleToggle = () => { initAudio(); haptic('tap'); timer.toggle() }
  const toggleSound = () => storeSoundEnabled(!soundEnabled)
  const handleNext = () => { haptic('tap'); timer.skipToNext() }
  // Wide action buttons move on and keep (or get) the timer going
  const handleAdvance = () => { initAudio(); haptic('tap'); timer.skipToNext(true) }
  const handlePrev = () => { haptic('tap'); timer.skipToPrev() }
  const handleSkipBlock = () => { haptic('tap'); timer.skipToNextBreak() }
  const handleSkipWarmup = () => { haptic('tap'); setWarmupSkipped(true); timer.skipWarmup() }
  const handleAddTime = () => { haptic('tap'); timer.addTime(15) }
  const handleRestart = () => { setWarmupSkipped(false); sessionIdRef.current = null; setSessionId(null); timer.reset() }
  // Quit goes back to this workout's editor, not all the way home
  const handleQuit = () => { timer.reset(); goBackTo(router, `/workout/${workout.id}`) }

  // Keyboard (tablets and desktops): Space play/pause, arrows prev/next, F full screen
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (showQuitConfirm || timer.isComplete) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return
      if (e.code === 'Space') {
        e.preventDefault()
        // A focused button would also "click" on Space and toggle twice
        if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
        if (!e.repeat) handleToggle()
      } else if (e.key === 'ArrowRight') {
        e.preventDefault(); handleNext()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault(); handlePrev()
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault(); toggleFullscreen()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (timer.isComplete) {
    const exercises = workout.type === 'circuit'
      ? (workout.exerciseGroups ?? []).reduce((n, g) => n + (g.exercises?.length ?? 0), 0)
      : isRun ? (workout.exerciseGroups ?? []).length
      : segs.filter((s) => s.phase === 'work').length
    return sessionId ? (
      <CompletionScreen
        workout={workout}
        sessionId={sessionId}
        totalSeconds={sessionSeconds}
        exercises={exercises}
        exercisesLabel={isRun ? 'blocks' : workout.type === 'hiit' ? 'intervals' : 'exercises'}
        rounds={workout.rounds}
        onRestart={handleRestart}
        onDone={() => goHome(router)}
      />
    ) : <div className="h-[100dvh]" style={{ backgroundColor: '#12121a' }} />
  }

  // ── What's on screen ────────────────────────────────────────────────────
  const color = phaseColor(workout, seg)
  const label = phaseLabel(workout, seg)
  // Rep-based exercises have no end: no fill (timeRemaining holds the elapsed time there)
  const progress = timer.isOpen ? 0 : timer.totalTime > 0 ? 1 - timer.timeRemaining / timer.totalTime : 0
  const left = timer.timeRemaining + segs.slice(idx + 1).reduce((s, x) => s + x.duration, 0)
  const roundsOf = (s: PlayerSegment) => s.warmup ? (workout.warmupBlock?.rounds ?? 1)
    : workout.type === 'hiit' ? workout.rounds
    : (workout.exerciseGroups?.[s.groupIndex]?.rounds ?? workout.rounds)
  const model = buildPlayerModel(workout, segs, idx, progress, roundsOf)
  const focus = segs[model.focusIdx]
  const focusEx = segExercise(workout, focus)
  const text = focus ? describeExercise(focus.label, focusEx, isRun) : { title: label }
  const isInterlude = seg?.phase === 'rest' || seg?.phase === 'warmup' || seg?.phase === 'break'
  const layout: 'interlude' | 'reps' | 'time' = isInterlude ? 'interlude' : seg?.phase === 'work' && text.reps ? 'reps' : 'time'
  // HIIT intervals have no exercise names: "Work" with the interval as the detail
  const title = seg?.phase === 'cooldown' ? 'Cool down' : workout.type === 'hiit' ? 'Work' : text.title
  // One detail line under the name: reps ("8–10 reps", "15 per side"), "Left leg", a pace, or the HIIT interval
  // Workout Builder: what this round asks for (reps or time, weight)
  const builderValues = (s: PlayerSegment | undefined) => {
    if (workout.type !== 'circuit' || !s || s.phase !== 'work' || s.warmup) return undefined
    const ex = segExercise(workout, s)
    return ex ? roundValues(ex, s.round, workout.workTime) : undefined
  }
  const kg = (w: number | undefined) => (w === undefined ? undefined : `${w} kg`)
  // "10 reps · 15 kg" for a rep-based exercise; just the time otherwise
  const amount = (s: PlayerSegment) => {
    const v = builderValues(s)
    return v?.mode === 'reps' ? `${v.reps} reps` : fmtClock(s.duration)
  }
  const cur = builderValues(seg)
  const detail = workout.type === 'hiit' && model.blockSize > 0 ? `Interval ${model.position} of ${model.blockSize}`
    : cur?.mode === 'reps' ? [`${cur.reps} reps`, kg(cur.weight)].filter(Boolean).join(' · ')
    : [text.reps ? `${text.reps.count} ${text.reps.unit}` : text.detail, kg(cur?.weight)].filter(Boolean).join(' · ') || undefined
  const next = segs[idx + 1]
  const nextText = next ? (next.phase === 'work' ? describeExercise(next.label, segExercise(workout, next), isRun).title : phaseLabel(workout, next)) : 'Finish'
  const counter = model.blockSize > 0 ? `${model.position} of ${model.blockSize}${model.rounds > 1 ? ` · Round ${model.round}/${model.rounds}` : ''}` : ''
  const upNextColor = workColor(workout, focus)
  const focusVals = builderValues(focus)
  const upNextDetail = focus ? (focusVals?.mode === 'reps'
    ? [`${focusVals.reps} reps`, kg(focusVals.weight)]
    : [text.reps ? `${text.reps.count} ${text.reps.unit}` : text.detail, kg(focusVals?.weight), fmtClock(focus.duration)]
  ).filter(Boolean).join(' · ') : ''
  // Header: time left, or time spent when rep-based exercises make the end open
  const timeStatus = timer.hasOpen ? `${fmtClock(timer.activeSeconds)} elapsed` : `${fmtClock(left)} left`
  const blockWord = isRun ? 'block' : 'superset'
  const canSkipBlock = hasGroups && !timer.isWarmup && (seg?.phase === 'work' || seg?.phase === 'rest')
  const playIcon = timer.isRunning ? <PauseIcon size={30} color="#0a0a14" /> : <PlayIcon size={30} color="#0a0a14" />

  const roundBtn = (size: number, onClick: () => void, aria: string, icon: React.ReactNode, filled = false) => (
    <button onClick={(e) => { e.stopPropagation(); onClick() }} aria-label={aria}
      className="rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95"
      style={{ width: size, height: size, backgroundColor: filled ? color : 'rgba(255,255,255,0.12)', color: filled ? '#0a0a14' : '#fff', boxShadow: filled ? `0 0 36px ${color}55` : undefined }}>
      {icon}
    </button>
  )

  const nextCard = (
    <div className="flex items-center gap-3 rounded-2xl px-5" style={{ minHeight: 60, backgroundColor: 'rgba(0,0,0,0.28)' }}>
      <span className="text-white/70 text-[13px] font-bold tracking-widest uppercase">Next</span>
      <span className="flex-1 min-w-0 truncate text-white font-bold" style={{ fontSize: 19 }}>{nextText}</span>
      {next && <span className="text-white/80 font-semibold tabular-nums" style={{ fontSize: 19 }}>{amount(next)}</span>}
    </div>
  )

  const secondaryLinks = (timer.isWarmup || canSkipBlock) && (
    <div className="flex justify-center">
      <button onClick={(e) => { e.stopPropagation(); if (timer.isWarmup) { handleSkipWarmup() } else { handleSkipBlock() } }}
        className="px-5 rounded-full font-semibold text-[15px] text-white/90 transition-transform active:scale-95"
        style={{ minHeight: 44, backgroundColor: 'rgba(255,255,255,0.08)' }}>
        {timer.isWarmup ? 'Skip warm-up →' : `Skip ${blockWord} →`}
      </button>
    </div>
  )

  // ── Mobile player ───────────────────────────────────────────────────────
  const header = (
    <div className="shrink-0 px-5" style={{ paddingTop: 'max(env(safe-area-inset-top), 16px)' }}>
      <div className="flex items-center justify-between gap-3">
        {roundBtn(48, () => setShowQuitConfirm(true), 'Close workout', <CloseIcon size={20} />)}
        <div className="flex-1 min-w-0 text-center">
          <p className="text-white/70 text-[13px] font-semibold truncate">{workout.name}</p>
          <p className="text-white font-bold text-[15px] tabular-nums">{timeStatus}</p>
        </div>
        {roundBtn(48, toggleSound, soundEnabled ? 'Mute sounds' : 'Unmute sounds', <SoundIcon on={soundEnabled} />)}
      </div>
      <div className="flex gap-1.5 mt-4" role="progressbar" aria-label="Exercises in this block" aria-valuemin={0} aria-valuemax={model.blockSize} aria-valuenow={model.position}>
        {model.bar.map((b, i) => (
          <div key={i} className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: i === model.position - 1 ? `${color}55` : 'rgba(255,255,255,0.16)' }}>
            <div className="h-full rounded-full" style={{ width: `${b.fill * 100}%`, backgroundColor: color, transition: 'width 1s linear' }} />
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between mt-2.5 text-[15px] font-bold">
        <span className="uppercase tracking-wide" style={{ color }}>{label}</span>
        <span className="text-white/75 tabular-nums">{counter}</span>
      </div>
    </div>
  )

  // Same layout for timed and rep-based exercises: name, one detail line, big timer
  const exerciseView = (
    <div className="flex-1 min-h-0 flex flex-col cursor-pointer" onClick={handleToggle}>
      <div className="flex-1 flex flex-col items-center justify-center text-center px-5">
        <p className="text-white font-bold leading-[1.08] tracking-tight line-clamp-3" style={{ fontSize: titleSize(title, 38) }}>{title}</p>
        {detail && <p className="font-bold mt-1.5" style={{ fontSize: 22, color }}>{detail}</p>}
        <p className="font-black tabular-nums leading-none mt-4"
          style={{ fontSize: bigFont(fmtClock(timer.timeRemaining), 168, 44), color: glow(color), letterSpacing: '-0.04em' }}>
          {fmtClock(timer.timeRemaining)}
        </p>
        <p className="text-white/75 font-semibold mt-3" style={{ fontSize: 17 }}>
          {timer.isRunning ? 'Tap anywhere to pause' : 'Paused · tap anywhere to resume'}
        </p>
      </div>
    </div>
  )

  // Reps mode: the reps are the big number, the elapsed time a small pill
  const repsView = (
    <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center px-5">
      <p className="text-white font-bold leading-[1.08] tracking-tight line-clamp-2" style={{ fontSize: titleSize(title, 40) }}>{title}</p>
      <p className="tabular-nums leading-none mt-2" style={{ fontSize: bigFont(String(cur?.reps ?? ''), 168, 46), fontWeight: 900, color, letterSpacing: '-0.04em' }}>
        {cur?.reps}
      </p>
      <p className="font-bold" style={{ fontSize: 32, color }}>{['reps', kg(cur?.weight)].filter(Boolean).join(' · ')}</p>
      <div className="flex items-center gap-2 rounded-full px-4 mt-4" style={{ height: 40, backgroundColor: 'rgba(255,255,255,0.08)' }}
        aria-label={`${fmtClock(timer.timeRemaining)} on this exercise`}>
        <StopwatchIcon size={18} />
        <span className="text-white font-bold tabular-nums" style={{ fontSize: 18 }}>{fmtClock(timer.timeRemaining)}</span>
      </div>
      {secondaryLinks && <div className="mt-3">{secondaryLinks}</div>}
    </div>
  )

  const interludeView = (
    <div className="flex-1 min-h-0 flex flex-col px-5">
      <div className="flex-1 flex flex-col items-center justify-center text-center">
        <p className="font-black tracking-[0.12em] uppercase" style={{ fontSize: 26, color }}>{label}</p>
        <p className="font-black tabular-nums leading-none mt-1"
          style={{ fontSize: bigFont(fmtClock(timer.timeRemaining), 140, 38), color: glow(color), letterSpacing: '-0.04em' }}>
          {fmtClock(timer.timeRemaining)}
        </p>
        <button onClick={handleAddTime} className="mt-5 px-6 rounded-full text-white font-bold text-[17px] transition-transform active:scale-95"
          style={{ minHeight: 48, backgroundColor: 'rgba(255,255,255,0.12)' }} aria-label="Add 15 seconds">
          +15 s
        </button>
      </div>
      {focus && (
        <div className="rounded-3xl px-5 py-4 mb-3" style={{ backgroundColor: `${upNextColor}1f`, border: `1.5px solid ${upNextColor}66` }}>
          <p className="font-bold text-[15px] tracking-widest uppercase" style={{ color: upNextColor }}>
            Up next{model.blockSize > 0 ? ` · ${model.position} of ${model.blockSize}` : ''}
          </p>
          <p className="text-white font-bold leading-tight mt-1 line-clamp-2" style={{ fontSize: 32 }}>{text.title}</p>
          <p className="font-bold mt-1" style={{ fontSize: 22, color: upNextColor }}>
            {upNextDetail}
          </p>
        </div>
      )}
    </div>
  )

  // Same controls everywhere. During a rest/get ready, "next" also starts a paused timer
  const onNext = layout === 'interlude' ? handleAdvance : handleNext
  const controls = (
    <div className="flex items-center justify-between">
      {roundBtn(72, handlePrev, 'Previous', <PrevIcon />)}
      {roundBtn(96, handleToggle, timer.isRunning ? 'Pause' : 'Play', playIcon, true)}
      {roundBtn(72, onNext, 'Next', <NextIcon />)}
    </div>
  )

  const doneButton = timer.isOpen && (
    <button onClick={handleAdvance} className="w-full rounded-full flex items-center justify-center gap-2.5 font-bold transition-transform active:scale-[0.98]"
      style={{ height: 80, fontSize: 24, backgroundColor: color, color: '#0a0a14' }}>
      Done <CheckIcon size={26} />
    </button>
  )

  const fillPct = layout === 'interlude' ? 18 : 24

  const mobile = (
    <div className="relative flex flex-col h-full">
      {/* Progress fill rises from the bottom with the current phase */}
      <div className="absolute inset-x-0 bottom-0 pointer-events-none" style={{ height: `${progress * 100}%`, backgroundColor: tint(color, fillPct), transition: 'height 1s linear' }} />
      <div className="relative z-10 flex flex-col h-full">
        {header}
        {timer.isOpen ? repsView : layout === 'interlude' ? interludeView : exerciseView}
        {timer.isOpen ? (
          // NEXT · 16px · Done (the only filled button) · 28px · prev / outlined pause / next
          <div className="shrink-0 px-5 flex flex-col" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 20px)' }}>
            {nextCard}
            <div style={{ marginTop: 16 }}>{doneButton}</div>
            <div className="flex items-center justify-between" style={{ marginTop: 28 }}>
              {roundBtn(80, handlePrev, 'Previous', <PrevIcon size={28} />)}
              <button onClick={handleToggle} aria-label={timer.isRunning ? 'Pause' : 'Play'}
                className="rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95"
                style={{ width: 88, height: 88, border: `2px solid ${color}`, backgroundColor: `${color}38`, color: '#fff' }}>
                {timer.isRunning ? <PauseIcon size={30} /> : <PlayIcon size={30} />}
              </button>
              {roundBtn(80, handleNext, 'Next', <NextIcon size={28} />)}
            </div>
          </div>
        ) : (
          <div className="shrink-0 px-5 flex flex-col gap-3" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 20px)' }}>
            {(layout !== 'interlude' || timer.isWarmup) && secondaryLinks}
            {layout !== 'interlude' && nextCard}
            {controls}
          </div>
        )}
      </div>
    </div>
  )

  // ── Desktop player (≥768px) ─────────────────────────────────────────────
  const stepTitle = (i: number) => {
    const s = segs[i]
    if (s.phase === 'rest') return 'Rest'
    if (workout.type === 'hiit') return `Work · interval ${segs.filter((x, j) => j <= i && x.phase === 'work').length}`
    const t = describeExercise(s.label, segExercise(workout, s), isRun)
    return t.detail ? `${t.title} — ${t.detail}` : t.title
  }

  const roundPanel = model.roundSteps.length > 0 && (
    <div className="w-[min(380px,34vw)] shrink-0 self-center max-h-full overflow-y-auto rounded-3xl p-6" style={{ backgroundColor: 'rgba(0,0,0,0.32)' }}>
      <p className="text-white/75 text-[13px] font-bold tracking-[0.14em] uppercase mb-3">
        {timer.isWarmup || focus?.warmup ? 'Warm-up round' : 'This round'}{model.rounds > 1 ? ` · ${model.round}/${model.rounds}` : ''}
      </p>
      <ol className="flex flex-col gap-1">
        {model.roundSteps.map((st) => {
          const done = st.idx < idx
          const current = st.idx === idx
          const isRest = st.phase === 'rest'
          return (
            <li key={st.idx} className="flex items-center gap-3 rounded-xl px-3"
              style={{ minHeight: 44, backgroundColor: current ? color : 'transparent', color: current ? '#0a0a14' : isRest ? PHASE_COLOR.rest : done ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.92)' }}>
              <span className="w-4 shrink-0 flex justify-center">
                {done ? <CheckIcon size={15} color={workColor(workout, segs[st.idx])} /> : current ? <PlayIcon size={13} /> : null}
              </span>
              <span className={`flex-1 min-w-0 truncate text-[17px] ${current ? 'font-bold' : 'font-medium'} ${done ? 'line-through' : ''}`}>{stepTitle(st.idx)}</span>
              <span className={`tabular-nums text-[17px] ${current ? 'font-bold' : ''}`}>{current ? fmtClock(timer.timeRemaining) : amount(segs[st.idx])}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )

  const deskBig = 'clamp(160px, 19vw, 300px)'
  const deskLeft = layout === 'interlude' ? (
    <div className="flex flex-col items-center text-center w-full max-w-2xl">
      <p className="font-black tracking-[0.14em] uppercase" style={{ fontSize: 'clamp(28px, 2.6vw, 40px)', color }}>{label}</p>
      <p className="font-black tabular-nums leading-none" style={{ fontSize: deskBig, color: glow(color), letterSpacing: '-0.04em' }}>{fmtClock(timer.timeRemaining)}</p>
      <button onClick={handleAddTime} className="mt-2 px-7 rounded-full text-white font-bold text-lg transition-transform active:scale-95"
        style={{ minHeight: 52, backgroundColor: 'rgba(255,255,255,0.12)' }} aria-label="Add 15 seconds">+15 s</button>
      {focus && (
        <div className="w-full text-left rounded-3xl px-7 py-5 mt-8" style={{ backgroundColor: `${upNextColor}1f`, border: `1.5px solid ${upNextColor}66` }}>
          <p className="font-bold text-base tracking-widest uppercase" style={{ color: upNextColor }}>
            Up next{model.blockSize > 0 ? ` · ${model.position} of ${model.blockSize}` : ''}
          </p>
          <p className="text-white font-bold leading-tight mt-1" style={{ fontSize: 'clamp(30px, 3vw, 44px)' }}>{text.title}</p>
          <p className="font-bold mt-1" style={{ fontSize: 'clamp(20px, 1.8vw, 28px)', color: upNextColor }}>
            {upNextDetail}
          </p>
        </div>
      )}
    </div>
  ) : (
    <div className="flex flex-col items-center text-center w-full">
      <p className="font-black tracking-[0.14em] uppercase" style={{ fontSize: 'clamp(18px, 1.6vw, 24px)', color }}>
        {label}{model.rounds > 1 ? ` · Round ${model.round}/${model.rounds}` : ''}
      </p>
      <p className="text-white font-black leading-[1.05] tracking-tight mt-2 line-clamp-2" style={{ fontSize: 'clamp(44px, 5vw, 76px)' }}>{title}</p>
      {timer.isOpen ? (
        <>
          <p className="tabular-nums leading-none mt-4" style={{ fontSize: deskBig, fontWeight: 900, color, letterSpacing: '-0.04em' }}>{cur?.reps}</p>
          <p className="font-bold" style={{ fontSize: 'clamp(32px, 3vw, 44px)', color }}>{['reps', kg(cur?.weight)].filter(Boolean).join(' · ')}</p>
          <div className="flex items-center gap-2 rounded-full px-5 mt-4" style={{ height: 44, backgroundColor: 'rgba(255,255,255,0.08)' }}>
            <StopwatchIcon size={20} />
            <span className="text-white font-bold tabular-nums text-xl">{fmtClock(timer.timeRemaining)}</span>
          </div>
        </>
      ) : (
        <>
          {detail && <p className="font-bold mt-1" style={{ fontSize: 'clamp(24px, 2.4vw, 36px)', color }}>{detail}</p>}
          <p className="font-black tabular-nums leading-none mt-4" style={{ fontSize: deskBig, color: glow(color), letterSpacing: '-0.04em' }}>{fmtClock(timer.timeRemaining)}</p>
        </>
      )}
    </div>
  )

  const kbd = (k: React.ReactNode) => (
    <kbd className="inline-flex items-center justify-center min-w-7 h-7 px-2 rounded-md font-sans font-bold text-[13px]" style={{ backgroundColor: 'rgba(255,255,255,0.14)', color: '#fff' }}>{k}</kbd>
  )

  const deskControls = (
    <div className="flex items-center gap-4">
      {timer.isOpen && <div className="w-56">{doneButton}</div>}
      {roundBtn(72, handlePrev, 'Previous', <PrevIcon />)}
      {roundBtn(96, handleToggle, timer.isRunning ? 'Pause' : 'Play', playIcon, true)}
      {roundBtn(72, onNext, 'Next', <NextIcon />)}
    </div>
  )

  const desktop = (
    <div className="relative flex flex-col h-full">
      {/* Progress fill sweeps left to right with the current phase */}
      <div className="absolute inset-y-0 left-0 pointer-events-none" style={{ width: `${progress * 100}%`, backgroundColor: tint(color, fillPct), transition: 'width 1s linear' }} />
      <div className="relative z-10 flex flex-col h-full px-8 pt-6 pb-7">
        <div className="flex items-center gap-4">
          {roundBtn(48, () => setShowQuitConfirm(true), 'Close workout', <CloseIcon size={20} />)}
          <p className="flex-1 min-w-0 truncate text-white font-bold text-lg">{workout.name}</p>
          <p className="text-white font-bold text-lg tabular-nums">{timeStatus}</p>
          {roundBtn(48, toggleSound, soundEnabled ? 'Mute sounds' : 'Unmute sounds', <SoundIcon on={soundEnabled} />)}
          {roundBtn(48, toggleFullscreen, isFullscreen ? 'Exit full screen' : 'Full screen', <FullscreenIcon exit={isFullscreen} />)}
        </div>
        <div className="flex gap-1.5 mt-5" role="progressbar" aria-label="Exercises in this block" aria-valuemin={0} aria-valuemax={model.blockSize} aria-valuenow={model.position}>
          {model.bar.map((b, i) => (
            <div key={i} className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: i === model.position - 1 ? `${color}55` : 'rgba(255,255,255,0.16)' }}>
              <div className="h-full rounded-full" style={{ width: `${b.fill * 100}%`, backgroundColor: color, transition: 'width 1s linear' }} />
            </div>
          ))}
        </div>

        <div className="flex-1 min-h-0 flex gap-10 mt-6">
          <div className="flex-1 min-w-0 flex flex-col items-center justify-center">{deskLeft}</div>
          {roundPanel}
        </div>

        <div className="flex items-center gap-8 mt-6">
          <div className="flex-1 flex items-center justify-center gap-8 flex-wrap">
            {deskControls}
            <div className="flex items-center gap-2 text-white/75 text-sm font-medium" aria-hidden="true">
              {kbd('Space')} <span className="mr-2">{timer.isRunning ? 'pause' : 'play'}</span>
              {kbd('←')}{kbd('→')} <span className="mr-2">prev / next</span>
              {kbd('F')} <span>full screen</span>
            </div>
          </div>
          {(timer.isWarmup || canSkipBlock) && <div className="shrink-0">{secondaryLinks}</div>}
        </div>
      </div>
    </div>
  )

  return (
    <div className="h-[100dvh] select-none relative overflow-hidden" style={{ backgroundColor: tint(color, 14), transition: 'background-color 0.5s ease' }}>
      <div className="h-full md:hidden">{mobile}</div>
      <div className="h-full hidden md:block">{desktop}</div>

      {timingDebug && <TimingDebugPanel />}

      {/* Quit confirm sheet */}
      {showQuitConfirm && (
        <div className="fixed inset-0 z-50 flex items-end md:items-center md:justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.6)' }} onClick={() => setShowQuitConfirm(false)}>
          <div className="w-full md:max-w-sm rounded-t-3xl md:rounded-3xl px-6 pt-5" style={{ backgroundColor: '#1b1b25', paddingBottom: 'max(env(safe-area-inset-bottom), 28px)' }} onClick={(e) => e.stopPropagation()}>
            <div className="w-10 h-1 rounded-full mx-auto mb-5 md:hidden" style={{ backgroundColor: 'rgba(255,255,255,0.12)' }} />
            <p className="text-white text-lg font-semibold text-center mb-1">Quit workout?</p>
            <p className="text-white/70 text-sm text-center mb-6">Your progress will be lost.</p>
            <button onClick={handleQuit} className="w-full rounded-2xl font-semibold text-base mb-3 transition-all active:scale-98" style={{ minHeight: 56, backgroundColor: 'rgba(239,68,68,0.18)', color: '#f87171' }}>Quit</button>
            <button onClick={() => setShowQuitConfirm(false)} className="w-full text-base transition-colors text-white/75" style={{ minHeight: 48 }}>Continue workout</button>
          </div>
        </div>
      )}
    </div>
  )
}
