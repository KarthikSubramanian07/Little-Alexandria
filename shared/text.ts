/**
 * A title or name reduced to its letters and digits, for spotting duplicates.
 * Vowel signs count as letters: without them many Indic words look the same.
 */
export const lettersAndDigits = (text: string) =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\u0300-\u036f]|[^\p{L}\p{M}\p{N}]/gu, '')

/** The same without digits, so "Frank Herbert (1920-1986)" is still Frank Herbert. */
export const lettersOnly = (text: string) => lettersAndDigits(text).replace(/\p{N}/gu, '')
