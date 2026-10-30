import { test, expect } from '@playwright/test'
import fs from 'node:fs'

const baseUrl = process.env.COVER_BASE_URL || 'http://127.0.0.1:4173/'
const fixtures = new URL('../artifacts/welcome-film-fixtures/', import.meta.url)
const posterPath = '/assets/cover/cinematic/master-poster.webp'
const film = { version: 1, opening: 'opening.mp4', dive: 'dive.mp4', poster: posterPath, openingPoster: posterPath }
const sizes = [{ width: 1024, height: 768 }, { width: 1366, height: 768 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }]
const coverFontPath = '/assets/cover/fonts/qianling-cover-serif.ttf'

test.use({ viewport: { width: 1440, height: 900 }, launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || (process.env.LOCALAPPDATA + '/ms-playwright/chromium-1234/chrome-win64/chrome.exe') } })
test.setTimeout(60000)

const mockFilm = async (page, override = {}) => {
  for (const name of ['opening', 'dive']) {
    const source = new URL(name + '.mp4', fixtures)
    if (!fs.existsSync(source)) throw new Error('Run py -3.12 scripts/prepare-welcome-test-fixtures.py before film tests')
    await page.route('**/assets/cover/film/' + name + '.mp4', (route) => route.fulfill({ status: 200, contentType: 'video/mp4', body: fs.readFileSync(source) }))
  }
  await page.route('**/assets/cover/film/film.json', (route) => route.fulfill({ json: { ...film, ...override } }))
}
const openingReady = async (page) => {
  await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'opening', { timeout: 20000 })
  await expect.poll(() => page.locator('.welcome-opening-video').evaluate((video) => video.currentTime)).toBeGreaterThan(0)
}
const holding = async (page, fast = true) => {
  await openingReady(page)
  if (fast) await page.locator('.welcome-opening-video').evaluate((video) => { video.currentTime = video.duration - .15 })
  await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'holding', { timeout: 15000 })
  await expect(page.locator('#welcome-enter')).toBeVisible()
  await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-map-ready', 'true', { timeout: 20000 })
}
const released = async (page) => {
  const cover = page.locator('#welcome-overlay')
  await expect(cover).toBeHidden({ timeout: 5500 })
  await expect(cover).toHaveAttribute('data-disposed', 'true')
  await expect(page.locator('.shell')).not.toHaveAttribute('inert', '')
  await expect(page.locator('.shell')).not.toHaveClass(/is-welcome-landing/)
  await expect(page.locator('#view-switcher .view-button').first()).toBeFocused()
  expect(await page.locator('#map').evaluate((element) => element.style.transform)).toBe('')
  expect(await page.locator('#map').evaluate((element) => element.style.willChange)).toBe('')
  for (const selector of ['.welcome-opening-video', '.welcome-dive-video']) {
    expect(await page.locator(selector).evaluate((video) => ({ paused: video.paused, source: video.getAttribute('src') }))).toEqual({ paused: true, source: null })
  }
  const progress = await cover.getAttribute('data-dive-progress')
  await page.waitForTimeout(180)
  expect(await cover.getAttribute('data-dive-progress')).toBe(progress)
}

