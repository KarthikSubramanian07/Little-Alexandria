import { useCallback, useSyncExternalStore } from 'react'

export type ThemeChoice = 'light' | 'dark' | 'system'
const KEY = 'la-theme'
const listeners = new Set<() => void>()

function read(): ThemeChoice {
  try {
    const value = localStorage.getItem(KEY)
    return value === 'light' || value === 'dark' ? value : 'system'
  } catch {
    return 'system'
  }
}

const media = () => window.matchMedia('(prefers-color-scheme: dark)')

/** The theme actually on screen, resolving "system" against the OS. */
function resolvedTheme(): 'light' | 'dark' {
  const choice = read()
  if (choice !== 'system') return choice
  return media().matches ? 'dark' : 'light'
}

function apply(choice: ThemeChoice) {
  const root = document.documentElement
  if (choice === 'system') delete root.dataset.theme
  else root.dataset.theme = choice
  // index.html has one tag for a light device and one for a dark one. A choice
  // colours both, whatever the device prefers; "system" gives each its own back.
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const dark = choice === 'system' ? meta.media.includes('dark') : choice === 'dark'
    meta.content = dark ? '#16110d' : '#f3ecdd'
  }
}

function subscribe(notify: () => void) {
  listeners.add(notify)
  const query = media()
  query.addEventListener('change', notify)
  return () => {
    listeners.delete(notify)
    query.removeEventListener('change', notify)
  }
}

export function useTheme() {
  const choice = useSyncExternalStore(subscribe, read)
  // Watched on its own: under "system" it changes with the device while the choice stays put.
  const resolved = useSyncExternalStore(subscribe, resolvedTheme)
  const setChoice = useCallback((next: ThemeChoice) => {
    try {
      if (next === 'system') localStorage.removeItem(KEY)
      else localStorage.setItem(KEY, next)
    } catch {
      // Private mode: the choice lasts for this page only.
    }
    apply(next)
    listeners.forEach((notify) => notify())
  }, [])
  return { choice, resolved, setChoice }
}
