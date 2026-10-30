import fs from 'node:fs'
import path from 'node:path'
import {
  area,
  featureCollection,
  lineString,
  polygon,
  simplify,
  union,
} from '@turf/turf'

const root = path.resolve(import.meta.dirname, '..')
const sourcePath = path.join(root, '地图基本底图数据', '东亚概览', '备份', '100000_full.json')
const outputPath = path.join(root, 'public', 'data', 'china-national-land-boundary.geojson')
const sourceUrl = 'https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json'

// The mainland exterior is an ordered ring. These anchors identify the two
// places where the land boundary reaches the sea, so the coastal half of the
// ring can be removed instead of being rendered as a closed national border.
const vietnamCoastTerminus = [108.05, 21.55]
const dprkCoastTerminus = [124.35, 39.85]

const squaredDistance = (a, b) => ((a[0] - b[0]) ** 2) + ((a[1] - b[1]) ** 2)
const nearestCoordinateIndex = (coordinates, target) => coordinates.reduce((best, coordinate, index) => (
  squaredDistance(coordinate, target) < best.distance
    ? { index, distance: squaredDistance(coordinate, target) }
    : best
), { index: 0, distance: Number.POSITIVE_INFINITY }).index

const pathBetween = (coordinates, startIndex, endIndex) => (
  startIndex <= endIndex
    ? coordinates.slice(startIndex, endIndex + 1)
    : [...coordinates.slice(startIndex), ...coordinates.slice(0, endIndex + 1)]
)

const boundsOf = (coordinates) => coordinates.reduce((bounds, [longitude, latitude]) => ({
  minLongitude: Math.min(bounds.minLongitude, longitude),
  minLatitude: Math.min(bounds.minLatitude, latitude),
  maxLongitude: Math.max(bounds.maxLongitude, longitude),
  maxLatitude: Math.max(bounds.maxLatitude, latitude),
}), {
  minLongitude: Number.POSITIVE_INFINITY,
  minLatitude: Number.POSITIVE_INFINITY,
  maxLongitude: Number.NEGATIVE_INFINITY,
  maxLatitude: Number.NEGATIVE_INFINITY,
})

if (!fs.existsSync(sourcePath)) {
  throw new Error(`Missing province source backup: ${sourcePath}. Run npm run prepare:east-asia-provinces first.`)
}

const source = JSON.parse(fs.readFileSync(sourcePath, 'utf8'))
const mainlandProvinceFeatures = (source.features || []).filter((feature) => {
  const adcode = Number(feature.properties?.adcode)
  return Number.isFinite(adcode)
    && adcode < 700000
    && feature.properties?.level === 'province'
    && feature.geometry
})

if (mainlandProvinceFeatures.length !== 31) {
  throw new Error(`Expected 31 mainland province-level features, received ${mainlandProvinceFeatures.length}.`)
}

const dissolved = union(featureCollection(mainlandProvinceFeatures))
const polygons = dissolved.geometry.type === 'Polygon'
  ? [dissolved.geometry.coordinates]
  : dissolved.geometry.coordinates
const mainlandPolygon = polygons
  .map((coordinates) => polygon(coordinates))
  .sort((a, b) => area(b) - area(a))[0]

if (!mainlandPolygon) throw new Error('Unable to dissolve the mainland province geometries.')

const exterior = mainlandPolygon.geometry.coordinates[0].slice(0, -1)
const vietnamIndex = nearestCoordinateIndex(exterior, vietnamCoastTerminus)
const dprkIndex = nearestCoordinateIndex(exterior, dprkCoastTerminus)
const candidatePaths = [
  pathBetween(exterior, vietnamIndex, dprkIndex),
  pathBetween(exterior, dprkIndex, vietnamIndex).reverse(),
]

// The land route reaches China's far-western border; the coastal route does
// not. Selecting by western extent is stable even if the ring direction or
// source vertex ordering changes.
const landBoundaryCoordinates = candidatePaths
  .map((coordinates) => ({ coordinates, bounds: boundsOf(coordinates) }))
  .sort((a, b) => a.bounds.minLongitude - b.bounds.minLongitude)[0].coordinates
const simplified = simplify(lineString(landBoundaryCoordinates), {
  tolerance: 0.012,
  highQuality: true,
  mutate: false,
})

const output = {
  type: 'FeatureCollection',
  name: 'china-national-land-boundary',
  features: [{
    type: 'Feature',
    properties: {
      layer: 'china-national-land-boundary',
      name: '中华人民共和国陆地国界',
      source: sourceUrl,
      source_geometry: 'dissolved mainland province exterior',
      coastline_treatment: 'open line between the China-Vietnam and China-DPRK coastal termini',
      cartographic_use: 'regional overview only; not for surveying or legal measurement',
    },
    geometry: simplified.geometry,
  }],
}

fs.mkdirSync(path.dirname(outputPath), { recursive: true })
fs.writeFileSync(outputPath, `${JSON.stringify(output)}\n`)

const outputCoordinates = output.features[0].geometry.coordinates
const outputBounds = boundsOf(outputCoordinates)
if (outputCoordinates.length < 100 || outputBounds.minLongitude > 75 || outputBounds.maxLatitude < 50) {
  throw new Error('Generated land boundary failed extent or detail validation.')
}

console.log(`Wrote ${outputCoordinates.length} land-boundary vertices to ${outputPath}`)
