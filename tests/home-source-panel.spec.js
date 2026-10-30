import { test, expect } from '@playwright/test'

test.use({
  launchOptions: {
    executablePath: `${process.env.LOCALAPPDATA}/ms-playwright/chromium-1234/chrome-win64/chrome.exe`,
  },
})

test.setTimeout(90000)

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]) {
  test(`home source panel and view reset at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    const consoleErrors = []
    const failedRequests = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    page.on('pageerror', (error) => consoleErrors.push(error.message))
    page.on('requestfailed', (request) => {
      const failure = request.failure()?.errorText || 'failed'
      if (failure === 'net::ERR_ABORTED' && request.url().endsWith('/videos/migration-growth.mp4')) return
      failedRequests.push(`${request.method()} ${request.url()} · ${failure}`)
    })
    page.on('response', (response) => {
      if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`)
    })

    await page.setViewportSize(viewport)
    await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' })
    const welcomeOverlay = page.locator('#welcome-overlay')
    if (await welcomeOverlay.isVisible()) {
      await page.locator('#welcome-enter').click()
      await expect(welcomeOverlay).toBeHidden()
    }
    await expect(page.locator('#map-source-groups .map-source-group')).toHaveCount(3)
    await expect(page.locator('#map-source-groups .map-source-group > summary strong')).toHaveText(['基础数据', '水体数据', '候鸟与迁徙数据'])

    await expect.poll(() => page.evaluate(() => window.__mapApp?.state?.view)).toBe('home')
    await expect(page.locator('.view-button.active')).toHaveCount(0)
    await expect(page.locator('#map-source-panel')).toBeVisible()
    await expect(page.locator('#map-mode-chip')).toHaveText('全流域总览')
    const expectedSourceCount = await page.evaluate(() => fetch('/data/source-ledger.json').then((response) => response.json()).then((data) => data.display.groups.reduce((total, group) => total + group.items.length, 0)))
    await expect(page.locator('#map-source-groups .map-source-item')).toHaveCount(expectedSourceCount)
    await expect(page.locator('#map-source-groups a').first()).toHaveAttribute('target', '_blank')
    await expect(page.locator('#map-source-groups a').first()).toHaveAttribute('rel', 'noopener noreferrer')
    await expect(page.locator('.map-source-intro')).toHaveCount(0)
    await expect(page.locator('.map-source-method')).toHaveCount(0)
    await expect(page.locator('.map-source-link-row').first()).toContainText('https://')
    await expect(page.locator('.map-source-link-row').first().locator('a')).toBeVisible()
    const firstItemByGroup = await page.locator('#map-source-groups .map-source-group').evaluateAll((groups) => groups.map((group) => {
      const firstItem = group.querySelector('.map-source-item')
      return { title: firstItem?.querySelector('strong')?.textContent || '', hasLink: Boolean(firstItem?.querySelector('a')) }
    }))
    expect(firstItemByGroup.every((group) => group.hasLink)).toBe(true)

    const homeLayout = await page.evaluate(() => {
      const sidebar = document.querySelector('.sidebar')
      const sourcePanel = document.querySelector('#map-source-panel')
      const marker = document.querySelector('.wetland-marker-icon')
      return {
        sidebarOverflow: sidebar.scrollWidth - sidebar.clientWidth,
        panelOverflow: sourcePanel.scrollWidth - sourcePanel.clientWidth,
        markerOpacity: marker ? getComputedStyle(marker).opacity : null,
        markerPointerEvents: marker ? getComputedStyle(marker).pointerEvents : null,
      }
    })
    expect(homeLayout.sidebarOverflow).toBeLessThanOrEqual(1)
    expect(homeLayout.panelOverflow).toBeLessThanOrEqual(1)
    expect(Number(homeLayout.markerOpacity)).toBe(0)
    expect(homeLayout.markerPointerEvents).toBe('none')
    await expect(page.locator('.wetland-button:enabled')).toHaveCount(0)

    for (const view of ['bird', 'wetland', 'solar']) {
      await page.locator(`.view-button[data-view="${view}"]`).click()
      await expect.poll(() => page.evaluate(() => window.__mapApp?.state?.view)).toBe(view)
      await expect(page.locator('#map-source-panel')).toBeHidden()
      await expect(page.locator(`.view-button[data-view="${view}"]`)).toHaveClass(/active/)
      await expect(page.locator('#expand-views')).toBeVisible()
      if (view !== 'solar') expect(await page.locator('.wetland-button:enabled').count()).toBeGreaterThan(0)

      await page.locator('#expand-views').click()
      await expect.poll(() => page.evaluate(() => window.__mapApp?.state?.view)).toBe('home')
      await expect(page.locator('#map-source-panel')).toBeVisible()
      await expect(page.locator('.view-button.active')).toHaveCount(0)
      await expect(page.locator('#map-mode-chip')).toHaveText('全流域总览')
      await expect(page.locator('.wetland-button:enabled')).toHaveCount(0)
    }

    await page.screenshot({
      path: `.playwright-mcp/home-source-panel-${viewport.width}x${viewport.height}.png`,
      fullPage: true,
    })
    expect(consoleErrors).toEqual([])
    expect(failedRequests).toEqual([])
  })
}
