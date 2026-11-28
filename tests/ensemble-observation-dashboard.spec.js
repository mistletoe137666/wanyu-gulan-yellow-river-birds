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

const selectedFlightSnapshot = (page) => page.evaluate(() => {
  const selected = [...document.querySelectorAll('.ensemble-flight-bird-wrap')]
    .find((item) => item.querySelector('.ensemble-flight-bird.is-observed'))
  const ribbon = [...document.querySelectorAll('.ensemble-flight-arrow')]
    .find((item) => Number(getComputedStyle(item).fillOpacity) > .2)
  const rect = selected?.getBoundingClientRect()
  return {
    x: rect?.x,
    y: rect?.y,
    ribbon: ribbon?.getAttribute('d'),
  }
})

test('desktop group migration freezes on observation and exposes all basin birds in the control desk', async ({ page }) => {
  const errors = []
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('pageerror', (error) => errors.push(error.message))

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' })
  if (await page.locator('#welcome-overlay').isVisible()) await page.locator('#welcome-enter').click()
  await page.locator('.view-button[data-view="solar"]').click()
  await expect(page.locator('.ensemble-selection-note')).toHaveCount(0)
  await expect(page.locator('#ensemble-route-count')).toContainText('48 种')
  await expect(page.locator('#ensemble-route-count')).toContainText('96 条')
  await expect(page.locator('.ensemble-season-route')).toHaveCount(0)
  await expect(page.locator('.ensemble-point-trail')).toHaveCount(0)
  const legendGap = await page.evaluate(() => {
    const legend = document.querySelector('#ensemble-state-legend').getBoundingClientRect()
    const sidebar = document.querySelector('.sidebar').getBoundingClientRect()
    return Math.round(legend.left - sidebar.right)
  })
  expect(legendGap).toBeGreaterThanOrEqual(8)
  expect(legendGap).toBeLessThanOrEqual(32)

  await setTerm(page, 2)
  await page.waitForTimeout(80)
  await page.locator('#next-term').click()
  await expect(page.locator('#ensemble-term-notice')).toHaveClass(/is-active/)
  await expect(page.locator('#ensemble-term-notice')).toContainText('春分')
  await expect(page.locator('#ensemble-term-notice-cue')).toHaveCount(0)
  await expect(page.locator('#ensemble-term-notice-status')).toHaveCount(0)
  await expect(page.locator('#ensemble-term-notice-meta')).toHaveText('03 月 20 日 · 农历二月初二')
  await expect(page.locator('#ensemble-term-notice')).not.toContainText('迁徙事件')
  const centeredTerm = await page.locator('#ensemble-term-notice').evaluate((notice) => {
    const noticeRect = notice.getBoundingClientRect()
    const nameRect = notice.querySelector('#ensemble-term-notice-name').getBoundingClientRect()
    return Math.abs((noticeRect.left + noticeRect.width / 2) - (nameRect.left + nameRect.width / 2))
  })
  expect(centeredTerm).toBeLessThan(1)
  await expect(page.locator('#ensemble-term-notice')).toHaveAttribute('aria-hidden', 'false')
  await expect.poll(() => page.locator('.ensemble-flight-bird-wrap').evaluateAll((items) => items
    .filter((item) => Number(getComputedStyle(item).opacity) > .1).length), { timeout: 3500 }).toBe(6)
  await page.waitForTimeout(180)
  const movingBird = page.locator('.ensemble-flight-bird-visual.is-moving').first()
  await expect(movingBird).toBeVisible()
  await expect(movingBird.locator('.ensemble-flight-bird-animated')).toHaveAttribute('src', /\/assets\/birds\/migration-gif\/YR-C\d{3}\.gif/)
  await expect(movingBird.locator('.ensemble-flight-bird-animated')).toBeVisible()
  await expect(movingBird.locator('.ensemble-flight-bird-static')).toBeHidden()
  const interfaceCollisions = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.ensemble-flight-bird-wrap')]
      .filter((item) => Number(getComputedStyle(item).opacity) > .1)
      .map((item) => item.querySelector('.ensemble-flight-copy')?.getBoundingClientRect())
      .filter(Boolean)
    const obstacles = [...document.querySelectorAll('.map-overlay-title, .map-tools, .map-compass, .scale-note, #ensemble-state-legend.visible, #ensemble-term-notice.is-active')]
      .filter((item) => {
        const style = getComputedStyle(item)
        return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || 1) > .04
      })
      .map((item) => item.getBoundingClientRect())
    return cards.flatMap((card, cardIndex) => obstacles.flatMap((obstacle, obstacleIndex) => {
      const width = Math.max(0, Math.min(card.right, obstacle.right) - Math.max(card.left, obstacle.left))
      const height = Math.max(0, Math.min(card.bottom, obstacle.bottom) - Math.max(card.top, obstacle.top))
      return width * height > 1 ? [{ cardIndex, obstacleIndex, area: width * height }] : []
    }))
  })
  expect(interfaceCollisions).toEqual([])

  await page.evaluate(() => {
    const visible = [...document.querySelectorAll('.ensemble-flight-bird-wrap')]
      .find((item) => Number(getComputedStyle(item).opacity) > .1)
    visible?.querySelector('.ensemble-flight-bird')?.click()
  })
  await expect.poll(() => page.evaluate(() => ({
    paused: window.__mapApp.state.ensembleMotionPaused,
    playing: window.__mapApp.state.playing,
    focus: window.__mapApp.state.ensembleFocusBirdId,
  }))).toEqual({ paused: true, playing: false, focus: expect.any(String) })
  await expect(page.locator('#play-term')).toContainText('继续迁徙')
  await expect(page.locator('.ensemble-flight-bird-visual.is-moving')).toHaveCount(0)
  const pausedBird = page.locator('.ensemble-flight-bird.is-observed .ensemble-flight-bird-visual')
  await expect(pausedBird.locator('.ensemble-flight-bird-static')).toBeVisible()
  await expect(pausedBird.locator('.ensemble-flight-bird-animated')).toBeHidden()
  await expect(page.locator('#ensemble-roster .ensemble-bird-row.active')).toHaveCount(1)
  await expect(page.locator('#ensemble-roster .ensemble-bird-row.active')).toHaveClass(/attention/)

  const frozen = await selectedFlightSnapshot(page)
  await page.waitForTimeout(600)
  const stillFrozen = await selectedFlightSnapshot(page)
  expect(Math.hypot(stillFrozen.x - frozen.x, stillFrozen.y - frozen.y)).toBeLessThan(.5)
  expect(stillFrozen.ribbon).toBe(frozen.ribbon)

  await page.locator('#play-term').click()
  await expect.poll(() => page.evaluate(() => ({
    paused: window.__mapApp.state.ensembleMotionPaused,
    playing: window.__mapApp.state.playing,
  }))).toEqual({ paused: false, playing: true })
  await expect(page.locator('.ensemble-flight-bird.is-observed .ensemble-flight-bird-visual')).toHaveClass(/is-moving/)
  await expect(page.locator('.ensemble-flight-bird.is-observed .ensemble-flight-bird-animated')).toBeVisible()
  await page.waitForTimeout(320)
  const resumed = await selectedFlightSnapshot(page)
  expect(Math.hypot(resumed.x - stillFrozen.x, resumed.y - stillFrozen.y)).toBeGreaterThan(1)

  // 总台按当前节气做全量核对：先固定到春分并暂停节律，避免读取清单时自动跳节气。
  await setTerm(page, 3)
  await page.waitForTimeout(150)
  if (await page.evaluate(() => window.__mapApp.state.playing)) await page.locator('#play-term').click()
  await expect.poll(() => page.evaluate(() => window.__mapApp.state.playing)).toBe(false)
  const mapZoomBeforeDashboard = await page.evaluate(() => window.__mapApp.map.getZoom())

  await page.locator('#open-ensemble-dashboard').click()
  await expect(page.locator('.shell')).toHaveClass(/ensemble-dashboard-open/)
  await expect(page.locator('.ensemble-dashboard-head')).toContainText('52 种流域鸟类总台')
  // 总台把地图缩到黄河流域全景，同时保留侧栏右侧的可视区域。
  await expect.poll(() => page.evaluate(() => window.__mapApp.map.getZoom())).toBeLessThan(mapZoomBeforeDashboard)
  const dashboardMapView = await page.evaluate(() => {
    const map = window.__mapApp.map
    const bounds = map.getBounds()
    return {
      basinVisible: bounds.getSouth() <= 32.15 && bounds.getWest() <= 95.75 && bounds.getNorth() >= 41.95 && bounds.getEast() >= 119.25,
      viewWidth: bounds.getEast() - bounds.getWest(),
      basinWidth: 23.5,
    }
  })
  expect(dashboardMapView.basinVisible).toBe(true)
  expect(dashboardMapView.viewWidth).toBeGreaterThan(dashboardMapView.basinWidth)
  // 总台同时纳入 48 种迁徙鸟与 4 种全年留居鸟；春分共 50 种在流域内。
  await expect(page.locator('#ensemble-dashboard-summary')).toContainText('流域内 50 种全部列出')
  await expect(page.locator('#ensemble-dashboard-summary')).toContainText('留居 4')
  await expect(page.locator('#ensemble-roster [data-ensemble-bird]')).toHaveCount(52)
  await expect(page.locator('#ensemble-roster .dashboard-group')).toHaveCount(4)
  await expect(page.locator('#ensemble-roster .dashboard-group.dashboard-resident')).toContainText('留居')
  const outsideGroup = page.locator('#ensemble-roster .dashboard-outside-group')
  await expect(outsideGroup).toHaveCount(1)
  await expect(outsideGroup).not.toHaveAttribute('open', '')
  await expect(page.locator('#ensemble-route-count')).toContainText('2 条代表性路线')
  const routeLayerCounts = await page.evaluate(() => ({
    spring: document.querySelectorAll('.ensemble-season-route.season-spring').length,
    autumn: document.querySelectorAll('.ensemble-season-route.season-autumn').length,
  }))
  expect(routeLayerCounts).toEqual({ spring: 1, autumn: 1 })
  const dashboardCards = await page.locator('#ensemble-roster .dashboard-group [data-ensemble-bird]').evaluateAll((cards) => cards.map((card) => ({
    title: card.getAttribute('title') || '',
    name: card.querySelector('strong')?.textContent?.trim() || '',
    thumb: Boolean(card.querySelector('img')),
  })))
  expect(dashboardCards).toHaveLength(50)
  expect(dashboardCards.every(({ title, name, thumb }) => name && thumb && title.includes('来源') && title.includes('去往'))).toBe(true)
  const dashboardLayout = await page.locator('#ensemble-roster').evaluate((roster) => {
    const rosterRect = roster.getBoundingClientRect()
    const lastGroup = [...roster.querySelectorAll('.dashboard-group')].at(-1)
    const lastRowRect = lastGroup?.querySelector('[data-ensemble-bird]:last-child')?.getBoundingClientRect()
    return {
      columns: getComputedStyle(roster.querySelector('.ensemble-role-list')).gridTemplateColumns.split(' ').length,
      scrollTop: roster.scrollTop,
      scrollable: roster.scrollHeight > roster.clientHeight + 1,
      lastRowInside: Boolean(lastRowRect && lastRowRect.bottom <= rosterRect.bottom + 1),
      outsideAfterGroups: roster.lastElementChild === roster.querySelector('.dashboard-outside-group'),
    }
  })
  expect(dashboardLayout.columns).toBe(3)
  expect(dashboardLayout.scrollTop).toBe(0)
  expect(dashboardLayout.scrollable).toBe(false)
  expect(dashboardLayout.lastRowInside).toBe(true)
  expect(dashboardLayout.outsideAfterGroups).toBe(true)
  await expect(page.locator('#ensemble-focus.visible')).toBeVisible()
  await page.locator('#clear-ensemble-focus').click()
  await expect(page.locator('#ensemble-focus')).not.toHaveClass(/visible/)
  await expect(page.locator('.ensemble-season-route')).toHaveCount(0)
  await expect(page.locator('.ensemble-point-trail')).toHaveCount(0)
  const dashboardBird = page.locator('#ensemble-roster .dashboard-group.dashboard-arrival [data-ensemble-bird]').first()
  const dashboardBirdName = await dashboardBird.locator('strong').textContent()
  const dashboardBirdId = await dashboardBird.getAttribute('data-ensemble-bird')
  await dashboardBird.click()
  await expect(page.locator('#ensemble-focus.visible')).toBeVisible()
  await expect(page.locator('#ensemble-focus')).toContainText(dashboardBirdName)
  await expect.poll(() => page.evaluate(() => window.__mapApp.state.ensembleFocusBirdId)).toBe(dashboardBirdId)
  const focusedRouteLayers = await page.evaluate(() => {
    const paths = [...document.querySelectorAll('.ensemble-season-route')]
    return {
      spring: document.querySelectorAll('.ensemble-season-route.season-spring').length,
      autumn: document.querySelectorAll('.ensemble-season-route.season-autumn').length,
      opacities: paths.map((path) => Number(getComputedStyle(path).strokeOpacity)),
    }
  })
  expect(focusedRouteLayers.spring).toBe(1)
  expect(focusedRouteLayers.autumn).toBe(1)
  expect(focusedRouteLayers.opacities.every((opacity) => opacity > .8)).toBe(true)
  expect(await page.locator('.ensemble-season-route-node').count()).toBeGreaterThan(0)
  await page.locator('#clear-ensemble-focus').click()
  await expect(page.locator('#ensemble-focus')).not.toHaveClass(/visible/)
  await expect(page.locator('.ensemble-season-route')).toHaveCount(0)
  await expect(page.locator('.ensemble-season-route-node')).toHaveCount(0)
  await expect(page.locator('.ensemble-point-trail')).toHaveCount(0)
  await expect(page.locator('#ensemble-state-legend')).toContainText('迁徙路径')
  await expect(page.locator('#ensemble-state-legend')).toContainText('当前鸟位')
  await expect(page.locator('#ensemble-state-legend')).toContainText('不等同于单只个体 GPS 追踪航迹')

  await page.locator('#close-ensemble-dashboard').click()
  await expect(page.locator('.shell')).not.toHaveClass(/ensemble-dashboard-open/)
  await page.locator('#expand-views').click()
  await page.waitForTimeout(500)
  expect(await page.locator('.ensemble-season-route').count()).toBe(0)
  expect(await page.locator('.ensemble-season-route-node').count()).toBe(0)
  expect(await page.locator('.ensemble-flight-bird-wrap').count()).toBe(0)
  expect(errors).toEqual([])
})