const assertStaticComposition = async (page) => {
  const layout = await page.evaluate(() => {
    const bounds = (selector) => document.querySelector(selector).getBoundingClientRect()
    const title = bounds('.welcome-title-main')
    const subtitle = bounds('.welcome-title-sub')
    const description = bounds('#welcome-description')
    const entry = bounds('#welcome-enter')
    const copy = bounds('.welcome-copy')
    const header = bounds('.welcome-header')
    const footer = bounds('.welcome-footer')
    const seasons = bounds('.welcome-season-line')
    const stork = bounds('.welcome-stork-primary')
    const topRule = bounds('.welcome-frame-rule-top')
    const titleStyle = getComputedStyle(document.querySelector('.welcome-title-main'))
    const sloganStyle = getComputedStyle(document.querySelector('#welcome-description'))
    const cornerLabels = [...document.querySelectorAll('.welcome-identity span, .welcome-theme > span, .welcome-theme strong, .welcome-season-line span, .welcome-season-line em')]
    const titleRange = document.createRange()
    titleRange.selectNodeContents(document.querySelector('.welcome-title-main'))
    const textBounds = ['.welcome-title-main', '.welcome-title-sub', '#welcome-description'].map((selector) => {
      const range = document.createRange()
      range.selectNodeContents(document.querySelector(selector))
      return range.getBoundingClientRect()
    })
    const overlaps = (first, second) => first.left < second.right && first.right > second.left && first.top < second.bottom && first.bottom > second.top
    return {
      noOverflow: document.documentElement.scrollWidth <= innerWidth,
      titleSingleLine: titleRange.getClientRects().length === 1,
      titleWeight: titleStyle.fontWeight,
      positiveTracking: parseFloat(titleStyle.letterSpacing) > 0,
      titleShadow: titleStyle.textShadow,
      sloganProminent: parseFloat(sloganStyle.fontSize) >= 24 && sloganStyle.fontWeight === '600' && sloganStyle.color === 'rgb(23, 63, 55)',
      cornersReadable: cornerLabels.every((label) => parseFloat(getComputedStyle(label).fontSize) >= 16),
      cornersFit: cornerLabels.every((label) => {
        const rect = label.getBoundingClientRect()
        return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight
      }) && !overlaps(bounds('.welcome-identity'), bounds('.welcome-theme')),
      aligned: [header.left, seasons.left, topRule.left, title.left].every((left) => Math.abs(left - copy.left) < 1),
      visible: [title, subtitle, description, entry].every((rect) => rect.left >= 0 && rect.right <= innerWidth && rect.top > header.bottom && rect.bottom < footer.top - 24),
      grouped: subtitle.top - title.bottom >= 12 && description.top - subtitle.bottom >= 32 && entry.top - description.bottom >= 18,
      entryTarget: entry.height >= 48 && entry.width >= 160,
      birdClear: stork.top >= topRule.bottom + 10 && stork.left > title.right + 24,
      labelsClear: [...document.querySelectorAll('.welcome-map-label')].every((label) => [...textBounds, entry, stork].every((rect) => !overlaps(label.getBoundingClientRect(), rect))),
    }
  })
  expect(layout).toEqual({
    noOverflow: true, titleSingleLine: true, titleWeight: '600', positiveTracking: true, titleShadow: 'none',
    sloganProminent: true, cornersReadable: true, cornersFit: true,
    aligned: true, visible: true, grouped: true, entryTarget: true, birdClear: true, labelsClear: true,
  })
}

for (const size of sizes) {
  test('static cover typography and local font at ' + size.width, async ({ page }) => {
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.setViewportSize(size)
    await page.route('https://fonts.googleapis.com/**', (route) => route.abort())
    await page.route('https://fonts.gstatic.com/**', (route) => route.abort())
    await page.route('**/assets/cover/film/film.json', (route) => route.fulfill({ json: { version: 1, opening: null, dive: null, poster: posterPath, openingPoster: posterPath } }))
    const fontResponse = page.waitForResponse((response) => response.url().endsWith(coverFontPath))
    await page.goto(new URL('#home', baseUrl).href, { waitUntil: 'domcontentloaded' })
    expect((await fontResponse).ok()).toBe(true)
    await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'fallback', { timeout: 20000 })
    await page.evaluate(() => document.fonts.ready)
    expect(await page.evaluate(() => document.fonts.check('600 100px "Qianling Cover Serif"', '千翎汇川'))).toBe(true)
    await expect(page.locator('.welcome-title-main')).toHaveCSS('font-family', /Qianling Cover Serif/)
    await expect(page.locator('#welcome-title')).toHaveAccessibleName('千翎汇川——黄河候鸟生息图景')
    await expect(page.locator('#welcome-description')).toHaveText('循一羽之迹，见万里山河。')
    await expect(page.locator('.welcome-map')).toHaveAttribute('src', '/assets/cover/river-landscape.svg')
    await expect(page.locator('.welcome-stork-primary')).toHaveAttribute('src', '/assets/cover/white-stork-flight.gif')
    await expect(page.locator('.welcome-stork-companion')).toHaveAttribute('src', '/assets/cover/stork-companion.webp')
    await assertStaticComposition(page)
    await page.screenshot({ path: 'artifacts/cover-typography/desktop-' + size.width + '.png' })
    await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-map-ready', 'true', { timeout: 20000 })
    await page.locator('#welcome-enter').click()
    await released(page)
    expect(errors).toEqual([])
  })
}

