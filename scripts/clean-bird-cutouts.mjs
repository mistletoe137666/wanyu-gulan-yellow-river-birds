import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sourceDir = path.join(root, 'public', 'assets', 'birds', 'catalog')
const previewDir = path.join(root, 'artifacts', 'bird-cutout-preview')
const syncDirs = [
  path.join(root, 'project-data', 'birds', 'images', 'transparent-specimen'),
  path.join(root, 'project-data', 'birds', 'processed', 'uniform-staging'),
  path.join(root, '迁徙群像', 'public', 'assets', 'birds', 'catalog'),
]
const files = [
  'YR-C006-default-uniform-v1.png',
  'YR-C016-default-uniform-v1.png',
  'YR-C027-default-uniform-v1.png',
  'YR-C031-female-uniform-v1.png',
  'YR-C031-male-uniform-v1.png',
  'YR-C032-default-uniform-v1.png',
  'YR-C058-default-uniform-v1.png',
  'YR-C060-default-uniform-v1.png',
  'YR-C062-default-uniform-v1.png',
]

// These are paper gaps/ground plates confirmed from the source plates. They
// are deliberately narrow so white plumage elsewhere remains untouched.
const manualCleanup = {
  'YR-C006-default-uniform-v1.png': {
    holes: [[640, 880, 800, 1080]],
    ground: { x0: 660, y0: 1150, x1: 860, y1: 1300, min: 150, chroma: 110, whiteX0: 690, whiteY0: 1120, whiteX1: 840, hardCut: { x0: 700, y0: 1200, x1: 830, keepX0: 758, keepX1: 778, keepMin: 180 } },
  },
  'YR-C031-male-uniform-v1.png': {
    holes: [[690, 930, 765, 1200]],
    ground: { x0: 500, y0: 1170, x1: 950, y1: 1320, min: 140, chroma: 54 },
  },
  'YR-C062-default-uniform-v1.png': {
    holes: [[715, 1100, 790, 1245]],
  },
}

const isLightNeutral = (r, g, b) => {
  const min = Math.min(r, g, b)
  const max = Math.max(r, g, b)
  // The paper fringe can be slightly tinted after resizing.  Only classify
  // pixels that are both very light and nearly neutral; white plumage inside
  // the silhouette is never reached by the flood fill.
  return min >= 238 && max - min <= 10
}

const whiteDistance = (r, g, b) => Math.hypot(255 - r, 255 - g, 255 - b)

const cleanPng = (input) => {
  const png = PNG.sync.read(input)
  const pixelCount = png.width * png.height
  const background = new Uint8Array(pixelCount)
  const queue = new Int32Array(pixelCount)
  let head = 0
  let tail = 0
  const enqueue = (x, y) => {
    if (x < 0 || y < 0 || x >= png.width || y >= png.height) return
    const position = y * png.width + x
    if (background[position]) return
    const offset = position * 4
    // The source plates have a transparent margin around a white rectangle,
    // so an alpha-zero pixel is also a valid background seed.
    if (png.data[offset + 3] !== 0 && !isLightNeutral(png.data[offset], png.data[offset + 1], png.data[offset + 2])) return
    background[position] = 1
    queue[tail++] = position
  }
  for (let x = 0; x < png.width; x += 1) {
    enqueue(x, 0)
    enqueue(x, png.height - 1)
  }
  for (let y = 1; y < png.height - 1; y += 1) {
    enqueue(0, y)
    enqueue(png.width - 1, y)
  }
  while (head < tail) {
    const position = queue[head++]
    const x = position % png.width
    const y = Math.floor(position / png.width)
    enqueue(x - 1, y)
    enqueue(x + 1, y)
    enqueue(x, y - 1)
    enqueue(x, y + 1)
  }

  let removed = 0
  for (let position = 0; position < pixelCount; position += 1) {
    const offset = position * 4
    if (background[position]) {
      png.data[offset + 3] = 0
      removed += 1
      continue
    }
    // Fade only the light anti-aliased fringe touching the removed region.
    // White plumage remains opaque because it is enclosed by the bird mask.
    const x = position % png.width
    const y = Math.floor(position / png.width)
    const touchesBackground = (x > 0 && background[position - 1]) || (x < png.width - 1 && background[position + 1]) || (y > 0 && background[position - png.width]) || (y < png.height - 1 && background[position + png.width])
    if (touchesBackground && isLightNeutral(png.data[offset], png.data[offset + 1], png.data[offset + 2])) {
      const distance = whiteDistance(png.data[offset], png.data[offset + 1], png.data[offset + 2])
      png.data[offset + 3] = Math.min(png.data[offset + 3], Math.max(0, Math.round((distance / 48) * 255)))
    }
  }

  return png
}

