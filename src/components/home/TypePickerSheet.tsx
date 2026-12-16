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
        <rect x="3" y="8" width="3.5" height="8" rx="1.2" />
        <rect x="17.5" y="8" width="3.5" height="8" rx="1.2" />
        <line x1="6.5" y1="12" x2="17.5" y2="12" />
      </>
    ),
  },
  hiit: {
    color: '#f0407a',
    description: 'Work and rest blocks without exercises. For HIIT and Tabata.',
    icon: <polyline points="3 12 7 12 9.5 7 13 17 15.5 12 21 12" />,
  },
  run: {
    color: '#84cc16',
    description: 'Running and walking intervals, on the treadmill or outdoors.',
    icon: (
      <>
        <circle cx="12.5" cy="4" r="1.8" />
        <path d="M12 7.5l-1 6 3 3 1 4.5M11 13.5l-2.5 7M11.8 8.5L8.5 11l-1 3M12.2 8.8l2.3 2.7 2.5 1" />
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
