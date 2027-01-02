import { expect, it } from 'vitest'
import { textParam, yearParam } from './search'

it('keeps only what a page can use from its address', () => {
  expect(textParam('google_failed')).toBe('google_failed')
  expect([1, null, undefined, ['a'], {}].map(textParam)).toEqual(Array(5).fill(undefined))
  expect([1900, 2026, 3000].map(yearParam)).toEqual([1900, 2026, 3000])
  const bad = [1899, 3001, 2026.5, NaN, Infinity, '2026', null, undefined]
  expect(bad.map(yearParam)).toEqual(bad.map(() => undefined))
})
