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

const baseLegendLabels = [
  '城市',
  '河流水系',
  '湖泊',
  '河流水面',
  '沼泽湿地',
  '水库/坑塘',
  '青藏高原',
  '黄土高原',
  '宁夏平原',
  '河套平原',
  '黄河三角洲',
]
const homeLegendLabels = ['城市', '河流水系', ...baseLegendLabels.slice(6)]

const legendLabels = (page) => page.locator('#map-legend-list .legend-item-label').allTextContents()

test('desktop legend follows point-line-area order and view state', async ({ page }) => {
  const consoleErrors = []
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
  page.on('pageerror', (error) => consoleErrors.push(error.message))

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' })
  const welcomeOverlay = page.locator('#welcome-overlay')
  if (await welcomeOverlay.isVisible()) {
    await page.locator('#welcome-enter').click()
    await expect(welcomeOverlay).toBeHidden()
  }
  await expect(page.locator('#map-legend-title')).toHaveText('图例 · 全流域')
  await expect.poll(() => legendLabels(page)).toEqual(homeLegendLabels)
  await expect(page.locator('#map-legend-list .legend-lake-count')).toHaveCount(0)
  await expect(page.locator('#map-legend .legend-desktop-content details')).toHaveCount(0)
  await expect(page.locator('#map-legend-list')).not.toContainText('黄河流域边界')
  await expect(page.locator('#map-legend-list')).not.toContainText('省会与城市')
  expect(await page.locator('#map-legend-list [data-geometry]').evaluateAll((items) => items.map((item) => item.dataset.geometry))).toEqual([
    'point', 'line',
    'area', 'area', 'area', 'area', 'area',
  ])
  const layout = await page.locator('#map-legend-list').evaluate((list) => {
    const byLabel = (label) => {
      const item = [...list.querySelectorAll('.legend-ordered-item')].find((candidate) => candidate.querySelector('.legend-item-label')?.textContent === label)
      const rect = item.getBoundingClientRect()
      return { left: rect.left, right: rect.right, top: rect.top, width: rect.width }
    }
    return {
      listWidth: list.getBoundingClientRect().width,
      city: byLabel('城市'),
      qinghaiTibet: byLabel('青藏高原'),
      loess: byLabel('黄土高原'),
      ningxia: byLabel('宁夏平原'),
      hetao: byLabel('河套平原'),
      delta: byLabel('黄河三角洲'),
      overflowX: list.scrollWidth - list.clientWidth,
    }
  })
  expect(layout.city.width).toBeGreaterThan(layout.listWidth * 0.9)
  for (const pair of [[layout.qinghaiTibet, layout.loess], [layout.ningxia, layout.hetao]]) {
    expect(Math.abs(pair[0].top - pair[1].top)).toBeLessThanOrEqual(1)
    expect(pair[0].left).toBeLessThan(pair[1].left)
  }
  expect(layout.delta.left).toBeCloseTo(layout.qinghaiTibet.left, 0)
  expect(layout.qinghaiTibet.width).toBeLessThan(layout.listWidth * 0.55)
  expect(layout.overflowX).toBeLessThanOrEqual(1)
  await page.screenshot({ path: '.playwright-mcp/map-legend-home-1440.png' })

  await page.locator('.view-button[data-view="bird"]').click()
  await expect(page.locator('#map-legend-title')).toHaveText('图例 · 候鸟')
  await expect.poll(() => legendLabels(page)).toEqual(['城市', '生境', ...baseLegendLabels.slice(1)])
  await expect(page.locator('#map-legend-list .legend-item-label', { hasText: '生境' })).toHaveCount(1)
  await expect(page.locator('#map-legend-list')).not.toContainText('候鸟关联路径')

  await page.locator('.bird-card').filter({ hasText: /(?:[2-9]|\d{2,}) 个节点/ }).first().click()
  await expect(page.locator('#map-legend-list')).toContainText('候鸟关联路径')
  await expect(page.locator('#map-legend-list .legend-item-label', { hasText: '生境' })).toHaveCount(1)
  await page.screenshot({ path: '.playwright-mcp/map-legend-bird-selected-1440.png' })

  await page.locator('#expand-views').click()
  await page.locator('.view-button[data-view="wetland"]').click()
  await expect(page.locator('#map-legend-title')).toHaveText('图例 · 生境')
  await expect.poll(() => legendLabels(page)).toEqual(['城市', '生境', ...baseLegendLabels.slice(1)])
  await expect(page.locator('#map-legend-list .legend-item-label', { hasText: '生境' })).toHaveCount(1)
  await expect(page.locator('#map-legend-list')).not.toContainText('候鸟关联路径')

  await page.locator('#expand-views').click()
  await page.locator('.view-button[data-view="solar"]').click()
  await expect(page.locator('#map-legend')).toBeHidden()
  await page.locator('#toggle-map-layers').click()
  await page.locator('#toggle-base-legend').click()
  await expect(page.locator('#map-legend')).toBeVisible()
  await expect(page.locator('#map-legend-title')).toHaveText('图例 · 底图')
  await expect.poll(() => legendLabels(page)).toEqual(baseLegendLabels)
  await expect(page.locator('#map-legend-list')).not.toContainText('生境')

  await page.setViewportSize({ width: 1600, height: 900 })
  await page.screenshot({ path: '.playwright-mcp/map-legend-solar-1600.png' })
  const geometry = await page.locator('#map-legend').evaluate((legend) => {
    const rect = legend.getBoundingClientRect()
    return {
      overflowX: legend.scrollWidth - legend.clientWidth,
      overflowY: legend.scrollHeight - legend.clientHeight,
      insideViewport: rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
    }
  })
  expect(geometry.overflowX).toBeLessThanOrEqual(1)
  expect(geometry.overflowY).toBeLessThanOrEqual(1)
  expect(geometry.insideViewport).toBe(true)
  expect(consoleErrors).toEqual([])
})
test('collapsed legend stays compact and compass keeps its full needle', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' })
  const welcomeOverlay = page.locator('#welcome-overlay')
  if (await welcomeOverlay.isVisible()) {
    await page.locator('#welcome-enter').click()
    await expect(welcomeOverlay).toBeHidden()
  }

  const toggle = page.locator('#toggle-legend')
  if (await toggle.getAttribute('aria-expanded') === 'true') await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(toggle).toHaveAttribute('aria-label', '展开图例')

  const collapsed = await page.locator('#map-legend').evaluate((legend) => {
    const rect = legend.getBoundingClientRect()
    const toggleRect = legend.querySelector('#toggle-legend').getBoundingClientRect()
    return {
      width: rect.width,
      height: rect.height,
      overflowX: legend.scrollWidth - legend.clientWidth,
      overflowY: legend.scrollHeight - legend.clientHeight,
      toggleInside: toggleRect.top >= rect.top && toggleRect.bottom <= rect.bottom,
      toggleText: legend.querySelector('#toggle-legend').innerText.trim(),
      contentDisplay: getComputedStyle(legend.querySelector('#legend-content')).display,
    }
  })
  expect(collapsed.width).toBeLessThanOrEqual(80)
  expect(collapsed.height).toBeLessThanOrEqual(32)
  expect(collapsed.overflowX).toBeLessThanOrEqual(1)
  expect(collapsed.overflowY).toBeLessThanOrEqual(1)
  expect(collapsed.toggleInside).toBe(true)
  expect(collapsed.toggleText).toBe('+')
  expect(collapsed.contentDisplay).toBe('none')

  const compass = await page.locator('.map-compass').evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return {
      width: rect.width,
      height: rect.height,
      radius: getComputedStyle(element).borderRadius,
      axis: getComputedStyle(element.querySelector('.map-compass-axis')).display,
      south: getComputedStyle(element.querySelector('.map-compass-south')).display,
      needleVisible: element.querySelector('.map-compass-needle').getBoundingClientRect().height > 40,
    }
  })
  expect(compass.width).toBeGreaterThanOrEqual(44)
  expect(compass.height).toBeGreaterThanOrEqual(78)
  expect(compass.radius).toBe('0px')
  expect(compass.axis).toBe('block')
  expect(compass.south).toBe('block')
  expect(compass.needleVisible).toBe(true)
})

