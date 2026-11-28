import { test, expect } from '@playwright/test'
import { stubRemoteFonts } from './support/offline-fonts.js'

test.use({
  launchOptions: {
    executablePath: `${process.env.LOCALAPPDATA}/ms-playwright/chromium-1234/chrome-win64/chrome.exe`,
  },
})

test.setTimeout(90000)
test.beforeEach(async ({ page }) => { await stubRemoteFonts(page) })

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
  const guide = page.locator('#habitat-guide')
  if (await guide.getAttribute('aria-hidden') === 'false') await page.locator('#habitat-guide-skip').click()
}

const installAmapMock = async (page) => {
  await page.addInitScript(() => {
    const instances = []
    const imageLayers = []
    const buildingLayers = []
    class FakeMap {
      constructor(container, options) { this.container = container; this.options = options; this.status = {}; this.layers = []; this.destroyed = false; this.zoom = options.zoom; this.center = options.center; this.pitch = options.pitch; this.rotation = options.rotation; instances.push(this) }
      add(layer) { this.layers.push(layer); layer.map = this }
      remove(layers) { this.layers = this.layers.filter((layer) => !layers.includes(layer)); layers.forEach((layer) => { layer.map = null }) }
      resize() {}
      setStatus(status) { this.status = { ...this.status, ...status } }
      setZoomAndCenter(zoom, center) { this.zoom = zoom; this.center = center }
      setCenter(center) { this.center = center }
      setZoom(zoom) { this.zoom = zoom }
      getZoom() { return this.zoom }
      setZooms(zooms) { this.zooms = zooms }
      setPitch(pitch) { this.pitch = pitch }
      getPitch() { return this.pitch }
      setRotation(rotation) { this.rotation = rotation }
      getRotation() { return this.rotation }
      setLimitBounds(bounds) { this.limitBounds = bounds }
      clearLimitBounds() { this.limitBounds = null }
      destroy() { this.destroyed = true }
    }
    class FakeMarker {
      constructor(options) { this.options = options }
      setMap(map) { this.map = map }
    }
    class FakeImageLayer {
      constructor(options) { this.options = { ...options }; this.visible = true; this.destroyed = false; imageLayers.push(this) }
      setImageUrl(url) { this.options.url = url }
      setBounds(bounds) { this.options.bounds = bounds }
      setOpacity(opacity) { this.options.opacity = opacity }
      show() { this.visible = true }
      hide() { this.visible = false }
      destroy() { this.destroyed = true }
    }
    class FakeBuildings {
      constructor(options) { this.options = { ...options }; this.visible = true; this.destroyed = false; buildingLayers.push(this) }
      setStyle(style) { this.style = style }
      show() { this.visible = true }
      hide() { this.visible = false }
      destroy() { this.destroyed = true }
    }
    class FakeBounds {
      constructor(southWest, northEast) { this.southWest = southWest; this.northEast = northEast }
    }
    class FakePixel { constructor(x, y) { this.x = x; this.y = y } }
    const config = {}
    const AMap = {
      Map: FakeMap,
      Marker: FakeMarker,
      ImageLayer: FakeImageLayer,
      Buildings: FakeBuildings,
      Bounds: FakeBounds,
      Pixel: FakePixel,
      getConfig: () => config,
      convertFrom: ([longitude, latitude], type, callback) => callback('complete', {
        info: 'ok',
        locations: [{ getLng: () => longitude + 0.004, getLat: () => latitude + 0.002 }],
      }),
    }
    window.__amapHabitatInstances = instances
    window.__amapHabitatImageLayers = imageLayers
    window.__amapHabitatBuildings = buildingLayers
    window.AMapLoader = { load: async () => AMap }
  })
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]) {
  test(`habitat roles, close-up, and bird drill-down at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    const consoleErrors = []
    page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    page.on('pageerror', (error) => consoleErrors.push(error.message))
    await installAmapMock(page)
    await page.setViewportSize(viewport)
    await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' })
    await enterMap(page)
    await enterHabitatView(page)

    const openWetland = async (id) => {
      const button = page.locator(`.wetland-${id} .wetland-button`)
      await button.focus()
      await page.keyboard.press('Enter')
    }
    await openWetland('w16')
    const detail = page.locator('#detail-panel')
    await expect(detail).toBeVisible()
    await expect.poll(() => page.evaluate(() => window.__mapApp.state.habitatQualitySiteId)).toBe('w16')
    const transitionBirds = page.locator('#habitat-bird-transition .habitat-transition-bird')
    await expect.poll(() => transitionBirds.count()).toBeGreaterThan(0)
    const qualityCloseup = detail.locator('[data-quality-closeup]')
    await expect(qualityCloseup).toBeVisible()
    expect(await transitionBirds.count()).toBeLessThanOrEqual(5)
    await expect.poll(
      () => transitionBirds.first().evaluate((element) => Number(getComputedStyle(element).opacity)),
      { timeout: 10000 },
    ).toBeGreaterThan(0.05)
    const transitionFrame = await transitionBirds.first().evaluate((element) => {
      const rect = element.getBoundingClientRect()
      const style = getComputedStyle(element)
      return {
        bottom: rect.bottom,
        left: rect.left,
        opacity: Number(style.opacity),
        right: rect.right,
        top: rect.top,
        transform: style.transform,
      }
    })
    expect(transitionFrame.opacity).toBeGreaterThan(0.05)
    expect(transitionFrame.transform).not.toBe('none')
    expect(transitionFrame.right).toBeGreaterThan(0)
    expect(transitionFrame.left).toBeLessThan(viewport.width)
    expect(transitionFrame.bottom).toBeGreaterThan(0)
    expect(transitionFrame.top).toBeLessThan(viewport.height)
    await qualityCloseup.click()
    await expect(page.locator('#amap-habitat-map')).toHaveAttribute('data-closeup-wetland-id', 'w16', { timeout: 25000 })
    await expect(detail.locator('.habitat-bird-section > header')).toContainText('在这里的鸟')
    await expect(detail.locator('.habitat-role-summary')).toContainText('繁殖')
    await expect(detail.locator('.habitat-role-summary')).toContainText('越冬')
    const swan = detail.locator('.habitat-bird-row[data-habitat-bird="YR-C012"]')
    await expect(swan).toContainText('大天鹅')
    await expect(swan).toContainText('越冬')
    await expect(swan).toContainText('9月至次年4月')
    await expect(detail).not.toContainText(/人工审定|边界状态|数据版本|暂无资料|待补充/)
    await expect.poll(() => page.evaluate(() => window.__mapApp.state.habitatCloseupActive)).toBe(true)
    await expect(page.locator('.map-stage')).toHaveClass(/habitat-closeup-mode/)
    await expect(page.locator('#exit-habitat-closeup')).toBeVisible()
    await expect(page.locator('#habitat-closeup-legend')).toBeVisible()
    await expect(page.locator('#habitat-closeup-legend')).not.toContainText('地形晕渲')
    await expect(page.locator('#habitat-closeup-legend')).toContainText('3D 楼块')
    await expect(page.locator('#habitat-closeup-legend')).not.toContainText('放大后显示')
    expect(await page.evaluate(() => window.__amapHabitatInstances.length)).toBe(1)
    expect(await page.evaluate(() => window.__amapHabitatImageLayers.length)).toBe(1)
    expect(await page.evaluate(() => window.__amapHabitatBuildings.length)).toBe(1)
    expect(await page.evaluate(() => window.__amapHabitatImageLayers[0].options.url)).toBe('/data/habitat-closeups/w16.png')
    expect(await page.evaluate(() => window.__amapHabitatBuildings[0].options.zooms)).toEqual([15, 20])
    expect(await page.evaluate(() => window.__amapHabitatBuildings[0].style.areas[0])).toMatchObject({ color1: '#e8e3d4', color2: '#3d7a80' })
    await expect(page.locator('#amap-habitat-map')).toHaveAttribute('data-cover-zoom', /\d+\.\d{2}/)
    await expect(page.locator('#amap-habitat-map')).toHaveAttribute('data-actual-zoom', /\d+\.\d{2}/)
    const closeupZooms = await page.locator('#amap-habitat-map').evaluate((element) => ({
      actual: Number(element.dataset.actualZoom),
      cover: Number(element.dataset.coverZoom),
    }))
    expect(Math.abs(closeupZooms.actual - closeupZooms.cover)).toBeLessThan(.02)
    expect(await page.evaluate(() => window.__amapHabitatInstances[0].status.zoomEnable)).toBe(true)

    await expect(swan).toBeEnabled({ timeout: 10000 })
    await swan.click()
    await expect.poll(() => page.evaluate(() => window.__mapApp.state.view)).toBe('bird')
    await expect(page.locator('#bird-detail-panel')).toContainText('大天鹅')
    await expect(page.locator('#sidebar-breadcrumb-label')).toContainText('青海湖')
    await page.locator('#expand-views').click()
    await expect.poll(() => page.evaluate(() => window.__mapApp.state.selectedWetland)).toBe('w16')
    await expect(page.locator('#detail-panel')).toContainText('青海湖')
    expect(await page.evaluate(() => window.__amapHabitatInstances.length)).toBe(1)

    await expect.poll(() => page.evaluate(() => window.__mapApp.state.habitatQualitySiteId)).toBe('w16')
    await expect.poll(() => page.evaluate(() => window.__mapApp.state.habitatCloseupActive)).toBe(false)
    await expect(page.locator('.map-stage')).toHaveClass(/habitat-quality-mode/)

    await page.waitForTimeout(900)
    await page.locator('.wetland-w19 .wetland-button').evaluate((button) => button.click())
    await expect.poll(() => page.evaluate(() => window.__mapApp.state.selectedWetland)).toBe('w19')
    await expect.poll(() => page.evaluate(() => window.__mapApp.state.habitatCloseupWetlandId)).toBe('w19')
    await expect(page.locator('#amap-habitat-map')).toHaveAttribute('data-closeup-wetland-id', 'w19')
    expect(await page.evaluate(() => window.__amapHabitatInstances.length)).toBe(1)
    expect(await page.evaluate(() => window.__amapHabitatImageLayers.length)).toBe(1)
    expect(await page.evaluate(() => window.__amapHabitatBuildings.length)).toBe(1)
    expect(await page.evaluate(() => window.__amapHabitatImageLayers[0].options.url)).toBe('/data/habitat-closeups/w19.png')
    await page.locator('#exit-habitat-closeup').click()
    await expect.poll(() => page.evaluate(() => window.__mapApp.state.habitatCloseupActive)).toBe(false)

    await page.locator('.wetland-w06 .wetland-button').evaluate((button) => button.click())
    await expect.poll(() => page.evaluate(() => window.__mapApp.state.selectedWetland)).toBe('w06')
    await expect(detail.locator('.habitat-bird-section > header')).toContainText('在这里的鸟')
    await expect(detail.locator('.habitat-role-badge')).toHaveCount(0)
    await expect(detail).not.toContainText(/暂无资料|待补充/)
    await expect.poll(() => page.evaluate(() => window.__mapApp.state.habitatCloseupActive)).toBe(false)
    expect(await page.evaluate(() => window.__amapHabitatInstances.length)).toBe(1)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(1)
    expect(consoleErrors).toEqual([])
  })
}

test('a non-featured habitat never initializes AMap close-up resources', async ({ page }) => {
  await installAmapMock(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' })
  await enterMap(page)
  await enterHabitatView(page)
  const w01Button = page.locator('.wetland-w01 .wetland-button')
  await w01Button.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#detail-panel')).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.__mapApp.state.habitatCloseupActive)).toBe(false)
  expect(await page.evaluate(() => window.__amapHabitatInstances.length)).toBe(0)
  expect(await page.evaluate(() => window.__amapHabitatImageLayers.length)).toBe(0)
  expect(await page.evaluate(() => window.__amapHabitatBuildings.length)).toBe(0)
})

test('close-up manifest contains only the five branded habitats', async ({ page }) => {
  const response = await page.request.get('http://127.0.0.1:4173/data/habitat-closeups.json')
  expect(response.ok()).toBe(true)
  const manifest = await response.json()
  expect(manifest.items.map((item) => item.wetlandId)).toEqual(['w09', 'w13', 'w15', 'w16', 'w19'])
  expect(manifest.items.filter((item) => item.realBoundary).map((item) => item.wetlandId)).toEqual(['w16', 'w19'])
  expect(manifest.version).toBe('habitat-closeups-v2')
  expect(manifest.items.every((item) => item.cameraMode === 'viewport-cover' && item.coverageScale >= 2.15)).toBe(true)
})

test('AMap failure keeps the Leaflet habitat view usable', async ({ page }) => {
  await page.addInitScript(() => { window.AMapLoader = { load: async () => { throw new Error('offline') } } })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' })
  await enterMap(page)
  await enterHabitatView(page)
  await page.locator('.wetland-w19 .wetland-button').click()
  await expect(page.locator('#detail-panel')).toContainText('红碱淖')
  await expect(page.locator('#detail-panel')).toContainText('遗鸥')
  await expect(page.locator('#map')).toBeVisible()
  await expect(page.locator('.map-stage')).not.toHaveClass(/habitat-closeup-mode/)
  await expect(page.locator('#detail-panel')).not.toContainText(/高德.*失败|鉴权|超时/)
})
