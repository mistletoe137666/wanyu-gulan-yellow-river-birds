import './welcome.css'

export const renderWelcomeCover = () => `
  <section class="welcome-overlay" id="welcome-overlay" role="dialog" aria-modal="true" aria-labelledby="welcome-title" tabindex="-1">
    <div class="welcome-scene" aria-hidden="true">
      <div class="welcome-map-stage">
        <img class="welcome-map" src="/assets/cover/river-landscape.svg" alt="" fetchpriority="high" />
        <div class="welcome-map-veil"></div>
        <div class="welcome-map-haze"></div>
      </div>
      <div class="welcome-sun"></div>
      <div class="welcome-atmosphere"></div>
      <div class="welcome-stork welcome-stork-primary">
        <span class="welcome-stork-halo" aria-hidden="true"></span>
        <span class="welcome-stork-shadow" aria-hidden="true"></span>
        <img class="welcome-stork-flight" src="/assets/cover/white-stork-flight.gif" alt="" fetchpriority="high" />
      </div>
      <div class="welcome-vignette"></div>
    </div>

    <header class="welcome-header">
      <div class="welcome-identity">
        <img class="welcome-mark" src="/assets/cover/brand-icon.png" alt="" width="42" height="42" />
        <div class="welcome-identity-copy">
          <strong>万羽归澜</strong>
          <span>WAN YU GUI LAN</span>
        </div>
        <i class="welcome-brand-rule" aria-hidden="true"></i>
        <p class="welcome-brand-subtitle">黄河流域候鸟生境与动态迁徙可视化平台</p>
      </div>

      <nav class="welcome-nav" aria-label="作品主要视角">
        <span class="welcome-nav-item">
          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M2.5 11.5c3.7-4.6 6.4-3.6 7.8.2 1.4-3.8 4.1-4.8 7.2-.2M5 15c3.1-2.6 6.2 1.7 10-.7" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/></svg>
          <span>候鸟图鉴</span>
        </span>
        <span class="welcome-nav-item">
          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 17s5.2-4.2 5.2-8.4a5.2 5.2 0 1 0-10.4 0C4.8 12.8 10 17 10 17Z" stroke="currentColor" stroke-width="1.25"/><circle cx="10" cy="8.4" r="1.8" stroke="currentColor" stroke-width="1.25"/></svg>
          <span>生境节点</span>
        </span>
        <span class="welcome-nav-item">
          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="4.2" cy="14.5" r="1.7" stroke="currentColor" stroke-width="1.2"/><circle cx="15.4" cy="5.2" r="1.7" stroke="currentColor" stroke-width="1.2"/><path d="M5.7 13.3c2.7-1.5 1.4-5.4 3.6-6.3 1.5-.6 3.2-.2 4.6-1.1" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-dasharray="2 2.2"/></svg>
          <span>迁徙路线</span>
        </span>
      </nav>

      <div class="welcome-header-actions">
        <button class="welcome-location" type="button" data-cover-placeholder aria-label="选择观察地点，功能筹备中" title="功能筹备中">
          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 17s5.2-4.2 5.2-8.4a5.2 5.2 0 1 0-10.4 0C4.8 12.8 10 17 10 17Z" stroke="currentColor" stroke-width="1.3"/><circle cx="10" cy="8.4" r="1.8" stroke="currentColor" stroke-width="1.3"/></svg>
          <span>选择观察地点</span>
          <svg class="welcome-chevron" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="m3 4.5 3 3 3-3" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <button class="welcome-header-enter" type="button" data-welcome-enter>
          <span>进入平台</span>
          <svg viewBox="0 0 22 10" fill="none" aria-hidden="true"><path d="M1 5h19M16 1.5 19.5 5 16 8.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <button class="welcome-language" type="button" data-cover-placeholder aria-label="切换语言，功能筹备中" title="功能筹备中">
          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="7.2" stroke="currentColor" stroke-width="1.2"/><path d="M2.8 10h14.4M10 2.8c2 2 3 4.4 3 7.2s-1 5.2-3 7.2c-2-2-3-4.4-3-7.2s1-5.2 3-7.2Z" stroke="currentColor" stroke-width="1.1"/></svg>
          <span>中文 · EN</span>
        </button>
        <button class="welcome-menu" type="button" data-cover-placeholder aria-label="更多菜单，功能筹备中" title="功能筹备中">
          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M4 7h12M4 13h12" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>
        </button>
      </div>
    </header>

    <div class="welcome-copy">
      <h2 id="welcome-title" aria-label="万羽归澜——黄河流域候鸟生境与动态迁徙可视化平台">
        <span class="welcome-title-brand">万羽归澜</span>
        <span class="welcome-title-platform">黄河流域候鸟生境与动态迁徙可视化平台</span>
      </h2>
      <p id="welcome-description">沿着九曲黄河的二十四节气，在地图中重读山河与羽翼的故事</p>
      <div class="welcome-action">
        <button class="welcome-enter" id="welcome-enter" type="button" data-welcome-enter>
          <span>开始探索</span>
          <svg viewBox="0 0 40 16" fill="none" aria-hidden="true"><path d="M1 8h35M30 1.5 36.5 8 30 14.5" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <button class="welcome-tour" type="button" data-cover-placeholder aria-label="作品导览，功能筹备中" title="功能筹备中">
          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="7.2" stroke="currentColor" stroke-width="1.2"/><path d="M10 9.2v4.1M10 6.5v.1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
          <span>作品导览</span>
        </button>
        <span class="welcome-status" role="status" aria-live="polite"></span>
      </div>
    </div>
    <footer class="welcome-footer">
      <p class="welcome-award">首届“数智地理，慧能中原”科技创新创业大赛</p>
    </footer>
  </section>`

