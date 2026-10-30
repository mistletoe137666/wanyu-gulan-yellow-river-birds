import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createStorkJourneyScore } from '../src/stork-journey-model.js'
import { buildMigrationZoneEvents, frameForTerm } from '../src/remotion/migration-timeline.js'

test.use({ launchOptions: { executablePath: process.env.LOCALAPPDATA + '/ms-playwright/chromium-1234/chrome-win64/chrome.exe' } })
test.setTimeout(150000)
const records = JSON.parse(readFileSync(new URL('../src/data/migration-journeys.json', import.meta.url), 'utf8')).species['YR-C009'].terms
const features = JSON.parse(readFileSync(new URL('../public/data/oriental-stork-distribution-zones.geojson', import.meta.url), 'utf8')).features
const score = createStorkJourneyScore(records, records.map((_, index) => frameForTerm(index)))
const events = buildMigrationZoneEvents(features, { coordinates: score.coordinates, cumulativeDistances: score.cumulative, termFrames: score.termFrames }).map((event) => ({ ...event, triggerFrame: score.frameAtDistance(event.routeProgress * score.total) }))

const openJourney = async (page) => {
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' })
  if (await page.locator('#welcome-overlay').isVisible()) await page.locator('#welcome-enter').click()
  await page.locator('.view-button[data-view="solar"]').click()
  await page.locator('#toggle-migration-modes').click()
  await page.locator('[data-migration-mode="individual"]').click()
  await expect(page.locator('.stork-bird')).toHaveCount(1)
  await expect(page.locator('.map-stage')).toHaveClass(/stork-journey-camera/)
}
const scrub = async (page, frame) => page.locator('#term-slider').evaluate((slider, value) => { slider.value = value; slider.dispatchEvent(new Event('input', { bubbles: true })) }, frame)

for (const viewport of [{ width: 1366, height: 768 }, { width: 1600, height: 1000 }, { width: 1920, height: 1080 }]) {
  test('all annual camera positions retain real map coverage at ' + viewport.width, async ({ page }) => {
    await page.setViewportSize(viewport)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await openJourney(page)
    const failures = await page.evaluate(async () => {
      const failures = []
      const frames = [...new Set([0, 156, 594, 719, ...Array.from({ length: 61 }, (_, index) => Math.min(719, index * 12))])]
      for (const frame of frames) {
        const slider = document.querySelector('#term-slider')
        slider.value = frame
        slider.dispatchEvent(new Event('input', { bubbles: true }))
        await new Promise(requestAnimationFrame)
        const stage = document.querySelector('.map-stage').getBoundingClientRect()
        const bird = document.querySelector('.stork-pose.is-active').getBoundingClientRect()
        const card = document.querySelector('#habitat-check-overlay').getBoundingClientRect()
        if (bird.left < stage.left || bird.right > stage.right || bird.top < stage.top || bird.bottom > stage.bottom) failures.push({ frame, reason: 'bird outside viewport' })
        if (bird.right > card.left && bird.left < card.right && bird.bottom > card.top && bird.top < card.bottom) failures.push({ frame, reason: 'bird behind story card' })
        if (getComputedStyle(document.querySelector('#map')).overflow !== 'visible') failures.push({ frame, reason: 'inner map clipping' })
        if (/paint|content|strict/.test(getComputedStyle(document.querySelector('#journey-camera-surface')).contain)) failures.push({ frame, reason: 'surface paint clipping' })
        for (const selector of ['.leaflet-journeyContext-pane > svg', '.leaflet-journeyDistribution-pane > svg', '.leaflet-journeyRoute-pane > svg']) {
          const element = document.querySelector(selector)
          if (!element) { failures.push({ frame, selector, reason: 'missing renderer' }); continue }
          const box = element.getBoundingClientRect()
          if (box.left > stage.left + 1 || box.top > stage.top + 1 || box.right < stage.right - 1 || box.bottom < stage.bottom - 1) failures.push({ frame, selector, reason: 'uncached visible map extent' })
        }
      }
      return failures
    })
    expect(failures).toEqual([])
    await scrub(page, 0)
    await page.waitForTimeout(150)
    await page.screenshot({ path: 'artifacts/stork-map-repair/winter-' + viewport.width + '.png' })
    await scrub(page, frameForTerm(5))
    await page.screenshot({ path: 'artifacts/stork-map-repair/north-' + viewport.width + '.png' })
    await page.locator('#journey-panorama').click()
    expect(await page.locator('#map').evaluate((element) => getComputedStyle(element).overflow)).toBe('hidden')
    await page.locator('#journey-follow-toggle').click()
    expect(await page.locator('#map').evaluate((element) => getComputedStyle(element).overflow)).toBe('visible')
    await page.locator('#experience-bird-select').selectOption('YR-C008')
    await expect(page.locator('.stork-bird')).toHaveCount(0)
    expect(await page.locator('#map').evaluate((element) => getComputedStyle(element).overflow)).toBe('hidden')
    expect(errors).toEqual([])
  })
}

