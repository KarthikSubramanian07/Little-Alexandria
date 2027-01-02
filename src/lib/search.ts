// What a page reads from its address. Anything else in there is ignored, as if
// it weren't given. Three values don't justify a schema library on every page.

export const textParam = (value: unknown) => (typeof value === 'string' ? value : undefined)

export const yearParam = (value: unknown) =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1900 && value <= 3000
    ? value
    : undefined
