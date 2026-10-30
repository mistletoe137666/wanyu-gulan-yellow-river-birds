const ART_ROOT = '/assets/cover/cinematic/'

const clamp = (value, minimum = 0, maximum = 1) => Math.min(maximum, Math.max(minimum, value))
const smooth = (start, end, value) => {
  const progress = clamp((value - start) / (end - start))
  return progress * progress * (3 - 2 * progress)
}
const mix = (start, end, progress) => start + (end - start) * progress

function loadImage(path, signal) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    const finish = (error) => {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', abort)
      image.onload = null
      image.onerror = null
      if (error) reject(error)
      else resolve(image)
    }
    const abort = () => {
      image.src = ''
      finish(new DOMException('Scene loading aborted', 'AbortError'))
    }
    const timeout = setTimeout(() => finish(new Error('Scene image timed out')), 12000)
    image.onload = () => image.decode().then(() => finish(), () => finish(new Error('Scene image cannot be decoded')))
    image.onerror = () => finish(new Error('Scene image unavailable'))
    signal?.addEventListener('abort', abort, { once: true })
    if (signal?.aborted) abort()
    else image.src = ART_ROOT + path
  })
}

export async function loadWelcomeArt(signal) {
  const response = await fetch(ART_ROOT + 'scene.json', { signal })
  if (!response.ok) throw new Error('Scene manifest unavailable')
  const manifest = await response.json()
  const entries = await Promise.all(Object.entries(manifest.images).map(async ([name, path]) => [name, await loadImage(path, signal)]))
  return { manifest, images: Object.fromEntries(entries) }
}

