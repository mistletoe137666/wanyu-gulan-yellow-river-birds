import './welcome.css'
import { loadFilmManifest, loadFilmPoster, prepareFilmVideo } from './welcome-video.js'

const DIVE_DURATION = 3000
const smooth = (start, end, value) => {
  const progress = Math.max(0, Math.min(1, (value - start) / (end - start)))
  return progress * progress * (3 - 2 * progress)
}

export const renderWelcomeCover = () => `
  <section class="welcome-overlay" id="welcome-overlay" role="dialog" aria-modal="true" aria-labelledby="welcome-title" aria-describedby="welcome-description" tabindex="-1">
    <img class="welcome-poster" src="/assets/cover/cinematic/poster.webp" alt="黄河流域青绿山水静帧。" fetchpriority="high" />
    <video class="welcome-video welcome-opening-video" muted playsinline preload="auto" aria-hidden="true" disablepictureinpicture tabindex="-1"></video>
    <video class="welcome-video welcome-dive-video" muted playsinline preload="auto" aria-hidden="true" disablepictureinpicture tabindex="-1"></video>
    <div class="welcome-map-ornaments" aria-hidden="true">
      <span class="welcome-map-ornament welcome-map-ornament-source"><i></i><b></b></span>
      <span class="welcome-map-ornament welcome-map-ornament-middle"><i></i><b></b></span>
      <span class="welcome-map-ornament welcome-map-ornament-mouth"><i></i><b></b></span>
    </div>
    <div class="welcome-legacy-scene" aria-hidden="true">
      <div class="welcome-paper-texture"></div>
      <div class="welcome-frame-rule welcome-frame-rule-top"></div>
      <div class="welcome-frame-rule welcome-frame-rule-bottom"></div>
      <div class="welcome-map-stage">
        <div class="welcome-map-haze"></div>
        <img class="welcome-map" src="/assets/cover/river-landscape.svg" alt="" />
      </div>
      <img class="welcome-stork welcome-stork-primary" src="/assets/cover/white-stork-flight.gif" alt="" />
      <img class="welcome-stork welcome-stork-companion" src="/assets/cover/stork-companion.webp" alt="" />
      <div class="welcome-season-line"><span>春<em>生</em></span><b>—</b><span>夏<em>长</em></span><b>—</b><span>秋<em>归</em></span><b>—</b><span>冬<em>藏</em></span></div>
    </div>
    <div class="welcome-reading-wash" aria-hidden="true"></div>
    <header class="welcome-header">
      <div class="welcome-identity">
        <svg viewBox="0 0 44 44" fill="none" aria-hidden="true"><path d="M5 17c9-9 16-6 19 4 3-7 8-10 15-10M9 29c7-8 16 8 26-1M9 35c8-6 16 5 25-1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
        <span>黄河候鸟 · 数字生态地图</span>
      </div>
      <div class="welcome-theme"><span>星湖杯地图设计大赛</span><strong>跨越山海，遇见中国</strong></div>
    </header>
    <div class="welcome-copy">
      <h2 id="welcome-title" aria-label="千翎汇川——黄河候鸟生息图景">
        <span class="welcome-title-main">千翎汇川</span>
        <span class="welcome-title-sub"><span aria-hidden="true">——</span> 黄河候鸟生息图景</span>
      </h2>
      <p id="welcome-description"><strong>循一羽之迹，见万里山河。</strong></p>
      <div class="welcome-action">
        <button class="welcome-enter" id="welcome-enter" type="button"><span>循迹入画</span><svg viewBox="0 0 48 20" fill="none" aria-hidden="true"><path d="M1 10h43M35 2l9 8-9 8" stroke="currentColor" stroke-width="1.4"/></svg></button>
      </div>
    </div>
    <p class="welcome-loading-note" role="status" aria-live="polite"></p>
    <footer class="welcome-footer">
      <p>山河为卷 · 候鸟为引</p>
      <div class="welcome-controls">
        <button id="welcome-pause" type="button" aria-pressed="false" aria-label="暂停短片"><svg class="welcome-pause-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M5 3v10M11 3v10" stroke="currentColor" stroke-width="1.3"/></svg><span>暂停短片</span></button>
        <button id="welcome-skip-opening" type="button">跳过开场</button>
        <button id="welcome-replay" type="button" hidden>重播开场</button>
         <button id="welcome-audio" type="button" hidden aria-pressed="false">开启声音</button>
        <span class="welcome-control-divider" aria-hidden="true"></span>
        <button id="welcome-skip" type="button" aria-label="跳过当前运镜"><span>跳过</span><svg viewBox="0 0 20 16" fill="none" aria-hidden="true"><path d="M2 8h15m-5-5 5 5-5 5" stroke="currentColor" stroke-width="1.2"/></svg></button>
      </div>
    </footer>
  </section>`

