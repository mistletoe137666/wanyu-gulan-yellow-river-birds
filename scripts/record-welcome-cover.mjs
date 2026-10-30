import { chromium } from 'playwright'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const testOnly = process.argv.includes('--test-fixtures')
const manifest = JSON.parse(await fs.readFile(path.join(root, 'public/assets/cover/film/film.json'), 'utf8'))
if (!testOnly && (!manifest.opening || !manifest.dive)) {
  console.error('正式 A/B 视频尚未提供，不能录制最终展示片。先导入审核后的素材；--test-fixtures 仅用于验证播放器。')
  process.exit(2)
}
const output = path.join(root, 'artifacts', testOnly ? 'welcome-film-test-recording' : 'welcome-film')
const baseUrl = process.env.COVER_BASE_URL || 'http://127.0.0.1:4173/'
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1234/chrome-win64/chrome.exe')
await fs.mkdir(output, { recursive: true })
const browser = await chromium.launch({ headless: true, executablePath })
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, recordVideo: { dir: output, size: { width: 1920, height: 1080 } } })
const page = await context.newPage()
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
if (testOnly) {
  await page.route('**/assets/cover/film/film.json', (route) => route.fulfill({ json: {
    version: 1, opening: 'opening.mp4', dive: 'dive.mp4',
    poster: '/assets/cover/cinematic/master-poster.webp', openingPoster: '/assets/cover/cinematic/master-poster.webp',
  } }))
  for (const name of ['opening', 'dive']) {
    const bytes = await fs.readFile(path.join(root, 'artifacts/welcome-film-fixtures', name + '.mp4'))
    await page.route('**/assets/cover/film/' + name + '.mp4', (route) => route.fulfill({ contentType: 'video/mp4', body: bytes }))
  }
}
try {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => document.querySelector('#welcome-overlay')?.dataset.phase === 'holding', null, { timeout: 30000 })
  await page.waitForFunction(() => document.querySelector('#welcome-overlay')?.dataset.mapReady === 'true', null, { timeout: 30000 })
  await page.waitForTimeout(1800)
  await page.screenshot({ path: path.join(output, 'title-hold.png') })
  const started = await page.evaluate(() => {
    document.querySelector('#welcome-enter').click()
    return performance.now()
  })
  await page.waitForFunction(() => document.querySelector('#welcome-overlay')?.hidden, null, { timeout: 16000 })
  const timing = await page.evaluate((start) => ({ wallDurationMs: Math.round(performance.now() - start), transitionMs: Number(document.querySelector('#welcome-overlay').dataset.transitionMs), disposed: document.querySelector('#welcome-overlay').dataset.disposed }), started)
  await page.waitForTimeout(1200)
  await page.screenshot({ path: path.join(output, 'map-landing.png') })
  const video = page.video()
  await page.close()
  const recording = path.join(output, testOnly ? 'PLAYER-TEST-ONLY.webm' : 'opening-title-map.webm')
  await video.saveAs(recording)
  const ffmpeg = path.join(root, 'node_modules/@remotion/compositor-win32-x64-msvc/ffmpeg.exe')
  const presentation = recording.replace(/\.webm$/, '.mp4')
  execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', recording, '-an', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', presentation])
  const report = { testOnly, recording: path.basename(presentation), timing, errors }
  await fs.writeFile(path.join(output, 'verification.json'), JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
} finally {
  await context.close()
  await browser.close()
}