export function createWelcomeScene(canvas, art) {
  const context = canvas.getContext('2d', { alpha: true })
  if (!context) throw new Error('Canvas unavailable')
  let assets = art
  let width = 1
  let height = 1
  let pixelRatio = 1
  let resolution = 1
  let diveOrigin = null
  let landingAnchor = null
  let lastLead = null
  let disposed = false
  let renderedFrames = 0

  const resize = () => {
    if (disposed) return
    const bounds = canvas.getBoundingClientRect()
    width = bounds.width
    height = bounds.height
    pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5) * resolution
    canvas.width = Math.round(width * pixelRatio)
    canvas.height = Math.round(height * pixelRatio)
  }

  const drawPlate = (image, depth, camera, alpha = 1, shiftX = 0, shiftY = 0) => {
    if (alpha <= 0) return
    const coverScale = Math.max(width / image.width, height / image.height) * 1.035
    const push = camera * camera
    const scale = coverScale * (1 + push * depth)
    const pivotX = width * .655
    const pivotY = height * .49
    const baseX = (width - image.width * coverScale) * .47
    const baseY = (height - image.height * coverScale) * .5
    const left = pivotX + (baseX - pivotX) * scale / coverScale + shiftX
    const top = pivotY + (baseY - pivotY) * scale / coverScale + push * depth * height * .1 + shiftY
    context.globalAlpha = alpha
    context.drawImage(image, left, top, image.width * scale, image.height * scale)
  }

  const birdPose = (time, index) => {
    const lead = index === 0
    const period = lead ? 24000 : 28000 + index * 3500
    const progress = ((time / period + [ .2, .43, .32, .12, .65 ][index]) % 1 + 1) % 1
    const horizontal = mix(1.13, .24, progress)
    const vertical = (lead ? .24 : .2 + index * .035) + Math.sin(progress * Math.PI) * (lead ? .13 : .045)
    return {
      horizontal: horizontal * width,
      vertical: vertical * height,
      size: (lead ? .145 : .025 + index * .005) * Math.min(width, height * 1.85) * (.86 + Math.sin(progress * Math.PI) * .14),
      rotation: (lead ? -.08 : -.11) + Math.sin(progress * Math.PI * 2) * .04,
      opacity: smooth(0, .1, progress) * (1 - smooth(.84, 1, progress)) * (lead ? .95 : .4 + index * .065),
      progress,
      phase: index * 710,
    }
  }

  const drawBird = (pose, time) => {
    if (!pose || pose.opacity <= 0) return
    const { sprites } = assets.manifest
    const frame = Math.floor(((time + pose.phase) % sprites.durationMs) / sprites.durationMs * sprites.frames)
    const atlasIndex = Math.floor(frame / sprites.framesPerAtlas)
    const localFrame = frame % sprites.framesPerAtlas
    const atlas = assets.images['birds' + atlasIndex]
    context.save()
    context.translate(pose.horizontal, pose.vertical)
    context.rotate(pose.rotation)
    context.globalAlpha = pose.opacity
    context.drawImage(atlas, (localFrame % sprites.columns) * sprites.tileWidth, Math.floor(localFrame / sprites.columns) * sprites.tileHeight,
      sprites.tileWidth, sprites.tileHeight, -pose.size * .5, -pose.size * sprites.tileHeight / sprites.tileWidth * .5,
      pose.size, pose.size * sprites.tileHeight / sprites.tileWidth)
    context.restore()
  }

  const render = (time, dive = null) => {
    if (disposed || width < 1 || height < 1) return
    const progress = dive ?? 0
    const isDiving = dive !== null
    const camera = isDiving ? smooth(.07, .69, progress) : 0
    const sceneryAlpha = isDiving ? 1 - smooth(.48, .8, progress) : 1
    const images = assets.images
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
    context.clearRect(0, 0, width, height)
    drawPlate(images.background, .28, camera, sceneryAlpha)
    for (const index of [2, 3, 4]) {
      const pose = birdPose(time, index)
      pose.opacity *= sceneryAlpha
      drawBird(pose, time)
    }
    drawPlate(images.midground, .92, camera, sceneryAlpha)
    if (resolution >= .85) drawPlate(images.water, .28, camera, sceneryAlpha * (.18 + Math.sin(time / 2700) * .06), Math.sin(time / 3200) * 2, Math.sin(time / 1800) * .6)
    const middleBird = birdPose(time, 1)
    middleBird.opacity *= sceneryAlpha
    drawBird(middleBird, time)
    drawPlate(images.mist, .5, camera, sceneryAlpha * .19, Math.sin(time / 22000) * width * .021, Math.sin(time / 28000) * height * .006)
    const lead = birdPose(time, 0)
    if (isDiving && diveOrigin) {
      const follow = smooth(.02, .57, progress)
      lead.horizontal = mix(diveOrigin.horizontal, landingAnchor?.x ?? width * .655, follow)
      lead.vertical = mix(diveOrigin.vertical, landingAnchor?.y ?? height * .63, follow)
      lead.size = diveOrigin.size * (1 + Math.sin(follow * Math.PI) * .3 - follow * .38)
      lead.rotation = mix(diveOrigin.rotation, -.43, smooth(.03, .45, progress))
      lead.opacity = mix(diveOrigin.opacity, .95, smooth(0, .16, progress)) * (1 - smooth(.46, .73, progress))
    }
    lastLead = { ...lead }
    drawBird(lead, time)
    drawPlate(images.foreground, 2.4, camera, sceneryAlpha, Math.sin(time / 4100) * .7, 0)
    if (isDiving) {
      const cloud = smooth(.36, .65, progress) * (1 - smooth(.74, 1, progress))
      context.globalAlpha = cloud * .74
      context.fillStyle = '#e9e4d1'
      context.fillRect(0, 0, width, height)
      drawPlate(images.mist, .12, 0, cloud * .95, (progress - .5) * width * .15, 0)
      context.save()
      context.translate(width, height)
      context.rotate(Math.PI)
      drawPlate(images.mist, .12, 0, cloud * .56, -progress * width * .06, height * .02)
      context.restore()
    }
    context.globalAlpha = 1
    renderedFrames += 1
    canvas.dataset.frames = String(renderedFrames)
  }

  resize()
  return {
    render,
    resize,
    beginDive(landing) {
      diveOrigin = lastLead ? { ...lastLead } : birdPose(0, 0)
      landingAnchor = landing?.bounds && landing?.anchor
        ? { x: landing.bounds.left + landing.anchor.x, y: landing.bounds.top + landing.anchor.y }
        : null
    },
    lowerResolution() {
      if (resolution < 1) return false
      resolution = .8
      canvas.dataset.quality = 'economy'
      resize()
      return true
    },
    dispose() {
      disposed = true
      assets = null
      canvas.width = 1
      canvas.height = 1
      canvas.dataset.disposed = 'true'
    },
  }
}
