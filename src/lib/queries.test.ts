import { expect, it } from 'vitest'
import type { LibraryEntry } from '../../shared/types'
import { movePatch } from './queries'

it('leaves the dates of a book alone unless it changes shelf', () => {
  const entry = {
    shelf: 'read',
    startedAt: null,
    finishedAt: '2023-12-31',
    finishedApprox: true,
  } as LibraryEntry
  expect(movePatch(entry, 'read', 'a1', '2026-11-13')).toEqual({ position: 'a1' })
  expect(movePatch(entry, 'reading', 'a1', '2026-11-13')).toEqual({
    shelf: 'reading',
    position: 'a1',
    startedAt: '2026-11-13',
    finishedAt: null,
  })
})
