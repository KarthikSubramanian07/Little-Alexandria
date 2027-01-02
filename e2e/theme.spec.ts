import { expect, test } from '@playwright/test'

test('the lamp follows the pointer after dark, and only then', async ({ page, isMobile }) => {
  test.skip(isMobile, 'no pointer to follow')
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const lampX = () => page.evaluate(() => document.body.style.getPropertyValue('--lamp-x'))
  await page.mouse.move(120, 90)
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)))
  expect(await lampX()).toBe('')

  await page.emulateMedia({ colorScheme: 'dark' })
  await expect
    .poll(async () => {
      await page.mouse.move(200, 90)
      await page.mouse.move(210, 90)
      return lampX()
    })
    .toBe('210px')
  // Only the page background reads it; a new position must not restyle every book.
  expect(
    await page.evaluate(() =>
      getComputedStyle(document.querySelector('h1')!).getPropertyValue('--lamp-x'),
    ),
  ).toBe('70%')
})

test('the browser’s own bar matches the theme you chose', async ({ page }) => {
  const [day, night] = ['#f3ecdd', '#16110d']
  /** The colour the browser uses: the first tag whose media query matches. */
  const barColor = () =>
    page.evaluate(
      () =>
        [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].find(
          (meta) => matchMedia(meta.media || 'all').matches,
        )?.content,
    )
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  await page.getByRole('button', { name: /^Theme: Match my device/ }).click()
  await page.getByRole('button', { name: /^Theme: Daylight/ }).click()
  expect(await barColor()).toBe(night)
  await page.reload()
  expect(await barColor()).toBe(night)
  await page.getByRole('button', { name: /^Theme: Library at night/ }).click()
  expect(await barColor()).toBe(day)
  await page.emulateMedia({ colorScheme: 'dark' })
  expect(await barColor()).toBe(night)
})
