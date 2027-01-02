// The import runs outside React so it keeps going while dialogs open and close.
// Rows go to the API in small batches, two at a time; every added book is put
// straight into the library cache so the shelves fill up as you watch. What's
// left is saved after each batch, so a closed tab can pick up where it stopped.
import type { QueryClient } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { IMPORT_BATCH_SIZE } from '../../shared/schemas'
import { localToday } from '../../shared/shelf-rules'
import type { ImportRow } from '../../shared/types'
import { ApiError, api, type LibraryResponse } from './api'

interface ImportState {
  status: 'idle' | 'running' | 'paused' | 'done' | 'error'
  total: number
  added: number
  existing: number
  unmatched: { title: string; author: string | null }[]
  latest: string | null
  error: string | null
}

const IDLE: ImportState = {
  status: 'idle',
  total: 0,
  added: 0,
  existing: 0,
  unmatched: [],
  latest: null,
  error: null,
}
const CONCURRENCY = 2
/** How often a row may find the catalogue busy before it counts as not found. */
const ROW_TRIES = 4
/** How many rounds in a row may achieve nothing before the import stops to be resumed by hand. */
const MAX_STALLS = 4
const storageKey = (userId: string) => `la-import:${userId}`

let state: ImportState = IDLE
let queue: ImportRow[] = []
let owner: string | null = null
let runId = 0
const listeners = new Set<() => void>()

function set(next: Partial<ImportState>) {
  state = { ...state, ...next }
  listeners.forEach((listener) => listener())
}

function persist() {
  if (!owner) return
  try {
    if (queue.length === 0) localStorage.removeItem(storageKey(owner))
    else localStorage.setItem(storageKey(owner), JSON.stringify({ queue, state }))
  } catch {
    // Storage full or private mode: the import still runs, it just can't resume.
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function run(client: QueryClient, id: number) {
  const tries = new Map<ImportRow, number>()
  const worker = async () => {
    let stalls = 0
    // After a batch is refused, its rows go one at a time to find the bad one.
    let singles = 0
    /** Wait, longer each time; false once it has been for nothing too often. */
    const backOff = async (message: string) => {
      if (++stalls >= MAX_STALLS) {
        set({ status: 'error', error: message })
        return false
      }
      await sleep(2_000 * 2 ** stalls)
      return true
    }
    while (id === runId && state.status === 'running' && queue.length > 0) {
      const batch = queue.splice(0, singles > 0 ? 1 : IMPORT_BATCH_SIZE)
      if (singles > 0) singles--
      let waited = true
      try {
        const { outcomes } = await api.importBatch(batch, localToday())
        if (id !== runId) return
        const retry: ImportRow[] = []
        let added = 0
        let existing = 0
        const unmatched: ImportState['unmatched'] = []
        for (const [i, outcome] of outcomes.entries()) {
          if (outcome.status === 'added') {
            added++
            client.setQueryData<LibraryResponse>(['library'], (data) =>
              data
                ? {
                    ...data,
                    // A refetch while the batch was on its way may have brought the book already.
                    entries: [
                      ...data.entries.filter((entry) => entry.id !== outcome.entry.id),
                      outcome.entry,
                    ],
                  }
                : data,
            )
          } else if (outcome.status === 'exists') existing++
          else if (outcome.status === 'unmatched')
            unmatched.push({ title: outcome.title, author: outcome.author })
          else retry.push(batch[i]!)
        }
        // Only the first of these was looked up; the rest were handed back untried.
        const busy = retry.shift()
        const tried = busy ? (tries.get(busy) ?? 0) + 1 : 0
        if (busy && tried >= ROW_TRIES) unmatched.push({ title: busy.title, author: busy.author })
        const lastAdded = outcomes.findLast((outcome) => outcome.status === 'added')
        set({
          added: state.added + added,
          existing: state.existing + existing,
          unmatched: [...state.unmatched, ...unmatched],
          latest: lastAdded?.title ?? state.latest,
        })
        if (added + existing + unmatched.length > 0) stalls = 0
        queue.unshift(...retry)
        if (busy) {
          // The catalogue asked us to slow down. That row goes last, in case it is the trouble.
          if (tried < ROW_TRIES) {
            tries.set(busy, tried)
            queue.push(busy)
          }
          waited = await backOff('The book catalogue isn’t answering. Your place is saved.')
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 400) {
          // Sending a refused row again won't help, and it mustn't hold up its neighbours.
          if (batch.length > 1) {
            queue.unshift(...batch)
            singles = batch.length
          } else {
            const { title, author } = batch[0]!
            set({ unmatched: [...state.unmatched, { title, author }] })
          }
        } else {
          queue.unshift(...batch)
          waited = await backOff(error instanceof Error ? error.message : 'The import stalled')
        }
      }
      persist()
      if (!waited) return
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))
  if (id === runId && state.status === 'running' && queue.length === 0) {
    set({ status: 'done' })
    persist()
    void client.invalidateQueries({ queryKey: ['library'] })
    void client.invalidateQueries({ queryKey: ['stats'] })
  }
}

export const importer = {
  start(client: QueryClient, userId: string, rows: ImportRow[]) {
    owner = userId
    queue = [...rows]
    runId++
    state = { ...IDLE, status: 'running', total: rows.length }
    listeners.forEach((listener) => listener())
    persist()
    void run(client, runId)
  },
  pause() {
    if (state.status === 'running') set({ status: 'paused' })
    persist()
  },
  resume(client: QueryClient) {
    if (state.status !== 'paused' && state.status !== 'error') return
    runId++
    set({ status: 'running', error: null })
    void run(client, runId)
  },
  cancel() {
    runId++
    queue = []
    persist()
    set({ ...IDLE })
  },
  dismiss() {
    if (state.status === 'done') set({ ...IDLE })
  },
  /** Pick up an import that a closed tab left unfinished, paused until the reader resumes it. */
  restore(userId: string) {
    if (state.status !== 'idle') return
    try {
      const saved = localStorage.getItem(storageKey(userId))
      if (!saved) return
      const parsed = JSON.parse(saved) as { queue: ImportRow[]; state: ImportState }
      if (!parsed.queue?.length) return
      owner = userId
      queue = parsed.queue
      set({ ...parsed.state, status: 'paused' })
    } catch {
      // A corrupt save is not worth a broken page.
    }
  },
  get remaining() {
    return queue.length
  },
}

export const importState = () => state

export function useImportState() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    importState,
    () => IDLE,
  )
}
