import { motion } from 'motion/react'
import { snappy } from '../lib/motion'
import { useTheme, type ThemeChoice } from '../lib/theme'

const THEME_ORDER: ThemeChoice[] = ['light', 'dark', 'system']
const THEME_LABEL: Record<ThemeChoice, string> = {
  light: 'Daylight',
  dark: 'Library at night',
  system: 'Match my device',
}

export function ThemeToggle() {
  const { choice, resolved, setChoice } = useTheme()
  const next = THEME_ORDER[(THEME_ORDER.indexOf(choice) + 1) % THEME_ORDER.length]!
  return (
    <button
      type="button"
      onClick={() => setChoice(next)}
      title={`${THEME_LABEL[choice]}. Switch to ${THEME_LABEL[next].toLowerCase()}`}
      aria-label={`Theme: ${THEME_LABEL[choice]}. Switch to ${THEME_LABEL[next]}`}
      className="grid size-9 shrink-0 place-items-center rounded-full text-ink-soft transition hover:bg-paper-deep hover:text-ink active:scale-90 pointer-coarse:size-11"
    >
      <motion.svg
        key={resolved + choice}
        viewBox="0 0 24 24"
        className="size-5"
        initial={{ rotate: -40, opacity: 0 }}
        animate={{ rotate: 0, opacity: 1 }}
        transition={snappy}
        aria-hidden
      >
        {resolved === 'dark' ? (
          <path
            d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
        ) : (
          <g fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
          </g>
        )}
        {choice === 'system' && <circle cx="19" cy="5" r="2.2" fill="currentColor" />}
      </motion.svg>
    </button>
  )
}
