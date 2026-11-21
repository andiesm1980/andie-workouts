'use client'

import { use, useEffect, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import { useWorkoutStore } from '@/store/workoutStore'
import { WorkoutDetail } from '@/components/workout/WorkoutDetail'

const subscribeHydration = (cb: () => void) => useWorkoutStore.persist.onFinishHydration(cb)

interface Props {
  params: Promise<{ id: string }>
}

export default function WorkoutPage({ params }: Props) {
  const { id } = use(params)
  const router = useRouter()
  const workout = useWorkoutStore((s) => s.workouts.find((w) => w.id === id))

  // Server snapshot is false so the first client render matches the server HTML
  const hydrated = useSyncExternalStore(subscribeHydration, () => useWorkoutStore.persist.hasHydrated(), () => false)

  useEffect(() => {
    if (hydrated && !workout) router.replace('/')
  }, [hydrated, workout, router])

  if (!hydrated || !workout) return null

  return <WorkoutDetail workout={workout} />
}