const inBox = (x, y, [x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1

const applyManualCleanup = (png, file) => {
  const rules = manualCleanup[file]
  if (!rules) return { png, removed: 0, total: png.width * png.height }
  let removed = 0
  for (let position = 0; position < png.width * png.height; position += 1) {
    const offset = position * 4
    if (png.data[offset + 3] === 0) continue
    const x = position % png.width
    const y = Math.floor(position / png.width)
    const inHole = rules.holes?.some((box) => inBox(x, y, box))
    if (inHole && isLightNeutral(png.data[offset], png.data[offset + 1], png.data[offset + 2])) {
      png.data[offset + 3] = 0
      removed += 1
      continue
    }
    const ground = rules.ground
    if (!ground || x < ground.x0 || x > ground.x1 || y < ground.y0 || y > ground.y1) continue
    const r = png.data[offset]
    const g = png.data[offset + 1]
    const b = png.data[offset + 2]
    if (Math.min(r, g, b) >= ground.min && Math.max(r, g, b) - Math.min(r, g, b) <= ground.chroma) {
      png.data[offset + 3] = 0
      removed += 1
    }
  }
  if (rules.ground?.whiteY0 != null) {
    const ground = rules.ground
    for (let position = 0; position < png.width * png.height; position += 1) {
      const offset = position * 4
      if (png.data[offset + 3] === 0) continue
      const x = position % png.width
      const y = Math.floor(position / png.width)
      if (x < ground.whiteX0 || x > ground.whiteX1 || y < ground.whiteY0 || y > ground.y1) continue
      if (isLightNeutral(png.data[offset], png.data[offset + 1], png.data[offset + 2])) {
        png.data[offset + 3] = 0
        removed += 1
      }
    }
  }
  if (rules.ground?.hardCut) {
    const cut = rules.ground.hardCut
    for (let position = 0; position < png.width * png.height; position += 1) {
      const offset = position * 4
      if (png.data[offset + 3] === 0) continue
      const x = position % png.width
      const y = Math.floor(position / png.width)
      if (x < cut.x0 || x > cut.x1 || y < cut.y0 || y > rules.ground.y1) continue
      const r = png.data[offset]
      const g = png.data[offset + 1]
      const b = png.data[offset + 2]
      const keep = x >= cut.keepX0 && x <= cut.keepX1 && Math.min(r, g, b) < cut.keepMin
      if (!keep) {
        png.data[offset + 3] = 0
        removed += 1
      }
    }
  }
  return { png, removed, total: png.width * png.height }
}

// A few plate scans contain isolated opaque paper flecks. Keep the connected
// bird silhouette and discard detached specks without classifying plumage by
// color (white feathers remain part of the main component).
const pruneDetachedPixels = (png) => {
  const pixelCount = png.width * png.height
  const visited = new Uint8Array(pixelCount)
  const queue = new Int32Array(pixelCount)
  let largest = []
  for (let start = 0; start < pixelCount; start += 1) {
    if (visited[start] || png.data[start * 4 + 3] <= 10) continue
    let head = 0
    let tail = 0
    const component = []
    visited[start] = 1
    queue[tail++] = start
    while (head < tail) {
      const position = queue[head++]
      component.push(position)
      const x = position % png.width
      const y = Math.floor(position / png.width)
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= png.width || ny >= png.height) continue
          const neighbor = ny * png.width + nx
          if (visited[neighbor] || png.data[neighbor * 4 + 3] <= 10) continue
          visited[neighbor] = 1
          queue[tail++] = neighbor
        }
      }
    }
    if (component.length > largest.length) largest = component
  }
  const keep = new Uint8Array(pixelCount)
  largest.forEach((position) => { keep[position] = 1 })
  let removed = 0
  for (let position = 0; position < pixelCount; position += 1) {
    const alphaOffset = position * 4 + 3
    if (png.data[alphaOffset] > 0 && !keep[position]) {
      png.data[alphaOffset] = 0
      removed += 1
    }
  }
  return removed
}

const write = process.argv.includes('--write')
if (!write) fs.mkdirSync(previewDir, { recursive: true })

for (const file of files) {
  const sourcePath = path.join(sourceDir, file)
  const cleaned = cleanPng(fs.readFileSync(sourcePath))
  const result = applyManualCleanup(cleaned, file)
  result.removed += pruneDetachedPixels(result.png)
  const outputPath = write ? sourcePath : path.join(previewDir, file)
  const output = PNG.sync.write(result.png, { colorType: 6 })
  fs.writeFileSync(outputPath, output)
  if (write) {
    syncDirs.forEach((directory) => {
      fs.mkdirSync(directory, { recursive: true })
      fs.writeFileSync(path.join(directory, file), output)
    })
  }
  console.log(`${write ? 'Cleaned' : 'Previewed'} ${file}: removed ${result.removed} / ${result.total} background pixels.`)
}