test('static cover keeps readable font fallback and keyboard entry with reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())
  await page.route('https://fonts.gstatic.com/**', (route) => route.abort())
  await page.route('**' + coverFontPath, (route) => route.abort())
  await page.goto(new URL('#home', baseUrl).href, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'fallback', { timeout: 20000 })
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.fonts.check('600 100px "Qianling Cover Serif"', '千翎汇川'))).toBe(false)
  await assertStaticComposition(page)
  await expect(page.locator('.welcome-stork-primary')).toHaveCSS('content', /stork-flight\.webp/)
  await expect(page.locator('.welcome-map-haze')).toHaveCSS('animation-name', 'none')
  await page.locator('#welcome-overlay').focus()
  await page.keyboard.press('Tab')
  await expect(page.locator('#welcome-enter')).toBeFocused()
  await expect(page.locator('#welcome-enter')).toHaveCSS('outline-style', 'solid')
  await expect(page.locator('#welcome-enter')).toHaveCSS('outline-width', '2px')
  await page.locator('#welcome-enter').hover()
  await expect(page.locator('#welcome-enter')).toHaveCSS('border-bottom-color', 'rgb(23, 63, 55)')
  await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-map-ready', 'true', { timeout: 20000 })
  await page.keyboard.press('Enter')
  await released(page)
})

for (const size of sizes) {
  test('video cover composition and 3s map entry at ' + size.width, async ({ page }) => {
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.setViewportSize(size)
    await mockFilm(page)
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
    await holding(page)
    await page.evaluate(() => document.fonts.ready)
    await expect(page.locator('#welcome-title')).toHaveAccessibleName('千翎汇川——黄河候鸟生息图景')
    await expect(page.locator('.welcome-theme')).toContainText('跨越山海，遇见中国')
    await expect(page.locator('#welcome-overlay canvas, .welcome-still-bird')).toHaveCount(0)
    const layout = await page.evaluate(() => {
      const footer = document.querySelector('.welcome-footer').getBoundingClientRect()
      return { overflow: document.documentElement.scrollWidth > innerWidth,
        fits: ['.welcome-title-main', '.welcome-title-sub', '#welcome-description', '#welcome-enter'].every((selector) => {
          const bounds = document.querySelector(selector).getBoundingClientRect()
          return bounds.left >= 0 && bounds.right <= innerWidth && bounds.top >= 0 && bounds.bottom < footer.top
        }) }
    })
    expect(layout).toEqual({ overflow: false, fits: true })
    await page.screenshot({ path: 'artifacts/film-test-layout-' + size.width + '.png' })
    await page.locator('#welcome-enter').click()
    await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'diving')
    expect(await page.locator('.topbar').evaluate((element) => getComputedStyle(element).opacity)).toBe('0')
    await released(page)
    const elapsed = Number(await page.locator('#welcome-overlay').getAttribute('data-transition-ms'))
    expect(elapsed).toBeGreaterThanOrEqual(3000)
    expect(elapsed).toBeLessThan(3300)
    await page.locator('.view-button[data-view="bird"]').click()
    await expect(page.locator('#bird-panel')).toBeVisible()
    expect(errors).toEqual([])
  })
}

test('title follows the actual eight-second ending, not a 1.5s timer', async ({ page }) => {
  await mockFilm(page)
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  await openingReady(page)
  await page.waitForTimeout(1600)
  await expect(page.locator('#welcome-overlay')).not.toHaveClass(/is-title-visible/)
  await expect(page.locator('#welcome-enter')).toBeHidden()
  await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'holding', { timeout: 12000 })
  expect(await page.locator('.welcome-opening-video').evaluate((video) => video.ended)).toBe(true)
  await expect(page.locator('#welcome-overlay')).toHaveClass(/is-title-visible/)
  await expect(page.locator('#welcome-enter')).toBeVisible()
  await page.waitForTimeout(500)
  await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'holding')
})

test('pause and resume control the actual opening video', async ({ page }) => {
  await mockFilm(page)
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  await openingReady(page)
  await page.locator('#welcome-pause').click()
  const frozen = await page.locator('.welcome-opening-video').evaluate((video) => video.currentTime)
  await page.waitForTimeout(400)
  expect(await page.locator('.welcome-opening-video').evaluate((video) => video.currentTime)).toBe(frozen)
  await page.locator('#welcome-pause').click()
  await expect.poll(() => page.locator('.welcome-opening-video').evaluate((video) => video.currentTime)).toBeGreaterThan(frozen)
  await page.locator('#welcome-pause').click()
  await page.locator('#welcome-skip-opening').click()
  await page.locator('#welcome-enter').click()
  await released(page)
})

