const FILM_ROOT = '/assets/cover/film/'

function localAsset(path) {
  if (typeof path !== 'string') throw new Error('Missing film asset')
  const url = new URL(path, location.origin + FILM_ROOT)
  if (url.origin !== location.origin || !url.pathname.startsWith('/assets/cover/')) throw new Error('Film assets must be local')
  return url.href
}

export async function loadFilmManifest(signal) {
  const response = await fetch(FILM_ROOT + 'film.json', { signal, cache: 'no-cache' })
  if (!response.ok) throw new Error('Film manifest unavailable')
  const film = await response.json()
  if (film.version !== 1 || typeof film.poster !== 'string') throw new Error('Invalid film manifest')
  return {
    poster: localAsset(film.poster),
    openingPoster: localAsset(film.openingPoster || film.poster),
    opening: film.opening ? localAsset(film.opening) : null,
    openingAudio: film.openingAudio === true,
    dive: film.dive ? localAsset(film.dive) : null,
  }
}

export function loadFilmPoster(path, signal) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    const finish = (error) => {
      clearTimeout(timeout)
      signal.removeEventListener('abort', abort)
      image.onload = null
      image.onerror = null
      if (error) reject(error)
      else resolve(image.src)
    }
    const abort = () => finish(new DOMException('Aborted', 'AbortError'))
    const timeout = setTimeout(() => finish(new Error('Poster timed out')), 12000)
    image.onload = () => image.decode().then(() => finish(), finish)
    image.onerror = () => finish(new Error('Poster unavailable'))
    signal.addEventListener('abort', abort, { once: true })
    if (signal.aborted) abort()
    else image.src = path
  })
}

export async function prepareFilmVideo(video, path, signal, { muted = true } = {}) {
  const response = await fetch(path, { signal })
  if (!response.ok) throw new Error('Film unavailable')
  const blob = await response.blob()
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
  const objectUrl = URL.createObjectURL(blob)
  let released = false
  const dispose = () => {
    if (released) return
    released = true
    video.pause()
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(objectUrl)
    signal.removeEventListener('abort', dispose)
  }
  signal.addEventListener('abort', dispose, { once: true })
  try {
    await new Promise((resolve, reject) => {
      const finish = (error) => {
        clearTimeout(timeout)
        video.removeEventListener('canplay', ready)
        video.removeEventListener('error', failed)
        signal.removeEventListener('abort', aborted)
        if (error) reject(error)
        else resolve()
      }
      const ready = () => finish()
      const failed = () => finish(new Error('Film cannot be decoded'))
      const aborted = () => finish(new DOMException('Aborted', 'AbortError'))
      const timeout = setTimeout(() => finish(new Error('Film decode timed out')), 12000)
      video.addEventListener('canplay', ready)
      video.addEventListener('error', failed)
      signal.addEventListener('abort', aborted, { once: true })
      video.muted = muted
      video.volume = muted ? 0 : 1
      if (muted) video.setAttribute('muted', '')
      else video.removeAttribute('muted')
      video.loop = false
      video.src = objectUrl
      video.load()
    })
    if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error('Invalid film duration')
    return { duration: video.duration, dispose }
  } catch (error) {
    dispose()
    throw error
  }
}