test('four boundary effects use the existing pulse and trace, pause in place, and stay interruptible', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 })
  await openJourney(page)
  for (const event of events) {
    await scrub(page, Math.max(0, Math.floor(event.triggerFrame) - 1))
    await page.locator('#play-term').click()
    const pulse = page.locator('[data-stork-zone-reveal="' + event.id + '"]')
    await expect(pulse).toHaveCount(1)
    await expect(page.locator('[data-stork-zone-trace="' + event.id + '"]').first()).toBeAttached()
    await page.waitForTimeout(450)
    await page.locator('#play-term').click()
    expect(await pulse.getAttribute('data-anchor')).toBe(event.anchor.join(','))
    expect(await page.evaluate(() => window.__mapApp.state.journeyZoneState.lockReason)).toBe(null)
    const paused = await pulse.getAttribute('data-reveal-progress')
    const trace = await page.locator('[data-stork-zone-trace="' + event.id + '"]').first().evaluate((element) => element.style.strokeDashoffset)
    expect(await page.locator('[data-stork-zone-trace="' + event.id + '"]').first().evaluate((element) => getComputedStyle(element).strokeOpacity)).toBe('1')
    expect(await page.locator('[data-stork-zone-trace="' + event.id + '"]').first().evaluate((element) => getComputedStyle(element).stroke)).toBe('rgb(178, 138, 80)')
    expect(await pulse.locator('span').evaluate((element) => getComputedStyle(element).borderTopColor)).toBe('rgba(178, 138, 80, 0.9)')
    expect(await page.locator('.journey-route-traveled').first().evaluate((element) => getComputedStyle(element).stroke)).not.toBe('rgb(178, 138, 80)')
    await page.waitForTimeout(180)
    expect(await pulse.getAttribute('data-reveal-progress')).toBe(paused)
    expect(await page.locator('[data-stork-zone-trace="' + event.id + '"]').first().evaluate((element) => element.style.strokeDashoffset)).toBe(trace)
    await page.screenshot({ path: 'artifacts/stork-map-repair/reveal-' + event.id + '.png' })
    await page.locator('#play-term').click()
    await expect(pulse).toHaveCount(0, { timeout: 5000 })
    await page.locator('#play-term').click()
  }
  await scrub(page, 700)
  await expect(page.locator('[data-stork-zone-reveal]')).toHaveCount(0)
  await scrub(page, 0)
  await page.locator('#play-term').click()
  await expect(page.locator('[data-stork-zone-reveal="wintering"]')).toHaveCount(1)
  await page.locator('#journey-zones-toggle').click()
  await expect(page.locator('[data-stork-zone-reveal]')).toHaveCount(0)
  await page.locator('#journey-zones-toggle').click()
  await expect(page.locator('[data-stork-zone-reveal]')).toHaveCount(0)
  await page.locator('#journey-exit').click()
  await expect(page.locator('[data-stork-zone-reveal], [data-stork-zone-trace]')).toHaveCount(0)
})

test('reduced motion reveals zone fill without drawing or pulses', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openJourney(page)
  await page.locator('#play-term').click()
  await expect.poll(() => page.evaluate(() => window.__mapApp.state.journeyZoneState.revealedZoneIds.includes('wintering'))).toBe(true)
  await expect(page.locator('[data-stork-zone-reveal], [data-stork-zone-trace]')).toHaveCount(0)
})
