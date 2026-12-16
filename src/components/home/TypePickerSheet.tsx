'use client'

import type { WorkoutType } from '@/types/workout'
import { TYPE_LABEL, TYPE_ORDER } from '@/lib/workoutUtils'

interface Props {
  isOpen: boolean
  onClose: () => void
  onCreate: (type: WorkoutType) => void
}

const OPTIONS: Record<WorkoutType, { color: string; description: string; icon: React.ReactNode }> = {
  circuit: {
    color: '#4e8fff',
    description: 'Each exercise by reps or time, with weights, supersets and rounds.',
    icon: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 2v3M12 19v3M4.22 4.22l2.12 2.12M17.66 17.66l2.12 2.12M2 12h3M19 12h3M4.22 19.78l2.12-2.12M17.66 6.34l2.12-2.12" />
      </>
    ),
  },
  hiit: {
    color: '#f0407a',
    description: 'Work and rest blocks without exercises. For HIIT and Tabata.',
    icon: <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />,
  },
  run: {
    color: '#84cc16',
    description: 'Running and walking intervals, on the treadmill or outdoors.',
    icon: (
      <>
        <circle cx="14" cy="4" r="2" />
        <path d="M8 21l3-6 3 2v5M6 12l3-3 4 1 3 3 3 1M11 15l-1-5" />
      </>
    ),
  },
}

export function TypePickerSheet({ isOpen, onClose, onCreate }: Props) {
  if (!isOpen) return null
  return (
    <div
      className="fixed inset-0 z-50 flex items-end"
      style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
      onClick={onClose}
    >
      <div
        className="w-full rounded-t-3xl px-4 pt-4"
        style={{ backgroundColor: '#1a1a26', paddingBottom: 'max(env(safe-area-inset-bottom), 24px)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full mx-auto mb-5" style={{ backgroundColor: 'rgba(255,255,255,0.15)' }} />
        <div className="max-w-lg mx-auto">
          <p className="text-white/70 text-[13px] font-bold tracking-[0.1em] uppercase mb-3 px-2">Create workout</p>
          <div className="flex flex-col gap-2.5">
            {TYPE_ORDER.map((type) => {
              const o = OPTIONS[type]
              const primary = type === 'circuit'
              return (
                <button
                  key={type}
                  onClick={() => onCreate(type)}
                  className="flex items-center gap-4 px-4 py-3.5 text-left transition-all active:scale-[0.98]"
                  style={{ minHeight: 84, borderRadius: 18, backgroundColor: '#23232f', border: `1.5px solid ${primary ? o.color : 'transparent'}` }}
                >
                  <div className="w-12 h-12 rounded-full flex items-center justify-center shrink-0" style={{ backgroundColor: `${o.color}26` }}>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={o.color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      {o.icon}
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <p className="text-white font-bold text-[17px] leading-snug">{TYPE_LABEL[type]}</p>
                    <p className="text-[14px] leading-snug mt-0.5" style={{ color: '#c4c4cf' }}>{o.description}</p>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