test('skip opening holds the matching poster and replay restarts only the film', async ({ page }) => {
  await mockFilm(page)
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  await openingReady(page)
  await page.locator('#welcome-skip-opening').click()
  await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'holding')
  await expect(page.locator('.welcome-poster')).toHaveAttribute('src', new URL(posterPath, baseUrl).href)
  await page.locator('#welcome-replay').click()
  await openingReady(page)
  await expect(page.locator('#welcome-overlay')).not.toHaveClass(/is-title-visible/)
  expect(await page.locator('.welcome-opening-video').evaluate((video) => video.currentTime)).toBeLessThan(2)
  await page.locator('#welcome-skip').click()
  await released(page)
})

test('early skip cannot be undone when the opening arrives later', async ({ page }) => {
  await mockFilm(page)
  let releaseOpening
  const gate = new Promise((resolve) => { releaseOpening = resolve })
  await page.route('**/assets/cover/film/opening.mp4', async (route) => { await gate; await route.fulfill({ contentType: 'video/mp4', body: fs.readFileSync(new URL('opening.mp4', fixtures)) }) })
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  await page.locator('#welcome-skip-opening').click()
  await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'holding')
  releaseOpening()
  await expect(page.locator('#welcome-replay')).toBeVisible()
  await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'holding')
  expect(await page.locator('.welcome-opening-video').evaluate((video) => video.paused)).toBe(true)
})

test('double entry and mid-flight skip restore the original map', async ({ page }) => {
  await mockFilm(page)
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  await holding(page)
  await page.evaluate(() => { document.querySelector('#welcome-enter').click(); document.querySelector('#welcome-enter').click() })
  await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'diving')
  await page.waitForTimeout(450)
  await page.locator('#welcome-skip').click()
  await released(page)
  await page.waitForTimeout(3100)
  expect(await page.locator('#map').evaluate((element) => element.style.transform)).toBe('')
})

for (const delayed of ['map', 'dive']) {
  test('waiting for ' + delayed + ' keeps the complete title instead of starting the camera', async ({ page }) => {
    await mockFilm(page)
    let unblock
    const gate = new Promise((resolve) => { unblock = resolve })
    const pattern = delayed === 'map' ? '**/data/terrain-context.png' : '**/assets/cover/film/dive.mp4'
    await page.route(pattern, async (route) => {
      await gate
      if (delayed === 'map') await route.continue()
      else await route.fulfill({ contentType: 'video/mp4', body: fs.readFileSync(new URL('dive.mp4', fixtures)) })
    })
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
    await openingReady(page)
    await page.locator('#welcome-skip-opening').click()
    await page.locator('#welcome-enter').click()
    await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'waiting-map')
    await expect(page.locator('#welcome-title')).toBeVisible()
    expect(await page.locator('#welcome-overlay').getAttribute('data-dive-progress')).toBeNull()
    unblock()
    await released(page)
  })
}

test('autoplay rejection keeps a usable title and permits a user replay', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLMediaElement.prototype.play
    let blocked = false
    HTMLMediaElement.prototype.play = function () {
      if (this.classList.contains('welcome-opening-video') && !blocked) { blocked = true; return Promise.reject(new DOMException('Test autoplay denial', 'NotAllowedError')) }
      return original.call(this)
    }
  })
  await mockFilm(page)
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#welcome-replay')).toBeVisible()
  await expect(page.locator('#welcome-enter')).toBeVisible()
  await page.locator('#welcome-replay').click()
  await openingReady(page)
})

test('missing or corrupt opening uses the static title instead of a broken player', async ({ page }) => {
  await mockFilm(page)
  await page.route('**/assets/cover/film/opening.mp4', (route) => route.fulfill({ contentType: 'video/mp4', body: 'invalid video bytes' }))
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'fallback', { timeout: 20000 })
  await expect(page.locator('#welcome-enter')).toBeVisible()
  await page.locator('#welcome-skip').click()
  await released(page)
})

test('opening without a dive still offers direct map entry', async ({ page }) => {
  await mockFilm(page, { dive: null })
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  await holding(page)
  await page.locator('#welcome-enter').click()
  await released(page)
  expect(await page.locator('#welcome-overlay').getAttribute('data-dive-progress')).toBeNull()
})

