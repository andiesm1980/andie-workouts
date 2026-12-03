import type { Workout, CompletedSession } from '@/types/workout'

export interface ImportedFile {
  workouts: Workout[]
  schedule?: Record<string, string> // weekly plan; absent in older exports
  sessions?: CompletedSession[]     // history incl. manual sessions; absent in older exports
}

export function exportWorkouts(workouts: Workout[], schedule?: Record<string, string>, sessions?: CompletedSession[]) {
  const json = JSON.stringify({ version: 1, workouts, ...(schedule ? { schedule } : {}), ...(sessions ? { sessions } : {}) }, null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `my-workouts-${new Date().toISOString().slice(0, 10)}.json`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export async function parseImportFile(file: File): Promise<ImportedFile> {
  const text = await file.text()
  const data = JSON.parse(text)
  if (data.version === 1 && Array.isArray(data.workouts)) {
    const schedule = data.schedule && typeof data.schedule === 'object' ? data.schedule as Record<string, string> : undefined
    const sessions = Array.isArray(data.sessions) ? data.sessions as CompletedSession[] : undefined
    return { workouts: data.workouts as Workout[], schedule, sessions }
  }
  throw new Error('Unrecognised file format')
}
