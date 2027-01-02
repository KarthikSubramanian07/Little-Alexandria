// Deciding whether a catalogue result is the book a reading list meant.
// "The Shining, Stephen King" should find the novel, not a study guide to it,
// and "Demon Copperfield, Barbara Kingsolver" should still find Demon Copperhead.

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’']/g, '')
    // Put back what isn't an accent: Korean syllables, Japanese voiced kana.
    .normalize('NFC')

/** Anything but letters (in any script, with their vowel signs) and digits. */
const PUNCTUATION = /[^\p{L}\p{M}\p{N}]+/gu

/** Lowercase, unaccented, no subtitle, no punctuation, no leading article. */
export function normalizeTitle(title: string): string {
  return fold(title)
    .split(/[:([]| - /)[0]!
    .replace(/&/g, ' and ')
    .replace(PUNCTUATION, ' ')
    .replace(/^(the|a|an) /, '')
    .trim()
}

/** The whole title, subtitle and all, for spotting exact matches. */
const fullTitle = (title: string) =>
  fold(title)
    .replace(PUNCTUATION, ' ')
    .replace(/^(the|a|an) /, '')
    .trim()

const tokens = (text: string) => new Set(text.split(' ').filter(Boolean))

/** Dice coefficient over words: 1 for the same title, 0 for nothing shared. */
export function titleSimilarity(a: string, b: string): number {
  const left = normalizeTitle(a)
  const right = normalizeTitle(b)
  if (!left || !right) return 0
  if (left === right) return 1
  const x = tokens(left)
  const y = tokens(right)
  let shared = 0
  for (const word of x) if (y.has(word)) shared++
  return (2 * shared) / (x.size + y.size)
}

/** "Salena Zito & Brad Todd" -> ["Salena Zito", "Brad Todd"]. */
export function splitAuthors(value: string | null): string[] {
  return (
    (value ?? '')
      // "James S. A. Corey (Daniel Abraham & Ty Franck)": the pen name is what catalogues use.
      .replace(/\(.*?\)/g, ' ')
      .split(/\s*(?:&|\band\b|;|,(?=\s*[A-Z][a-z]+\s+[A-Z]))\s*/)
      .map((name) => name.trim())
      .filter(Boolean)
  )
}

const surname = (name: string) =>
  fold(name)
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^\p{L}\p{M}\s-]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter((part) => !['jr', 'sr', 'ii', 'iii', 'phd', 'md'].includes(part))
    .at(-1) ?? ''

/** Two surnames match if equal, or one typo apart when long enough ("Chabo" ~ "Chabon"). */
function surnamesMatch(a: string, b: string) {
  if (a === b) return a.length > 0
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false
  let edits = 0
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (a[i] === b[j]) {
      i++
      j++
      continue
    }
    if (++edits > 1) return false
    if (a.length > b.length) i++
    else if (b.length > a.length) j++
    else {
      i++
      j++
    }
  }
  return true
}

/** Does any of the candidate's authors share a surname with any listed author? */
export function authorMatches(wanted: string | null, candidates: readonly string[]): boolean {
  const names = splitAuthors(wanted)
  if (names.length === 0) return true
  const theirs = candidates.map(surname)
  return names.some((name) => theirs.some((other) => surnamesMatch(surname(name), other)))
}

interface Candidate {
  title: string
  authors: string[]
  editionCount?: number
}

interface MatchOptions {
  /** The catalogue already filtered by author, so don't second-guess it (it may use another script). */
  trustAuthor?: boolean
}

/** The best candidate for a list row, or null if none is convincing. */
export function bestMatch<T extends Candidate>(
  title: string,
  author: string | null,
  candidates: T[],
  { trustAuthor = false }: MatchOptions = {},
): T | null {
  let best: { candidate: T; score: number } | null = null
  for (const candidate of candidates) {
    const similarity = titleSimilarity(title, candidate.title)
    const byAuthor = author ? trustAuthor || authorMatches(author, candidate.authors) : false
    const threshold = !author ? 0.85 : byAuthor ? (trustAuthor ? 0.6 : 0.5) : Infinity
    if (similarity < threshold) continue
    const exact = fullTitle(title) === fullTitle(candidate.title) ? 0.15 : 0
    // Among equals, the edition everyone owns beats the study guide nobody does.
    const popularity = Math.min(0.1, Math.log10((candidate.editionCount ?? 1) + 1) * 0.04)
    const score = similarity + exact + popularity
    if (!best || score > best.score) best = { candidate, score }
  }
  return best?.candidate ?? null
}