test('unprovided production footage never falls back to the reference film', async ({ page }) => {
  const requests = []
  page.on('request', (request) => { if (request.url().match(/\.(mp4|gif)(\?|$)/)) requests.push(request.url()) })
  await mockFilm(page, { opening: null, dive: null })
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'fallback')
  await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-media-status', 'awaiting-approved-media')
  await expect(page.locator('#welcome-replay')).toBeHidden()
  expect(requests.filter((url) => url.includes('/opening.mp4') || url.includes('/dive.mp4') || url.includes('参考'))).toEqual([])
  await page.locator('#welcome-enter').click()
  await released(page)
})

test('reduced motion never downloads or plays the cover clips', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockFilm(page)
  const requests = []
  page.on('request', (request) => { if (request.url().includes('/film/') && request.url().endsWith('.mp4')) requests.push(request.url()) })
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'fallback')
  await expect(page.locator('#welcome-enter')).toBeVisible()
  expect(requests).toEqual([])
  await page.locator('#welcome-enter').click()
  await released(page)
})

test('backgrounding pauses the opening and dive without a time jump', async ({ page }) => {
  const hidden = async (value) => page.evaluate((next) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => next })
    document.dispatchEvent(new Event('visibilitychange'))
  }, value)
  await mockFilm(page)
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  await openingReady(page)
  await hidden(true)
  const time = await page.locator('.welcome-opening-video').evaluate((video) => video.currentTime)
  await page.waitForTimeout(300)
  expect(await page.locator('.welcome-opening-video').evaluate((video) => video.currentTime)).toBe(time)
  await hidden(false)
  await page.locator('#welcome-skip-opening').click()
  await page.locator('#welcome-enter').click()
  await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'diving')
  await page.waitForTimeout(350)
  await hidden(true)
  const progress = await page.locator('#welcome-overlay').getAttribute('data-dive-progress')
  await page.waitForTimeout(500)
  expect(await page.locator('#welcome-overlay').getAttribute('data-dive-progress')).toBe(progress)
  await hidden(false)
  await released(page)
})

test('keyboard focus stays inside visible controls and Escape always exits', async ({ page }) => {
  await mockFilm(page)
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  await openingReady(page)
  await page.locator('#welcome-overlay').focus()
  await page.keyboard.press('Tab')
  await expect(page.locator('#welcome-pause')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(page.locator('#welcome-skip')).toBeFocused()
  await page.keyboard.press('Escape')
  await released(page)
})

test('skip during loading releases pending downloads without resurrection', async ({ page }) => {
  await mockFilm(page)
  let unblock
  const gate = new Promise((resolve) => { unblock = resolve })
  await page.route('**/assets/cover/film/film.json', async (route) => { await gate; await route.fulfill({ json: film }).catch(() => {}) })
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  await page.locator('#welcome-skip').click()
  await released(page)
  unblock()
  await page.waitForTimeout(500)
  await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'complete')
})


for (const failure of ['manifest', 'poster', 'dive', 'map']) {
  test(failure + ' failure retains an immediate escape without an unfinished transition', async ({ page }) => {
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await mockFilm(page)
    const targets = {
      manifest: '**/assets/cover/film/film.json',
      poster: '**/assets/cover/cinematic/master-poster.webp',
      dive: '**/assets/cover/film/dive.mp4',
      map: '**/data/terrain-context.png',
    }
    await page.route(targets[failure], (route) => route.abort())
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
    if (failure === 'manifest' || failure === 'poster') {
      await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'fallback', { timeout: 20000 })
    } else {
      await openingReady(page)
      await page.locator('#welcome-skip-opening').click()
    }
    await page.locator('#welcome-enter').click()
    await released(page)
    expect(await page.locator('#welcome-overlay').getAttribute('data-dive-progress')).toBeNull()
    expect(errors).toEqual([])
  })
}

test('a stalled dive pauses its clock and resumes cleanly', async ({ page }) => {
  await mockFilm(page)
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  await holding(page)
  await page.locator('#welcome-enter').click()
  await expect(page.locator('#welcome-overlay')).toHaveAttribute('data-phase', 'diving')
  await page.waitForTimeout(350)
  await page.locator('.welcome-dive-video').evaluate((video) => { video.pause(); video.dispatchEvent(new Event('waiting')) })
  const progress = await page.locator('#welcome-overlay').getAttribute('data-dive-progress')
  await page.waitForTimeout(450)
  expect(await page.locator('#welcome-overlay').getAttribute('data-dive-progress')).toBe(progress)
  await page.locator('.welcome-dive-video').evaluate((video) => video.play())
  await released(page)
})
