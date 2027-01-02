import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ImportOutcome, ImportRow, LibraryEntry } from '../../shared/types'
import type { LibraryResponse } from './api'
import { importer, importState } from './importer'

const row = (title: string): ImportRow => ({
  title,
  author: null,
  isbn: null,
  shelf: 'read',
  rating: null,
  finishedAt: null,
  finishedYear: null,
  notes: null,
  genreHint: null,
})
const rows = (count: number) => Array.from({ length: count }, (_, i) => row(`Book ${i}`))
const added = (title: string): ImportOutcome => ({
  status: 'added',
  title,
  entry: { id: title, book: { title } } as LibraryEntry,
})

/** Answer each batch the way the API would; a Response is sent as it is. */
function serve(answer: (titles: string[]) => ImportOutcome[] | Response) {
  const batches: string[][] = []
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const titles = (JSON.parse(init.body as string).rows as ImportRow[]).map((r) => r.title)
    batches.push(titles)
    const reply = answer(titles)
    return reply instanceof Response ? reply : Response.json({ outcomes: reply })
  })
  return batches
}

let client: QueryClient
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('localStorage', { setItem() {}, removeItem() {}, getItem: () => null })
  client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })
  client.setQueryData<LibraryResponse>(['library'], { entries: [], goals: {} })
})
afterEach(() => {
  importer.cancel()
  client.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const shelved = () =>
  client.getQueryData<LibraryResponse>(['library'])!.entries.map((entry) => entry.id)

it('imports the rest of a list when one row is refused', async () => {
  serve((titles) =>
    titles.includes('Book 3')
      ? Response.json({ error: 'Too big' }, { status: 400 })
      : titles.map(added),
  )
  importer.start(client, 'u', rows(14))
  await vi.runAllTimersAsync()
  expect(importState()).toMatchObject({
    status: 'done',
    added: 13,
    unmatched: [{ title: 'Book 3', author: null }],
  })
})

it('gives up on a row the catalogue never answers for, and finishes the rest', async () => {
  const batches = serve((titles) => {
    const bad = titles.indexOf('Book 1')
    return titles.map((title, i) =>
      bad !== -1 && i >= bad ? { status: 'retry', title } : added(title),
    )
  })
  importer.start(client, 'u', rows(10))
  await vi.runAllTimersAsync()
  expect(importState()).toMatchObject({ status: 'done', added: 9 })
  expect(importState().unmatched.map((r) => r.title)).toEqual(['Book 1'])
  expect(batches.length).toBeLessThan(10)
})

it('stops and keeps its place when the catalogue is down', async () => {
  let down = true
  const batches = serve((titles) =>
    titles.map((title) => (down ? { status: 'retry', title } : added(title))),
  )
  importer.start(client, 'u', rows(20))
  await vi.runAllTimersAsync()
  expect(importState()).toMatchObject({ status: 'error', added: 0, unmatched: [] })
  expect(importer.remaining).toBe(20)
  expect(batches.length).toBeLessThan(10)

  down = false
  importer.resume(client)
  await vi.runAllTimersAsync()
  expect(importState()).toMatchObject({ status: 'done', added: 20 })
})

it('shows a book once when the library was refetched while its batch was on the way', async () => {
  serve((titles) => {
    client.setQueryData<LibraryResponse>(['library'], {
      entries: titles.map((title) => ({ id: title }) as LibraryEntry),
      goals: {},
    })
    return titles.map(added)
  })
  importer.start(client, 'u', rows(1))
  await vi.runAllTimersAsync()
  expect(shelved()).toEqual(['Book 0'])
})