/**
 * The last resort for a list whose author column is wrong (a blank cell that
 * carried the previous author down): accept a widely published book whose
 * full title matches exactly, whoever wrote it.
 */
export function exactPopular<T extends Candidate>(
  title: string,
  candidates: T[],
  minEditions = 8,
): T | null {
  const wanted = fullTitle(title)
  const exact = candidates
    .filter(
      (candidate) =>
        fullTitle(candidate.title) === wanted && (candidate.editionCount ?? 0) >= minEditions,
    )
    .sort((a, b) => (b.editionCount ?? 0) - (a.editionCount ?? 0))
  return exact[0] ?? null
}

/** Study guides and summaries ride on a famous book's name; never mistake one for it. */
const STUDY_AID = /\b(summary|analysis|study guide|sparknotes|cliffsnotes|workbook|companion to)\b/i
/** An English title by the same author is a different book, not the original of this one. */
const ENGLISH = /\b(the|of|and|in|a|an|to|with|for|on|at|from|is|my|your|who)\b/i

/**
 * For a book best known in translation: the catalogue files the work under its
 * original title ("Män som hatar kvinnor"), so no English title ever matches.
 * A search for the English title and the author still ranks that work at the
 * top. Accept it only when it is one of the first two results, its author
 * matches, it is widely published, its title is not in English, and it is not
 * a study aid.
 */
export function translatedOriginal<T extends Candidate>(
  author: string | null,
  ranked: T[],
  minEditions = 10,
): T | null {
  if (!author) return null
  return (
    ranked
      .slice(0, 2)
      .find(
        (candidate) =>
          authorMatches(author, candidate.authors) &&
          (candidate.editionCount ?? 0) >= minEditions &&
          !ENGLISH.test(candidate.title) &&
          !STUDY_AID.test(candidate.title),
      ) ?? null
  )
}

/** Packaging notes a catalogue sometimes keeps in a title. */
const PACKAGING =
  /\s*[([][^)\]]*\b(edition|ed\.|hc|cd|abridged|unabridged|box(ed)? set|book club|centennial|counter display)\b[^)\]]*[)\]]/gi

/**
 * Tidy a catalogue title for a shelf: drop packaging notes ("(Centennial Ed.
 * HC)", "8-Copy Counter Display"), and turn "Outsiders, The" back into "The
 * Outsiders".
 */
export function tidyTitle(title: string): string {
  let tidy = title.replace(PACKAGING, '').replace(/\s+\d+-copy counter display$/i, '')
  const article = /^(.*),\s*(the|a|an)$/i.exec(tidy.trim())
  if (article)
    tidy = `${article[2]![0]!.toUpperCase()}${article[2]!.slice(1).toLowerCase()} ${article[1]}`
  return tidy.replace(/\s{2,}/g, ' ').trim() || title
}

/**
 * The title to shelve a book under, given what the reader called it, what the
 * catalogue calls it, and the title of the catalogue's English edition. A work
 * filed under its original title ("Время сэконд хэнд") would mean nothing on an
 * English shelf, so there the English edition's title wins if it is nearer to
 * what the reader typed. Every reader of the book sees the result, so it is
 * always the catalogue's wording and never the reader's.
 */
export function shelfTitle(
  readerTitle: string,
  catalogueTitle: string,
  englishTitle?: string | null,
): string {
  const wanted = readerTitle.split(':')[0]!.trim() || readerTitle
  // "Nesnesitelná lehkost bytí = The Unbearable Lightness of Being": keep the part the reader meant.
  const parts = tidyTitle(catalogueTitle).split(/\s+=\s+/)
  const best = parts.reduce((a, b) =>
    titleSimilarity(wanted, b) > titleSimilarity(wanted, a) ? b : a,
  )
  // Almost no shared words, and the catalogue's title isn't English while the reader's is
  // plain Latin text: that's the original of a translation, not a typo.
  const foreign =
    !ENGLISH.test(best) && titleSimilarity(wanted, best) < 0.34 && /^[\x20-\x7E’‘–—]+$/.test(wanted)
  return foreign &&
    englishTitle &&
    titleSimilarity(wanted, englishTitle) > titleSimilarity(wanted, best)
    ? tidyTitle(englishTitle)
    : best
}