export function initializeWelcomeCover({ mapReady = Promise.resolve(), getMapLandingFrame = () => null } = {}) {
  const overlay = document.querySelector('#welcome-overlay')
  const shell = document.querySelector('.shell')
  if (!overlay || !shell) return
  const desktop = matchMedia('(min-width: 901px)')
  if (!desktop.matches) {
    overlay.hidden = true
    Promise.resolve(mapReady).catch(() => {})
    return
  }
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const opening = overlay.querySelector('.welcome-opening-video')
  const dive = overlay.querySelector('.welcome-dive-video')
  const poster = overlay.querySelector('.welcome-poster')
  const enterButton = overlay.querySelector('#welcome-enter')
  const pauseButton = overlay.querySelector('#welcome-pause')
  const skipOpeningButton = overlay.querySelector('#welcome-skip-opening')
  const replayButton = overlay.querySelector('#welcome-replay')
  const audioButton = overlay.querySelector('#welcome-audio')
  const skipButton = overlay.querySelector('#welcome-skip')
  const status = overlay.querySelector('.welcome-loading-note')
  const events = new AbortController()
  const assets = new AbortController()
  const timers = new Set()
  let phase = 'loading'
  let finished = false
  let exiting = false
  let paused = false
  let audioBlocked = false
  let stalled = false
  let mapState = 'loading'
  let openingState = 'loading'
  let diveState = 'loading'
  let openingController = null
  let diveController = null
  let finalPoster = poster.src
  let entryRequested = false
  let playbackAttempt = 0
  let startingDive = false
  let frame = 0
  let elapsed = 0
  let lastTime = 0
  let landing = null
  let originalStyles = null
  let waitTimer = 0
  let stallTimer = 0
  let introTimers = []

  const later = (callback, delay) => {
    const timer = setTimeout(() => { timers.delete(timer); if (!finished && !exiting) callback() }, delay)
    timers.add(timer)
    return timer
  }
  const cancelTimer = (timer) => { clearTimeout(timer); timers.delete(timer) }
  const setPhase = (next) => { phase = next; overlay.dataset.phase = next }
  const resetPause = () => {
    paused = false
    overlay.dataset.paused = 'false'
    pauseButton.setAttribute('aria-pressed', 'false')
    pauseButton.setAttribute('aria-label', '暂停短片')
    pauseButton.querySelector('span').textContent = '暂停短片'
  }
  const clearIntro = () => {
    introTimers.forEach(cancelTimer)
    introTimers = []
    overlay.classList.remove('is-title-visible', 'is-copy-visible', 'is-action-visible')
    enterButton.tabIndex = -1
  }
  const revealTitle = (immediate) => {
    clearIntro()
    overlay.classList.toggle('is-static', immediate)
    overlay.classList.add('is-title-visible')
    const revealCopy = () => overlay.classList.add('is-copy-visible')
    const revealAction = () => { overlay.classList.add('is-action-visible'); enterButton.tabIndex = 0 }
    if (immediate) { revealCopy(); revealAction() }
    else introTimers.push(later(revealCopy, 300), later(revealAction, 650))
  }
  const restoreMap = () => {
    shell.classList.remove('is-welcome-landing')
    shell.style.removeProperty('--welcome-ui-opacity')
    if (landing?.surface && originalStyles) Object.assign(landing.surface.style, originalStyles)
  }
  const release = (focus = true) => {
    if (finished) return
    finished = true
    playbackAttempt += 1
    cancelAnimationFrame(frame)
    frame = 0
    for (const timer of timers) clearTimeout(timer)
    timers.clear()
    events.abort()
    assets.abort()
    openingController?.abort()
    diveController?.abort()
    for (const video of [opening, dive]) {
      video.pause()
      video.removeAttribute('src')
      video.load()
    }
    restoreMap()
    overlay.dataset.disposed = 'true'
    setPhase('complete')
    overlay.hidden = true
    shell.removeAttribute('inert')
    shell.removeAttribute('aria-hidden')
    if (focus) document.querySelector('#view-switcher .view-button')?.focus({ preventScroll: true })
  }
  const directEntry = () => {
    if (finished || exiting) return
    if (phase === 'diving') { release(); return }
    exiting = true
    playbackAttempt += 1
    opening.pause()
    dive.pause()
    overlay.classList.add('is-skipping')
    const timer = setTimeout(release, reducedMotion.matches ? 120 : 180)
    timers.add(timer)
  }
  const hold = (fallback = false, immediate = false) => {
    if (finished || exiting || phase === 'diving') return
    playbackAttempt += 1
    opening.pause()
    cancelTimer(stallTimer)
    poster.src = finalPoster
    const ending = !fallback && !immediate && phase === 'opening' && overlay.classList.contains('is-opening-visible')
    if (ending) {
      overlay.classList.add('is-opening-ending')
      overlay.classList.remove('is-opening-visible')
    } else {
      overlay.classList.remove('is-opening', 'is-opening-visible', 'is-opening-ending')
    }
    setPhase(fallback ? 'fallback' : 'holding')
    resetPause()
    pauseButton.hidden = true
    skipOpeningButton.hidden = true
    replayButton.hidden = openingState !== 'ready' || reducedMotion.matches
    skipButton.tabIndex = -1
    const reveal = () => {
      overlay.classList.remove('is-opening', 'is-opening-visible', 'is-opening-ending')
      revealTitle(immediate || fallback || reducedMotion.matches)
      if (overlay.contains(document.activeElement) && document.activeElement.hidden) overlay.focus({ preventScroll: true })
    }
    if (ending) later(reveal, 620)
    else reveal()
  }
  const updateLanding = (progress) => {
    if (landing?.surface) {
      const settling = smooth(.65, 1, progress)
      landing.surface.style.transform = 'perspective(1500px) rotateX(' + ((1 - settling) * 6) + 'deg) scale(' + (1 + (1 - settling) * .06) + ')'
    }
    const reveal = smooth(.76, 1, progress)
    overlay.style.setProperty('--film-opacity', String(1 - reveal))
    shell.style.setProperty('--welcome-ui-opacity', String(smooth(.87, 1, progress)))
  }
  const schedule = () => {
    if (finished || exiting || frame || document.hidden || stalled || phase !== 'diving') return
    frame = requestAnimationFrame(tick)
  }
  const tick = () => {
    frame = 0
    if (finished || exiting || document.hidden || stalled || phase !== 'diving') return
    const now = performance.now()
    elapsed += lastTime ? now - lastTime : 0
    lastTime = now
    const progress = Math.min(1, elapsed / DIVE_DURATION)
    overlay.dataset.diveProgress = progress.toFixed(3)
    updateLanding(progress)
    if (progress >= 1) {
      overlay.dataset.transitionMs = String(Math.round(elapsed))
      release()
    } else schedule()
  }
  const startDive = async () => {
    if (finished || exiting || startingDive || phase === 'diving' || document.hidden) return
    startingDive = true
    const attempt = ++playbackAttempt
    cancelTimer(waitTimer)
    status.textContent = ''
    try {
      dive.currentTime = 0
      await dive.play()
      if (finished || exiting || attempt !== playbackAttempt) { dive.pause(); return }
      if (document.hidden) { dive.pause(); return }
      setPhase('diving')
      entryRequested = false
      clearIntro()
      overlay.classList.add('is-diving')
      opening.pause()
      pauseButton.hidden = true
      skipOpeningButton.hidden = true
      replayButton.hidden = true
      enterButton.disabled = true
      skipButton.querySelector('span').textContent = '跳过运镜'
      skipButton.focus({ preventScroll: true })
      try { landing = getMapLandingFrame() } catch { landing = null }
      if (landing?.surface) {
        originalStyles = { transform: landing.surface.style.transform, transformOrigin: landing.surface.style.transformOrigin, willChange: landing.surface.style.willChange }
        landing.surface.style.transformOrigin = landing.anchor.x + 'px ' + landing.anchor.y + 'px'
        landing.surface.style.willChange = 'transform'
      }
      shell.classList.add('is-welcome-landing')
      elapsed = 0
      lastTime = performance.now()
      stalled = false
      updateLanding(0)
      schedule()
    } catch {
      if (!finished && !exiting && attempt === playbackAttempt) {
        diveState = 'failed'
        entryRequested = false
        setPhase('holding')
        status.textContent = '入图片暂时无法播放，可以直接进入地图。'
        enterButton.querySelector('span').textContent = '直接入图'
      }
    } finally { startingDive = false }
  }
  const maybeEnter = () => {
    if (!entryRequested || finished || exiting || document.hidden) return
    if (mapState === 'failed' || diveState === 'failed' || diveState === 'missing') {
      entryRequested = false
      setPhase('holding')
      status.textContent = '暂不能播放入图镜头，可以直接进入地图。'
      enterButton.querySelector('span').textContent = '直接入图'
    } else if (mapState === 'ready' && diveState === 'ready') startDive()
  }
  const enter = () => {
    if (finished || exiting || phase === 'diving' || entryRequested) return
    if (phase === 'opening' || phase === 'loading') { hold(false, true); return }
    if (reducedMotion.matches || mapState === 'failed' || diveState === 'missing' || diveState === 'failed') { directEntry(); return }
    entryRequested = true
    setPhase('waiting-map')
    status.textContent = '正在准备入图镜头与地图…'
    replayButton.hidden = true
    waitTimer = later(() => {
      if (!entryRequested) return
      entryRequested = false
      setPhase('holding')
      status.textContent = '准备稍慢，你可以直接进入地图。'
    }, 12000)
    maybeEnter()
  }
  const playOpening = async () => {
    if (finished || exiting || reducedMotion.matches || openingState !== 'ready') return
    const attempt = ++playbackAttempt
    clearIntro()
    status.textContent = ''
    resetPause()
    setPhase('opening')
    overlay.classList.add('is-opening')
    overlay.classList.remove('is-static', 'is-opening-visible')
    pauseButton.hidden = false
    pauseButton.disabled = false
    skipButton.tabIndex = 0
    replayButton.hidden = true
    audioButton.hidden = true
    skipOpeningButton.hidden = false
    opening.currentTime = 0
    if (audioBlocked) {
      opening.muted = false
      opening.volume = 1
    }
    if (document.hidden) return
    try {
      await opening.play()
      if (finished || exiting || attempt !== playbackAttempt || phase !== 'opening') { opening.pause(); return }
      overlay.classList.add('is-opening-visible')
    } catch {
      if (attempt === playbackAttempt && !finished && !exiting) {
        audioBlocked = true
        opening.muted = true
        opening.volume = 0
        audioButton.hidden = false
        audioButton.setAttribute('aria-pressed', 'false')
        status.textContent = '短片已静音播放，点击“开启声音”可播放背景音乐。'
        try {
          await opening.play()
          if (finished || exiting || attempt !== playbackAttempt || phase !== 'opening') { opening.pause(); return }
          overlay.classList.add('is-opening-visible')
        } catch {
          hold(false, true)
          status.textContent = '短片未自动播放，可点“重播开场”或直接入图。'
        }
      }
    }
  }
  const loadClip = async (video, path, type, audio = false) => {
    const controller = new AbortController()
    if (type === 'opening') openingController = controller
    else diveController = controller
    const timeout = later(() => controller.abort(), 20000)
    try {
      const media = await prepareFilmVideo(video, path, controller.signal, { muted: !audio })
      if (finished || exiting || reducedMotion.matches) { media.dispose(); return }
      if (type === 'opening') {
        openingState = 'ready'
        overlay.dataset.openingDuration = String(media.duration)
        if (phase === 'loading') playOpening()
        else if (phase === 'holding' || phase === 'fallback') replayButton.hidden = false
      } else {
        if (media.duration < 2.95) { media.dispose(); throw new Error('Dive film is shorter than three seconds') }
        diveState = 'ready'
        maybeEnter()
      }
    } catch {
      if (finished || exiting) return
      if (type === 'opening') {
        openingState = 'failed'
        if (phase === 'loading' || phase === 'opening') hold(true, true)
      } else { diveState = 'failed'; maybeEnter() }
    } finally { cancelTimer(timeout) }
  }

  shell.setAttribute('inert', '')
  shell.setAttribute('aria-hidden', 'true')
  overlay.classList.add('has-cinematic-opening')
  enterButton.tabIndex = -1
  pauseButton.disabled = true
  setPhase('loading')
  status.textContent = '正在载入山河画境…'
  Promise.resolve(mapReady).then(() => {
    if (finished) return
    mapState = 'ready'
    overlay.dataset.mapReady = 'true'
    maybeEnter()
  }, () => { mapState = 'failed'; maybeEnter() })
  const manifestTimeout = later(() => { assets.abort(); diveState = 'failed'; openingState = 'failed'; hold(true, true) }, 14000)
  loadFilmManifest(assets.signal).then(async (film) => {
    finalPoster = await loadFilmPoster(film.poster, assets.signal)
    if (finished || exiting) return
    cancelTimer(manifestTimeout)
    poster.src = finalPoster
    opening.poster = film.openingPoster
    dive.poster = finalPoster
    if (reducedMotion.matches) { openingState = 'missing'; diveState = 'missing'; hold(true, true); return }
    openingState = film.opening ? 'loading' : 'missing'
    diveState = film.dive ? 'loading' : 'missing'
    overlay.dataset.mediaStatus = film.opening ? 'provided' : 'awaiting-approved-media'
    if (film.dive) loadClip(dive, film.dive, 'dive')
    if (film.opening) loadClip(opening, film.opening, 'opening', film.openingAudio)
    else hold(true, true)
  }).catch(() => {
    cancelTimer(manifestTimeout)
    if (!finished && !exiting) { diveState = 'failed'; openingState = 'failed'; hold(true, true) }
  })
  const listen = (target, name, callback) => target.addEventListener(name, callback, { signal: events.signal })
  listen(enterButton, 'click', enter)
  listen(skipButton, 'click', directEntry)
  listen(skipOpeningButton, 'click', () => hold(false, true))
  listen(replayButton, 'click', playOpening)
  listen(audioButton, 'click', async () => {
    if (finished || openingState !== 'ready') return
    audioBlocked = false
    opening.muted = false
    opening.volume = 1
    audioButton.hidden = true
    status.textContent = ''
    if (phase === 'opening' && opening.paused) { try { await opening.play() } catch { audioBlocked = true; opening.muted = true; opening.volume = 0; audioButton.hidden = false } }
  })
  listen(opening, 'ended', () => { if (phase === 'opening') hold() })
  listen(opening, 'error', () => { if (phase === 'opening') { openingState = 'failed'; hold(true, true) } })
  listen(dive, 'error', () => { if (phase === 'diving') release() })
  listen(poster, 'error', () => {
    if (!poster.dataset.fallback) { poster.dataset.fallback = 'true'; poster.src = '/assets/cover/cinematic/master-poster.webp' }
    else poster.hidden = true
  })
  listen(pauseButton, 'click', async () => {
    if (phase !== 'opening') return
    paused = !paused
    overlay.dataset.paused = String(paused)
    pauseButton.setAttribute('aria-pressed', String(paused))
    pauseButton.setAttribute('aria-label', paused ? '继续短片' : '暂停短片')
    pauseButton.querySelector('span').textContent = paused ? '继续短片' : '暂停短片'
    if (paused) opening.pause()
    else if (!document.hidden) {
      try { await opening.play() } catch { hold(true, true) }
    }
  })
  for (const video of [opening, dive]) {
    listen(video, 'waiting', () => {
      if (finished || exiting || document.hidden || (video === opening && phase !== 'opening') || (video === dive && phase !== 'diving')) return
      if (video === dive) { stalled = true; cancelAnimationFrame(frame); frame = 0; lastTime = 0 }
      cancelTimer(stallTimer)
      stallTimer = later(() => { if (phase === 'diving') release(); else if (phase === 'opening') hold(true, true) }, 4000)
    })
    listen(video, 'playing', () => {
      cancelTimer(stallTimer)
      if (video === opening && phase === 'opening') overlay.classList.add('is-opening-visible')
      if (video === dive && phase === 'diving') { stalled = false; lastTime = performance.now(); schedule() }
    })
  }
  listen(document, 'visibilitychange', async () => {
    cancelAnimationFrame(frame)
    frame = 0
    lastTime = 0
    if (document.hidden) { opening.pause(); dive.pause(); cancelTimer(stallTimer); return }
    try {
      if (phase === 'opening' && !paused) await opening.play()
      if (phase === 'diving') { await dive.play(); stalled = false; lastTime = performance.now(); schedule() }
      else maybeEnter()
    } catch { if (phase === 'diving') release(); else if (phase === 'opening') hold(true, true) }
  })
  listen(reducedMotion, 'change', () => {
    if (!reducedMotion.matches || finished || exiting) return
    if (phase === 'diving') release()
    else { entryRequested = false; hold(true, true) }
  })
  listen(window, 'resize', () => {
    if (!desktop.matches) { release(false); return }
    if (phase === 'diving') {
      if (landing?.surface && originalStyles) Object.assign(landing.surface.style, originalStyles)
      try { landing = getMapLandingFrame() } catch { landing = null }
      if (landing?.surface) landing.surface.style.transformOrigin = landing.anchor.x + 'px ' + landing.anchor.y + 'px'
      updateLanding(elapsed / DIVE_DURATION)
    }
  })
  listen(overlay, 'keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'Tab') {
      const buttons = [...overlay.querySelectorAll('button')].filter((button) => !button.hidden && !button.disabled && button.tabIndex >= 0)
      const index = buttons.indexOf(document.activeElement)
      if (!buttons.length) return
      event.preventDefault()
      const next = index < 0 ? (event.shiftKey ? buttons.length - 1 : 0) : (index + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length
      buttons[next].focus({ preventScroll: true })
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      directEntry()
    } else if ((event.key === 'Enter' || event.key === ' ') && event.target === overlay) {
      event.preventDefault()
      enter()
    }
  })
  overlay.focus({ preventScroll: true })
}
