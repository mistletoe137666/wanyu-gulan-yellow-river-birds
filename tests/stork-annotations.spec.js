import { test, expect } from '@playwright/test'

test.use({ launchOptions: { executablePath: process.env.LOCALAPPDATA + '/ms-playwright/chromium-1234/chrome-win64/chrome.exe' } })
test.setTimeout(120000)
const entries = [{ id: 'wintering', frame: 0 }, { id: 'stopover', frame: 95 }, { id: 'passage', frame: 140 }, { id: 'breeding', frame: 149 }]
const intersects = (left, right) => left.left < right.right && left.right > right.left && left.top < right.bottom && left.bottom > right.top
const scrub = async (page, frame) => page.locator('#term-slider').evaluate((slider, value) => { slider.value = value; slider.dispatchEvent(new Event('input', { bubbles: true })) }, frame)
const openJourney = async (page) => {
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' })
  if (await page.locator('#welcome-overlay').isVisible()) await page.locator('#welcome-enter').click()
  await page.locator('.view-button[data-view="solar"]').click()
  await page.locator('#toggle-migration-modes').click()
  await page.locator('[data-migration-mode="individual"]').click()
  await expect(page.locator('.stork-bird')).toHaveCount(1)
  await expect(page.locator('.journey-sea-pacific-ocean')).toHaveCount(0)
}
const appearance = async (page, id) => page.evaluate((zoneId) => {
  const marker = document.querySelector('.journey-zone-map-label-' + zoneId)
  const text = marker.querySelector('b')
  const bird = document.querySelector('.stork-pose.is-active').getBoundingClientRect()
  return {
    label: text.getBoundingClientRect().toJSON(),
    opacity: getComputedStyle(marker.querySelector('span')).opacity,
    visibility: getComputedStyle(text).visibility,
    hidden: marker.classList.contains('is-collision-hidden'),
    seaFont: getComputedStyle(document.querySelector('.journey-sea-yellow-sea b')).fontFamily,
    stage: document.querySelector('.map-stage').getBoundingClientRect().toJSON(),
    card: document.querySelector('#habitat-check-overlay').getBoundingClientRect().toJSON(),
    bird: { left: bird.left + bird.width * .16, right: bird.right - bird.width * .16, top: bird.top + bird.height * .16, bottom: bird.bottom - bird.height * .16 },
  }
}, id)

for (const viewport of [{ width: 1366, height: 768 }, { width: 1600, height: 1000 }, { width: 1920, height: 1080 }]) {
  test('zone names appear with the first boundary trace at ' + viewport.width, async ({ page }) => {
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.setViewportSize(viewport)
    await openJourney(page)
    for (const entry of entries) {
      await scrub(page, entry.frame)
      await page.locator('#play-term').click()
      const pulse = page.locator('[data-stork-zone-reveal="' + entry.id + '"]')
      await expect(pulse).toHaveCount(1)
      expect(await page.locator('.journey-zone-map-label-' + entry.id + ' span').evaluate((element) => getComputedStyle(element).opacity)).toBe('1')
      await page.waitForTimeout(180)
      await page.locator('#play-term').click()
      await page.waitForTimeout(80)
      const state = await appearance(page, entry.id)
      expect(state.hidden, entry.id).toBe(false)
      expect(state.visibility).toBe('visible')
      expect(state.opacity).toBe('1')
      expect(intersects(state.label, state.card), entry.id + ' card').toBe(false)
      expect(intersects(state.label, state.bird), entry.id + ' bird').toBe(false)
      for (const rect of [state.label]) {
        expect(rect.left).toBeGreaterThanOrEqual(state.stage.left)
        expect(rect.right).toBeLessThanOrEqual(state.stage.right)
        expect(rect.top).toBeGreaterThanOrEqual(state.stage.top)
        expect(rect.bottom).toBeLessThanOrEqual(state.stage.bottom)
      }
      await page.screenshot({ path: 'artifacts/stork-annotation-update/' + entry.id + '-' + viewport.width + '.png' })
    }
    await page.locator('#journey-panorama').click()
    await expect(page.locator('.journey-sea-pacific-ocean')).toHaveCount(0)
    await page.locator('#journey-follow-toggle').click()
    await expect(page.locator('.journey-sea-pacific-ocean')).toHaveCount(0)
    await page.locator('#experience-bird-select').selectOption('YR-C008')
    await expect(page.locator('.journey-sea-pacific-ocean')).toHaveCount(0)
    await page.locator('#experience-bird-select').selectOption('YR-C009')
    await expect(page.locator('.journey-sea-pacific-ocean')).toHaveCount(0)
    await page.locator('#journey-exit').click()
    await expect(page.locator('.journey-sea-pacific-ocean')).toHaveCount(0)
    expect(errors).toEqual([])
  })
}
