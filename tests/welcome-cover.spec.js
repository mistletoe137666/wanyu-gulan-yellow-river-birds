import { test, expect } from '@playwright/test'

const baseUrl = process.env.COVER_BASE_URL || 'http://127.0.0.1:4173/'
const sizes = [
  { width: 1024, height: 768 },
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1600, height: 1000 },
  { width: 1920, height: 1080 },
]

test.use({
  viewport: { width: 1440, height: 900 },
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || `${process.env.LOCALAPPDATA}/ms-playwright/chromium-1234/chrome-win64/chrome.exe`,
  },
})
test.setTimeout(90000)

const openCover = async (page, { reducedMotion = true } = {}) => {
  if (reducedMotion) await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await expect(page.locator('#welcome-overlay')).toBeVisible({ timeout: 20000 })
  await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'static')
  await expect(page.locator('#welcome-enter')).toBeVisible()
}

const assertComposition = async (page, viewport) => {
  const layout = await page.evaluate(() => {
    const box = (selector) => {
      const element = document.querySelector(selector)
      if (!element) throw new Error(`Missing ${selector}`)
      const rect = element.getBoundingClientRect()
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height }
    }
    const title = document.querySelector('.welcome-title-brand')
    const range = document.createRange()
    range.selectNodeContents(title)
    const lines = [...range.getClientRects()].filter((rect) => rect.width > 1)
    const titleStyle = getComputedStyle(title)
    const copy = box('.welcome-copy')
    const description = box('#welcome-description')
    const platform = box('.welcome-title-platform')
    const entry = box('#welcome-enter')
    const stork = box('.welcome-stork-primary')
    const header = box('.welcome-header')
    const footer = box('.welcome-footer')
    return {
      noOverflow: document.documentElement.scrollWidth <= innerWidth + 1,
      titleLines: lines.length,
      titleFontSize: parseFloat(titleStyle.fontSize),
      title: box('.welcome-title-brand'),
      platform,
      copy,
      description,
      entry,
      stork,
      header,
      footer,
      viewport: { width: innerWidth, height: innerHeight },
    }
  })

  expect(layout.noOverflow, `${viewport.width}x${viewport.height} should not overflow horizontally`).toBe(true)
  expect(layout.titleLines, `${viewport.width}x${viewport.height} title should stay on one line`).toBe(1)
  expect(layout.titleFontSize).toBeGreaterThanOrEqual(58)
  expect(layout.titleFontSize).toBeLessThanOrEqual(120)
  expect(layout.title.left).toBeGreaterThanOrEqual(layout.copy.left - 8)
  expect(layout.title.right).toBeLessThanOrEqual(layout.copy.right + 1)
  expect(layout.platform.right).toBeLessThanOrEqual(layout.copy.right + 1)
  expect(layout.description.right).toBeLessThanOrEqual(layout.copy.right + 1)
  expect(layout.entry.right).toBeLessThanOrEqual(layout.copy.right + 1)
  expect(layout.copy.bottom).toBeLessThan(layout.footer.top - 24)
  expect(layout.title.right).toBeLessThan(layout.stork.left - 20)
  expect(layout.stork.top).toBeGreaterThanOrEqual(layout.header.bottom)
  expect(layout.stork.right).toBeLessThanOrEqual(layout.viewport.width)
  expect(layout.stork.bottom).toBeLessThan(layout.footer.top)
}

const released = async (page) => {
  const cover = page.locator('#welcome-overlay')
  await expect(cover).toBeHidden({ timeout: 6000 })
  await expect(cover).toHaveAttribute('data-phase', 'complete')
  await expect(cover).toHaveAttribute('data-disposed', 'true')
  await expect(page.locator('.shell')).not.toHaveAttribute('inert', '')
  await expect(page.locator('.shell')).not.toHaveAttribute('aria-hidden', 'true')
  await expect(page.locator('.shell')).not.toHaveClass(/is-welcome-landing/)
  await expect(page.locator('#view-switcher .view-button').first()).toBeFocused()
  expect(await page.locator('#map').evaluate((element) => element.style.transform)).toBe('')
  expect(await page.locator('#map').evaluate((element) => element.style.willChange)).toBe('')
}

test('the cover is a static composition with no video element or film request', async ({ page }) => {
  const requests = []
  const errors = []
  page.on('request', (request) => requests.push(request.url()))
  page.on('pageerror', (error) => errors.push(error.message))

  await openCover(page)
  await page.waitForTimeout(300)

  expect(await page.locator('#welcome-overlay video').count()).toBe(0)
  expect(await page.locator('video').count()).toBe(0)
  expect(requests.filter((url) => url.includes('/assets/cover/film/'))).toEqual([])
  expect(requests.filter((url) => /\.(mp4|webm|mov)(?:$|\?)/i.test(url))).toEqual([])
  await expect(page.locator('.welcome-overlay')).not.toContainText('重播')
  await expect(page.locator('.welcome-overlay')).not.toContainText('跳过')
  expect(errors).toEqual([])
})

