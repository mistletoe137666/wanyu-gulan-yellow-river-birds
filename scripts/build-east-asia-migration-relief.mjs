import fs from 'node:fs'
import path from 'node:path'
import { PNG } from 'pngjs'

const root = path.resolve(import.meta.dirname, '..')
const sourcePath = path.join(root, 'public', 'data', 'east-asia-migration-overlays.geojson')

const outputs = [
  {
    output: path.join(root, 'public', 'data', 'east-asia-migration-relief.png'),
    width: 2000,
    height: 1200,
    bounds: { west: 50, east: 170, south: 0, north: 72 },
  },
  {
    output: path.join(root, 'public', 'data', 'east-asia-migration-relief-overview.png'),
    width: 1000,
    height: 600,
    bounds: { west: 78, east: 145, south: 20, north: 58 },
  },
]

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value))

// Leaflet positions image-overlay corners in Web Mercator. Sampling the
// source polygons in the same vertical coordinate prevents mountain belts
// from drifting north/south when the transparent PNG is stretched over the
// projected map.
const mercatorY = (latitude) => {
  const radians = Math.max(-85.05112878, Math.min(85.05112878, latitude)) * Math.PI / 180
  return (1 - Math.log(Math.tan(Math.PI / 4 + radians / 2)) / Math.PI) / 2
}

const projectPoint = ([longitude, latitude], spec) => [
  (longitude - spec.bounds.west) / (spec.bounds.east - spec.bounds.west) * (spec.width - 1),
  (mercatorY(latitude) - mercatorY(spec.bounds.north)) / (mercatorY(spec.bounds.south) - mercatorY(spec.bounds.north)) * (spec.height - 1),
]

const rasterizePolygon = (mask, polygon, spec) => {
  const rings = polygon
    .map((ring) => ring.map((point) => projectPoint(point, spec)))
    .filter((ring) => ring.length >= 3)
  if (!rings.length) return
  const minY = Math.max(0, Math.floor(Math.min(...rings.flatMap((ring) => ring.map((point) => point[1])))))
  const maxY = Math.min(spec.height - 1, Math.ceil(Math.max(...rings.flatMap((ring) => ring.map((point) => point[1])))))
  for (let y = minY; y <= maxY; y += 1) {
    const scanY = y + .5
    const intersections = []
    rings.forEach((ring) => {
      for (let index = 0; index < ring.length; index += 1) {
        const a = ring[index]
        const b = ring[(index + 1) % ring.length]
        if ((a[1] <= scanY && b[1] > scanY) || (b[1] <= scanY && a[1] > scanY)) {
          intersections.push(a[0] + (scanY - a[1]) * (b[0] - a[0]) / (b[1] - a[1]))
        }
      }
    })
    intersections.sort((left, right) => left - right)
    for (let index = 0; index + 1 < intersections.length; index += 2) {
      const start = Math.max(0, Math.ceil(intersections[index]))
      const end = Math.min(spec.width - 1, Math.floor(intersections[index + 1]))
      for (let x = start; x <= end; x += 1) mask[y * spec.width + x] = 1
    }
  }
}

const buildMask = (features, spec) => {
  const mask = new Uint8Array(spec.width * spec.height)
  features.forEach((feature) => {
    const geometry = feature?.geometry
    if (!geometry) return
    if (geometry.type === 'Polygon') rasterizePolygon(mask, geometry.coordinates, spec)
    if (geometry.type === 'MultiPolygon') geometry.coordinates.forEach((polygon) => rasterizePolygon(mask, polygon, spec))
  })
  return mask
}

