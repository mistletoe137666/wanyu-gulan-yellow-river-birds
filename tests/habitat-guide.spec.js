import { test, expect } from '@playwright/test'
import { stubRemoteFonts } from './support/offline-fonts.js'

test.beforeEach(async ({ page }) => {
  await stubRemoteFonts(page)
})

test.use({
  launchOptions: {
    executablePath: `${process.env.LOCALAPPDATA}/ms-playwright/chromium-1234/chrome-win64/chrome.exe`,
  },
})

test.setTimeout(90000)

const enterMap = async (page) => {
  const welcome = page.locator('#welcome-overlay')
  await page.waitForFunction(() => Boolean(window.__mapApp))
  await welcome.waitFor({ state: 'visible', timeout: 3000 }).catch(() => {})
  if (await welcome.isVisible().catch(() => false)) {
    await page.locator('#welcome-enter').click({ force: true })
    // During the opening sequence the entry button first holds the cover.
    // Escape releases it immediately, avoiding a test-only race with the film.
    if (await welcome.isVisible().catch(() => false)) await page.keyboard.press('Escape')
    await expect(welcome).toBeHidden({ timeout: 10000 })
  }
}

const enterHabitatView = async (page) => {
  const switcher = page.locator('#view-switcher')
  if (await switcher.getAttribute('aria-expanded') === 'false') await page.locator('#expand-views').click()
  await page.locator('.view-button[data-view="wetland"]').click()
  await expect.poll(() => page.evaluate(() => window.__mapApp?.state?.view)).toBe('wetland')
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]) {
  test(`habitat water icons and one-step guide at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    const consoleErrors = []
    page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    page.on('pageerror', (error) => consoleErrors.push(error.message))

    await page.setViewportSize(viewport)
    await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' })
    await enterMap(page)
    await enterHabitatView(page)

    const wetlandCount = await page.evaluate(() => window.__mapApp.wetlands.length)
    await expect(page.locator('.wetland-marker .wetland-button-glyph')).toHaveCount(wetlandCount)
    await expect(page.locator('.wetland-marker .wetland-water-symbol-svg')).toHaveCount(0)
    await expect(page.locator('#map-legend-list .legend-wetland-button')).toHaveCount(1)
    await expect(page.locator('#map-legend-list .legend-wetland-button > i')).toHaveCount(3)
    await expect(page.locator('.wetland-w16 .wetland-button')).toHaveAttribute('title', '青海湖详情')
    const markerColors = await page.locator('.wetland-marker .wetland-button').evaluateAll((buttons) => [...new Set(buttons.map((button) => getComputedStyle(button).color))])
    expect(markerColors).toEqual(['rgb(63, 119, 120)'])

    const guide = page.locator('#habitat-guide')
    await expect(guide).toHaveClass(/is-visible/, { timeout: 10000 })
    await expect(guide).toHaveAttribute('aria-hidden', 'false')
    await expect(page.locator('#open-habitat-guide')).toBeVisible()
    const targetId = await page.evaluate(() => window.__mapApp.state.habitatGuideTargetId)
    expect(targetId).toMatch(/^w\d{2}$/)
    const targetButton = page.locator(`.wetland-${targetId} .wetland-button`)
    await expect(targetButton).toHaveAttribute('aria-describedby', /habitat-guide-description/)
    await expect(targetButton).toBeFocused()

    const layout = await page.evaluate(() => {
      const rect = (selector) => {
        const value = document.querySelector(selector).getBoundingClientRect()
        return { left: value.left, right: value.right, top: value.top, bottom: value.bottom }
      }
      const targetId = window.__mapApp.state.habitatGuideTargetId
      const target = rect(`.wetland-${targetId} .wetland-button`)
      const card = rect('.habitat-guide-card')
      const legend = rect('#map-legend')
      const tools = rect('.map-tools')
      const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
      return {
        target,
        card,
        targetCardOverlap: overlaps(target, card),
        cardLegendOverlap: overlaps(card, legend),
        cardToolsOverlap: overlaps(card, tools),
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }
    })
    expect(layout.target.left).toBeGreaterThanOrEqual(0)
    expect(layout.target.right).toBeLessThanOrEqual(viewport.width)
    expect(layout.target.top).toBeGreaterThanOrEqual(0)
    expect(layout.target.bottom).toBeLessThanOrEqual(viewport.height)
    expect(layout.targetCardOverlap).toBe(false)
    expect(layout.cardLegendOverlap).toBe(false)
    expect(layout.cardToolsOverlap).toBe(false)
    expect(layout.overflowX).toBeLessThanOrEqual(1)
    await page.screenshot({ path: `.playwright-mcp/habitat-guide-${viewport.width}x${viewport.height}.png` })

    const colorBefore = await targetButton.evaluate((button) => getComputedStyle(button).color)
    await targetButton.hover()
    const colorAfter = await targetButton.evaluate((button) => getComputedStyle(button).color)
    expect(colorAfter).toBe(colorBefore)
    await targetButton.click()
    await expect(guide).not.toHaveClass(/is-visible/)
    await expect(page.locator('#detail-panel')).toBeVisible()
    await expect(page.locator('#detail-panel')).toContainText('水体分类')
    await expect(page.locator('#detail-panel')).not.toContainText(/队友汇编|法定边界|中心点位|地图锚点|高德检索|位置核验|分类依据|水体边界|候选演示物种|来源表未提供/)
    await expect(page.locator('#detail-panel .data-note, #detail-panel .amap-assist-note, #detail-panel .amap-live-panel')).toHaveCount(0)
    await expect(page.locator('.amap-assist-icon, .amap-live-icon')).toHaveCount(0)
    await expect(page.locator('#habitat-bird-transition')).not.toContainText(/演示卡|资料卡|待核实|待补充/)
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('habitat-guide-completed-v1'))).toBe('1')

    await page.locator('#expand-views').click()
    await expect(page.locator('#detail-panel')).toBeHidden()
    await expect(page.locator('#wetland-panel')).toBeVisible()
    await page.locator('#expand-views').click()
    await page.locator('.view-button[data-view="bird"]').click()
    await page.locator('#expand-views').click()
    await page.locator('.view-button[data-view="wetland"]').click()
    await expect(guide).not.toHaveClass(/is-visible/)

    await page.locator('#open-habitat-guide').click()
    await expect(guide).toHaveClass(/is-visible/)
    await page.keyboard.press('Escape')
    await expect(guide).not.toHaveClass(/is-visible/)
    await expect(page.locator('#open-habitat-guide')).toBeFocused()
    expect(consoleErrors).toEqual([])
  })
}

test('skipping the habitat guide persists for the current tab session', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' })
  await enterMap(page)
  await enterHabitatView(page)
  await expect(page.locator('#habitat-guide')).toHaveClass(/is-visible/)
  await page.locator('#habitat-guide-skip').click()
  await expect(page.locator('#habitat-guide')).not.toHaveClass(/is-visible/)
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('habitat-guide-completed-v1'))).toBe('1')

  await page.reload({ waitUntil: 'networkidle' })
  await enterMap(page)
  await enterHabitatView(page)
  await expect(page.locator('#habitat-guide')).not.toHaveClass(/is-visible/)
})
