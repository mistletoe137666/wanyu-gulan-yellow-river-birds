import { test, expect } from '@playwright/test'

test.use({
  launchOptions: {
    executablePath: `${process.env.LOCALAPPDATA}/ms-playwright/chromium-1234/chrome-win64/chrome.exe`,
  },
})

test.setTimeout(90000)

const setTerm = async (page, termIndex) => {
  await page.locator('#term-slider').evaluate((slider, value) => {
    slider.value = String(value)
    slider.dispatchEvent(new Event('input', { bubbles: true }))
  }, termIndex)
}

test('desktop ensemble score covers all 48 migratory birds and flights run in readable batches', async ({ page }) => {
  const consoleErrors = []
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
  page.on('pageerror', (error) => consoleErrors.push(error.message))

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#map')).toBeVisible()
  if (await page.locator('#welcome-overlay').isVisible()) await page.locator('#welcome-enter').click()
  await page.locator('.view-button[data-view="solar"]').click()

  await page.locator('.ensemble-score-disclosure summary').click()
  await page.locator('#open-ensemble-score').click()
  await expect(page.locator('#ensemble-score-drawer')).toHaveClass(/visible/)
  await expect(page.locator('#ensemble-score-grid [data-score-term]')).toHaveCount(24)
  await expect(page.locator('#ensemble-score-grid [data-score-bird]')).toHaveCount(48)
  await expect(page.locator('#ensemble-score-grid .score-cell')).toHaveCount(48 * 24)
  await expect(page.locator('#ensemble-score-grid [data-score-cell]')).not.toHaveCount(0)
  await expect(page.locator('#ensemble-route-count')).toContainText('96 条')

  const legend = await page.locator('#ensemble-score-drawer').evaluate((drawer) => {
    const measure = (selector) => {
      const icon = drawer.querySelector(selector)
      const iconStyle = getComputedStyle(icon)
      const markStyle = getComputedStyle(icon, '::before')
      return {
        width: iconStyle.width,
        height: iconStyle.height,
        markWidth: markStyle.width,
        background: markStyle.backgroundColor,
        border: markStyle.borderStyle,
      }
    }
    return {
      labels: [...drawer.querySelectorAll('.ensemble-score-legend span')].map((item) => item.textContent.trim()),
      arrival: measure('.ensemble-score-legend .arrival'),
      stay: measure('.ensemble-score-legend .stay'),
      departure: measure('.ensemble-score-legend .departure'),
      outside: measure('.ensemble-score-legend .outside'),
    }
  })
  expect(legend.labels).toEqual(['到达', '停留', '离开', '流域外'])
  for (const icon of Object.values(legend).slice(1)) {
    expect(icon.width).toBe('12px')
    expect(icon.height).toBe('12px')
    expect(icon.markWidth).not.toBe('auto')
  }

  await page.locator('[data-score-cell="YR-C001"][data-score-term-index="3"]').click()
  await expect(page.locator('#ensemble-score-drawer')).not.toHaveClass(/visible/)
  await expect.poll(() => page.evaluate(() => ({
    termIndex: window.__mapApp.state.termIndex,
    birdId: window.__mapApp.state.ensembleFocusBirdId,
  }))).toEqual({ termIndex: 3, birdId: 'YR-C001' })

  await page.locator('#open-ensemble-score').click()
  await page.locator('[data-score-bird="YR-C001"]').click()
  await page.locator('#close-ensemble-score').click()
  await expect.poll(() => page.evaluate(() => window.__mapApp.state.ensembleFocusBirdId)).toBeNull()
  await page.locator('#reset-map').click()
  await page.waitForTimeout(700)

  // Start from an empty term so the next term change replays its full flight schedule.
  await setTerm(page, 0)
  await page.waitForTimeout(120)
  await setTerm(page, 2)
  await page.waitForTimeout(80)
  await setTerm(page, 3)

  const captureFlightBatch = () => page.evaluate(() => [...document.querySelectorAll('.ensemble-flight-bird-wrap')]
    .filter((wrap) => Number(getComputedStyle(wrap).opacity) > .1)
    .map((wrap) => {
      const bird = wrap.querySelector('.ensemble-flight-bird')
      const visual = wrap.querySelector('.ensemble-flight-bird-visual')
      const copy = wrap.querySelector('.ensemble-flight-copy')
      const rect = wrap.getBoundingClientRect()
      return {
        name: copy.querySelector('strong').childNodes[0].textContent.trim(),
        parentTransform: getComputedStyle(bird).transform,
        visualTransform: getComputedStyle(visual).transform,
        x: rect.x,
        y: rect.y,
      }
    }))

  let firstMotion = []
  for (let attempt = 0; attempt < 60 && firstMotion.length < 2; attempt += 1) {
    firstMotion = await captureFlightBatch()
    if (firstMotion.length < 2) await page.waitForTimeout(50)
  }
  expect(firstMotion.length).toBeGreaterThanOrEqual(2)
  expect(firstMotion.length).toBeLessThanOrEqual(6)
  expect(firstMotion.every((item) => item.parentTransform === 'none')).toBe(true)
  await page.waitForTimeout(220)
  const secondMotion = await captureFlightBatch()
  const secondByName = new Map(secondMotion.map((item) => [item.name, item]))
  const comparable = firstMotion.filter((item) => secondByName.has(item.name))
  expect(comparable.length).toBeGreaterThanOrEqual(1)
  expect(comparable.every((item) => secondByName.get(item.name).visualTransform === item.visualTransform)).toBe(true)
  expect(comparable.some((item) => {
    const next = secondByName.get(item.name)
    return next && Math.hypot(next.x - item.x, next.y - item.y) > 2
  })).toBe(true)

  let maxActive = 0
  let sawSix = false
  let maxOverlapRatio = 0
  for (let sample = 0; sample < 40; sample += 1) {
    const metrics = await page.evaluate(() => {
      const mapRect = document.querySelector('#map').getBoundingClientRect()
      const labels = [...document.querySelectorAll('.ensemble-flight-bird-wrap')]
        .filter((wrap) => Number(getComputedStyle(wrap).opacity) > .1)
        .map((wrap) => {
          const copy = wrap.querySelector('.ensemble-flight-copy')
          const rect = copy.getBoundingClientRect()
          return { text: copy.innerText, rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, area: rect.width * rect.height } }
        })
      let overlapRatio = 0
      for (let i = 0; i < labels.length; i += 1) {
        for (let j = i + 1; j < labels.length; j += 1) {
          const a = labels[i].rect
          const b = labels[j].rect
          const width = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
          const height = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
          overlapRatio = Math.max(overlapRatio, width * height / Math.min(a.area, b.area))
        }
      }
      return {
        count: labels.length,
        overlapRatio,
        labelsReadable: labels.every(({ text }) => text.includes('来源') && text.includes('去往')),
        labelsInsideMap: labels.every(({ rect }) => rect.left >= mapRect.left + 8 && rect.right <= mapRect.right - 8 && rect.top >= mapRect.top + 8 && rect.bottom <= mapRect.bottom - 8),
      }
    })
    maxActive = Math.max(maxActive, metrics.count)
    sawSix ||= metrics.count === 6
    maxOverlapRatio = Math.max(maxOverlapRatio, metrics.overlapRatio)
    expect(metrics.count).toBeLessThanOrEqual(6)
    expect(metrics.labelsReadable).toBe(true)
    expect(metrics.labelsInsideMap).toBe(true)
    await page.waitForTimeout(100)
  }
  expect(sawSix).toBe(true)
  expect(maxActive).toBeLessThanOrEqual(6)
  expect(maxOverlapRatio).toBeLessThan(.2)
  expect(consoleErrors).toEqual([])
})
