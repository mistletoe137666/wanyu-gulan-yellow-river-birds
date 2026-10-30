import './stork-journey.css'

const base = '/assets/journey/stork/'
const artwork = { resident: base + 'resident.webp', stopover: base + 'stopover.webp' }
const stills = { resident: base + 'resident-still.webp', stopover: base + 'stopover-still.webp', flight: base + 'flight-still.webp' }
const ready = new Set()
let preloadPromise = null

export const preloadStorkArtwork = (onReady) => {
  if (!preloadPromise) preloadPromise = Promise.all([...Object.values(artwork), ...Object.values(stills)].map((url) => new Promise((resolve) => {
    const image = new Image()
    const finish = (loaded) => { clearTimeout(timer); image.onload = null; image.onerror = null; if (loaded) ready.add(url); resolve() }
    const timer = setTimeout(() => finish(false), 12000)
    image.onload = () => finish(image.naturalWidth > 0)
    image.onerror = () => finish(false)
    image.src = url
  })))
  preloadPromise.then(() => onReady?.())
  return preloadPromise
}

export const storkBirdMarkup = (flightImage, fallback) => '<div class="stork-bird" data-flight="' + flightImage + '" data-fallback="' + fallback + '"><span class="stork-flight-trail"></span>' + ['flight', 'resident', 'stopover'].map((pose) => '<img class="stork-pose" data-pose="' + pose + '" alt="" decoding="async" draggable="false" />').join('') + '</div>'

export const syncStorkBird = (element, sample, { playing, overview = false, reduced = false, locked = false, instant = false } = {}) => {
  const root = element?.querySelector('.stork-bird')
  if (!root || !sample?.behavior) return
  const animate = Boolean(playing && !overview && !reduced && !locked && !document.hidden)
  const pose = sample.behavior.pose
  root.classList.toggle('is-instant', instant || reduced)
  root.dataset.pose = pose
  root.dataset.action = sample.behavior.action
  root.dataset.motion = animate ? 'playing' : 'paused'
  root.dataset.coordinate = sample.coordinate.join(',')
  root.dataset.frame = String(sample.behavior.frame)
  root.setAttribute('aria-label', sample.behavior.location + ' · ' + ({ flight: '飞行', resident: '驻留', stopover: '停歇' }[pose]))
  for (const image of root.querySelectorAll('.stork-pose')) {
    const imagePose = image.dataset.pose
    const active = imagePose === pose
    const animated = imagePose === 'flight' ? root.dataset.flight : artwork[imagePose]
    const still = ready.has(stills[imagePose]) ? stills[imagePose] : root.dataset.fallback
    const url = active && animate && (imagePose === 'flight' || ready.has(animated)) ? animated : still
    image.classList.toggle('is-active', active)
    if (image.dataset.requested !== url) {
      image.dataset.requested = url
      image.onerror = () => {
        if (image.dataset.fallbackUsed === url) { image.style.visibility = 'hidden'; return }
        image.dataset.fallbackUsed = url
        image.src = still
      }
      image.style.visibility = ''
      image.src = url
    }
  }
}

export const syncStorkBirdCamera = (element, transform = '', labelElement = null) => {
  const root = element?.querySelector('.stork-bird')
  if (!root) return
  const scale = Number(transform.match(/scale\(([^)]+)\)/)?.[1]) || 1
  root.style.setProperty('--stork-scale', String(1 / Math.max(.1, scale)))
  labelElement?.style.setProperty('--stork-scale', String(1 / Math.max(.1, scale)))
}