for (const viewport of sizes) {
  test(`static cover fits ${viewport.width}x${viewport.height} without title orphans or collisions`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await openCover(page)
    await assertComposition(page, viewport)
    const mapReady = await page.locator('#welcome-overlay').getAttribute('data-map-ready')
    expect(mapReady === null || /^(true|false)$/.test(mapReady)).toBe(true)
  })
}

test('the cover keeps the approved name, line and award without legacy panels', async ({ page }) => {
  await openCover(page)
  const overlay = page.locator('#welcome-overlay')
  await expect(overlay).toContainText('万羽归澜')
  await expect(overlay).toContainText('黄河流域候鸟生境与动态迁徙可视化平台')
  await expect(overlay.locator('#welcome-description')).toHaveText('沿着九曲黄河的二十四节气，在地图中重读山河与羽翼的故事')
  await expect(overlay).toContainText('首届“数智地理，慧能中原”科技创新创业大赛')
  await expect(overlay).not.toContainText('WELCOME')
  await expect(overlay).not.toContainText('桌面端全流域交互体验')
  await expect(overlay).not.toContainText('经纬')
  await expect(overlay.locator('.welcome-index')).toHaveCount(0)
  await expect(overlay.locator('.welcome-plate')).toHaveCount(0)
  await expect(overlay.locator('.welcome-seal')).toHaveCount(0)
  await expect(overlay.locator('.welcome-title-brand')).toHaveText('万羽归澜')
  await expect(overlay.locator('.welcome-nav')).toContainText('生境节点')
  await expect(overlay.locator('.welcome-nav')).not.toContainText('湿地节点')
})

test('the cover provides visual placeholders and two entry actions only', async ({ page }) => {
  await openCover(page)
  await expect(page.locator('[data-welcome-enter]')).toHaveCount(2)
  await expect(page.locator('[data-cover-placeholder]')).toHaveCount(4)
  await expect(page.locator('.welcome-location')).toContainText('选择观察地点')
  await expect(page.locator('.welcome-language')).toContainText('中文')
  await expect(page.locator('.welcome-menu')).toBeVisible()
  await expect(page.locator('.welcome-tour')).toContainText('作品导览')
  // Placeholders are visual only: clicking one must not dismiss the cover.
  await page.locator('.welcome-location').click()
  await expect(page.locator('#welcome-overlay')).toBeVisible()
})

test('the animated white stork is served as a gif', async ({ page }) => {
  await openCover(page)
  const stork = page.locator('.welcome-stork-flight')
  await expect(stork).toHaveAttribute('src', /white-stork-flight\.gif$/)
  await expect.poll(() => stork.evaluate((image) => image.naturalWidth)).toBeGreaterThan(0)
})

test('clicking enter releases the shell and focuses the first view control', async ({ page }) => {
  await openCover(page)
  await expect(page.locator('.shell')).toHaveAttribute('inert', '')
  await expect(page.locator('.shell')).toHaveAttribute('aria-hidden', 'true')
  await page.locator('#welcome-enter').click()
  await released(page)
})

test('Escape and Enter on the focused cover both enter the platform', async ({ page }) => {
  await openCover(page)
  await page.locator('#welcome-overlay').focus()
  await page.keyboard.press('Escape')
  await released(page)

  await openCover(page)
  await page.locator('#welcome-overlay').focus()
  await page.keyboard.press('Enter')
  await released(page)
})

test('reduced motion shows the complete static cover immediately', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openCover(page)
  await expect(page.locator('#welcome-overlay')).toHaveClass(/is-static/)
  await expect(page.locator('.welcome-title-brand')).toBeVisible()
  await expect(page.locator('.welcome-stork-primary')).toBeVisible()
  await page.locator('#welcome-enter').click()
  await released(page)
})

test('a missing cover map still leaves the entrance available', async ({ page }) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/assets/cover/river-landscape.svg', (route) => route.abort())
  await openCover(page)
  await page.locator('#welcome-enter').click()
  await released(page)
  expect(errors).toEqual([])
})

test('entering before the map resolves completes without waiting indefinitely', async ({ page }) => {
  let releaseMap
  const gate = new Promise((resolve) => { releaseMap = resolve })
  await page.route('**/data/terrain-context.png', async (route) => {
    await gate
    await route.continue().catch(() => {})
  })
  await openCover(page, { reducedMotion: false })
  await page.locator('#welcome-enter').click()
  await expect(page.locator('#welcome-overlay')).toBeHidden({ timeout: 5000 })
  await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'complete')
  await expect(page.locator('.shell')).not.toHaveAttribute('inert', '')
  releaseMap()
})
