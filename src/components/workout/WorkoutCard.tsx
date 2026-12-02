'use client'

import { useState, useRef } from 'react'
import type { Workout } from '@/types/workout'
import { computeTotalTime, computeWarmupTime, formatDuration, formatWithWarmup, formatWarmup, WARMUP_COLOR } from '@/lib/workoutUtils'

const TYPE_COLOR: Record<string, string> = {
  hiit: '#f0407a',
  circuit: '#4e8fff',
  run: '#84cc16',
}

const DELETE_REVEAL = 72

interface Props {
  workout: Workout
  onSelect: (id: string) => void
  selected?: boolean
  onDelete?: () => void
  onDragHandlePointerDown?: (e: React.PointerEvent) => void
  days?: string[] // weekdays this workout is planned for ('mon', …)
}

export function WorkoutCard({ workout, onSelect, selected, onDelete, onDragHandlePointerDown, days = [] }: Props) {
  const accent = workout.accentColor ?? TYPE_COLOR[workout.type]
  const total = computeTotalTime(workout)
  const warmupTime = computeWarmupTime(workout)
  const exCount = workout.type === 'circuit'
    ? (workout.exerciseGroups ?? []).flatMap((g) => g.exercises ?? []).length
    : workout.type === 'run'
      ? (workout.exerciseGroups ?? []).length
      : null
  const countWord = workout.type === 'run' ? 'block' : 'exercise'

  const [offset, setOffset] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const swipe = useRef<{ startX: number; startY: number; locked: boolean; cancelled: boolean } | null>(null)
  const wasSwipeRef = useRef(false)

  const onCardPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse') return
    swipe.current = { startX: e.clientX, startY: e.clientY, locked: false, cancelled: false }
  }

  const onCardPointerMove = (e: React.PointerEvent) => {
    const s = swipe.current
    if (!s || s.cancelled) return
    const dx = e.clientX - s.startX
    const dy = Math.abs(e.clientY - s.startY)

    if (!s.locked) {
      if (dy > 8) { s.cancelled = true; return }
      if (Math.abs(dx) < 6) return
      if (dx > 0 && !revealed) { s.cancelled = true; return }
      s.locked = true
    }

    const base = revealed ? -DELETE_REVEAL : 0
    setOffset(Math.min(0, Math.max(base + dx, -DELETE_REVEAL)))
  }

  const onCardPointerUp = () => {
    const s = swipe.current
    swipe.current = null
    if (!s || s.cancelled) return
    wasSwipeRef.current = s.locked
    if (!s.locked) return
    if (offset < -(DELETE_REVEAL / 2)) {
      setRevealed(true)
      setOffset(-DELETE_REVEAL)
    } else {
      setRevealed(false)
      setOffset(0)
    }
  }

  const closeSwipe = () => { setRevealed(false); setOffset(0) }

  const handleSelect = () => {
    if (wasSwipeRef.current) { wasSwipeRef.current = false; return }
    if (revealed) { closeSwipe(); return }
    onSelect(workout.id)
  }

  const isAnimating = !swipe.current

  const typeLabel = workout.type === 'hiit' ? 'HIIT' : workout.type === 'run' ? 'Run' : 'Circuit'
  const dayChip = days.length ? days.map((d) => d.toUpperCase()).join(' · ') : 'ANY DAY'

  return (
    <div
      className="relative overflow-hidden rounded-xl"
      onPointerDown={onCardPointerDown}
      onPointerMove={onCardPointerMove}
      onPointerUp={onCardPointerUp}
      onPointerCancel={onCardPointerUp}
    >
      {/* Delete revealed area */}
      {onDelete && (
        <div
          className="absolute inset-y-0 right-0 flex items-center justify-center"
          style={{ width: DELETE_REVEAL, backgroundColor: 'rgba(239,68,68,0.12)' }}
        >
          <button
            onClick={() => { closeSwipe(); onDelete() }}
            className="w-full h-full flex flex-col items-center justify-center gap-1"
            aria-label={`Delete ${workout.name}`}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#f87171" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              <path d="M10 11v6M14 11v6" />
              <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
            </svg>
            <span className="text-xs font-medium" style={{ color: '#f87171' }}>Delete</span>
          </button>
        </div>
      )}

      {/* Sliding card content */}
      <div
        onClick={handleSelect}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && handleSelect()}
        aria-label={`Open ${workout.name}`}
        className="flex items-center gap-2 py-4 px-2 cursor-pointer"
        style={{
          transform: `translateX(${offset}px)`,
          transition: isAnimating ? 'transform 0.25s ease' : 'none',
          backgroundColor: selected ? '#262638' : '#1e1e2a',
        }}
      >
        {/* Accent stripe */}
        <div
          className="self-stretch w-[3px] rounded-full shrink-0"
          style={{ backgroundColor: accent + '80' }}
        />

        {onDragHandlePointerDown && (
          <div
            onPointerDown={(e) => { e.stopPropagation(); onDragHandlePointerDown(e) }}
            onClick={(e) => e.stopPropagation()}
            aria-label={`Reorder ${workout.name}`}
            style={{ cursor: 'grab', touchAction: 'none' }}
            className="shrink-0 flex flex-col gap-[3px] py-1"
          >
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex gap-[3px]">
                {[0, 1].map((j) => (
                  <div key={j} className="w-[3px] h-[3px] rounded-full" style={{ backgroundColor: 'rgba(255,255,255,0.18)' }} />
                ))}
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-1 items-center gap-3 min-w-0">
          <div className="flex-1 min-w-0">
            {/* Name row */}
            <div className="flex items-center gap-1.5 min-w-0">
              <p className="text-white font-medium text-base truncate leading-snug">{workout.name}</p>
              {workout.pinned && (
                <svg width="11" height="11" viewBox="0 0 24 24" fill="#fbbf24" stroke="none" className="shrink-0 mb-0.5">
                  <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                </svg>
              )}
            </div>

            {/* Detail row */}
            <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
              {/* Planned day(s) */}
              <span
                className="text-xs font-bold px-1.5 py-px rounded shrink-0 tracking-wide"
                style={days.length ? { backgroundColor: accent + '22', color: accent } : { backgroundColor: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.7)' }}
              >
                {dayChip}
              </span>

              {/* Desktop-only detail text */}
              {workout.type === 'hiit' && (
                <span className="hidden sm:inline text-white/60 text-xs truncate">
                  {workout.rounds} rounds · {workout.workTime}s / {workout.restTime}s
                </span>
              )}
              {workout.type !== 'hiit' && exCount !== null && exCount > 0 && (
                <span className="hidden sm:inline text-white/60 text-xs truncate">
                  {exCount} {countWord}{exCount !== 1 ? 's' : ''}
                </span>
              )}

              {/* Mobile-only: exercises · duration in one muted string */}
              <span className="sm:hidden text-white/60 text-xs truncate">
                {workout.type === 'hiit'
                  ? `${workout.rounds} rounds · ${workout.workTime}s / ${workout.restTime}s · ${formatDuration(total)}`
                  : exCount !== null && exCount > 0
                    ? `${exCount} ${countWord}${exCount !== 1 ? 's' : ''} · ${formatWithWarmup(total, warmupTime)}`
                    : formatWithWarmup(total, warmupTime)}
              </span>
            </div>
          </div>

          {/* Type badge: desktop only */}
          <span
            className="hidden sm:inline text-xs font-semibold px-2 py-0.5 rounded-md shrink-0"
            style={{ backgroundColor: accent + '18', color: accent }}
          >
            {typeLabel}
          </span>

          {/* Duration: desktop only */}
          <span className="hidden sm:inline text-white/60 text-sm tabular-nums shrink-0 min-w-[44px] text-right">
            {formatDuration(total)}
            {warmupTime > 0 && (
              <span className="block text-xs leading-tight whitespace-nowrap" style={{ color: WARMUP_COLOR + 'b0' }}>
                + {formatWarmup(warmupTime)}
              </span>
            )}
          </span>

          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
            <path d="M9 18l6-6-6-6" />
          </svg>
        </div>
      </div>
    </div>
  )
}