export function initializeWelcomeCover({ mapReady = Promise.resolve() } = {}) {
  const overlay = document.querySelector('#welcome-overlay')
  const shell = document.querySelector('.shell')
  if (!overlay || !shell) return
  const desktop = matchMedia('(min-width: 901px)')
  if (!desktop.matches) {
    overlay.hidden = true
    Promise.resolve(mapReady).catch(() => {})
    return
  }

  const enterButtons = [...overlay.querySelectorAll('[data-welcome-enter]')]
  const status = overlay.querySelector('.welcome-status')
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  let finished = false
  let entering = false

  shell.setAttribute('inert', '')
  shell.setAttribute('aria-hidden', 'true')
  overlay.dataset.phase = 'static'
  overlay.focus({ preventScroll: true })
  const reveal = () => {
    overlay.classList.add('is-revealed')
    if (reducedMotion.matches) overlay.classList.add('is-static')
  }
  requestAnimationFrame(() => requestAnimationFrame(reveal))

  let mapReadyState = 'loading'
  Promise.resolve(mapReady).then(() => {
    mapReadyState = 'ready'
    overlay.dataset.mapReady = 'true'
  }, () => {
    mapReadyState = 'failed'
    overlay.dataset.mapReady = 'false'
  })

  const release = () => {
    if (finished) return
    finished = true
    overlay.dataset.disposed = 'true'
    overlay.dataset.phase = 'complete'
    overlay.hidden = true
    shell.removeAttribute('inert')
    shell.removeAttribute('aria-hidden')
    document.querySelector('#view-switcher .view-button')?.focus({ preventScroll: true })
  }

  const enter = () => {
    if (finished || entering) return
    entering = true
    enterButtons.forEach((button) => { button.disabled = true })
    status.textContent = mapReadyState === 'ready' ? '' : '正在展开全流域…'
    overlay.classList.add('is-leaving')
    const wait = mapReadyState === 'ready' ? 0 : 900
    window.setTimeout(release, reducedMotion.matches ? 120 : 560 + wait)
  }

  enterButtons.forEach((button) => button.addEventListener('click', enter))
  overlay.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' || ((event.key === 'Enter' || event.key === ' ') && event.target === overlay)) {
      event.preventDefault()
      enter()
    }
  })
  reducedMotion.addEventListener('change', () => {
    if (!finished) overlay.classList.toggle('is-static', reducedMotion.matches)
  })
  const onResize = () => {
    if (!desktop.matches && !finished) {
      finished = true
      overlay.hidden = true
      shell.removeAttribute('inert')
      shell.removeAttribute('aria-hidden')
    }
  }
  window.addEventListener('resize', onResize, { passive: true })
}