// A separable box blur gives the low-frequency, feathered footprint of a
// hillshade without loading a heavyweight raster library at runtime. Two
// passes are enough to dissolve the tiny GMBA slivers that read as noise when
// the map is zoomed in, while preserving the broad shape of each range.
const boxBlur = (source, width, height, radius, passes = 1) => {
  let input = source
  for (let pass = 0; pass < passes; pass += 1) {
    const horizontal = new Float32Array(width * height)
    const output = new Float32Array(width * height)
    const span = radius * 2 + 1
    for (let y = 0; y < height; y += 1) {
      let total = 0
      for (let x = -radius; x <= radius; x += 1) total += input[y * width + Math.max(0, Math.min(width - 1, x))]
      for (let x = 0; x < width; x += 1) {
        horizontal[y * width + x] = total / span
        const removeX = Math.max(0, x - radius)
        const addX = Math.min(width - 1, x + radius + 1)
        total += input[y * width + addX] - input[y * width + removeX]
      }
    }
    for (let x = 0; x < width; x += 1) {
      let total = 0
      for (let y = -radius; y <= radius; y += 1) total += horizontal[Math.max(0, Math.min(height - 1, y)) * width + x]
      for (let y = 0; y < height; y += 1) {
        output[y * width + x] = total / span
        const removeY = Math.max(0, y - radius)
        const addY = Math.min(height - 1, y + radius + 1)
        total += horizontal[addY * width + x] - horizontal[removeY * width + x]
      }
    }
    input = output
  }
  return input
}

const renderRelief = (features, spec) => {
  const png = new PNG({ width: spec.width, height: spec.height })
  const mask = buildMask(features, spec)
  const coverage = boxBlur(Float32Array.from(mask), spec.width, spec.height, spec.width > 1500 ? 8 : 5, 2)
  // A broader low-frequency surface provides a stable raised-mass signal;
  // the tighter coverage keeps the generalized range edges legible without
  // bringing back the original polygon outlines.
  const broadCoverage = boxBlur(Float32Array.from(mask), spec.width, spec.height, spec.width > 1500 ? 18 : 11, 2)
  for (let y = 0; y < spec.height; y += 1) {
    for (let x = 0; x < spec.width; x += 1) {
      const index = (y * spec.width + x) * 4
      // Remove isolated pinpricks while retaining a soft feather around the
      // generalized mountain footprint.
      const smoothed = coverage[y * spec.width + x]
      if (smoothed < .035) {
        png.data[index + 3] = 0
        continue
      }
      const footprint = clamp((smoothed - .035) / .28)
      const surface = (broadCoverage[y * spec.width + x] * .78) + (smoothed * .22)
      const left = broadCoverage[y * spec.width + Math.max(0, x - 4)]
      const right = broadCoverage[y * spec.width + Math.min(spec.width - 1, x + 4)]
      const up = broadCoverage[Math.max(0, y - 4) * spec.width + x]
      const down = broadCoverage[Math.min(spec.height - 1, y + 4) * spec.width + x]
      // Multidirectional light is the standard GIS compromise when a single
      // terrain surface is generalized: a dominant northwest source keeps
      // the map oriented, while a small northeast fill prevents hard one-sided
      // bands along long mountain polygons.
      const slopeX = (right - left) * .5
      const slopeY = (down - up) * .5
      const northwest = (-slopeX * .72 - slopeY * .64) * 4.8
      const northeastFill = (slopeX * .52 - slopeY * .8) * 2.2
      const directional = northwest * .76 + northeastFill * .24
      const shaded = clamp(.5 + directional + (surface - .35) * .08, 0, 1)
      const shadow = clamp((.5 - shaded) * 1.8)
      const highlight = clamp((shaded - .5) * 1.3)
      if (shadow >= highlight) {
        png.data[index] = 56
        png.data[index + 1] = 77
        png.data[index + 2] = 71
        png.data[index + 3] = Math.round(footprint * (.026 + shadow * .2) * 255)
      } else {
        png.data[index] = 226
        png.data[index + 1] = 235
        png.data[index + 2] = 226
        png.data[index + 3] = Math.round(footprint * (.018 + highlight * .12) * 255)
      }
    }
  }
  return png
}

const main = () => {
  if (!fs.existsSync(sourcePath)) throw new Error(`Missing mountain GeoJSON: ${sourcePath}`)
  const source = JSON.parse(fs.readFileSync(sourcePath, 'utf8'))
  const features = Array.isArray(source.features) ? source.features : []
  outputs.forEach((spec) => {
    fs.mkdirSync(path.dirname(spec.output), { recursive: true })
    fs.writeFileSync(spec.output, PNG.sync.write(renderRelief(features, spec)))
    console.log(`Wrote ${path.relative(root, spec.output)} (${spec.width}x${spec.height}).`)
  })
}

main()
