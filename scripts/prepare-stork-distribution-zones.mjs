import fs from 'node:fs/promises'
import path from 'node:path'
import * as turf from '@turf/turf'

const root = process.cwd()
const rangePath = path.join(root, '候鸟迁徙', '东方白鹳', '东方白鹳_范围_GBIF观测.geojson')
const routePath = path.join(root, '候鸟迁徙', '东方白鹳', '东方白鹳_迁徙路径.geojson')
const routeCsvPath = path.join(root, '候鸟迁徙', '东方白鹳', '东方白鹳_迁徙路径.csv')
const outputPath = path.join(root, 'public', 'data', 'oriental-stork-distribution-zones.geojson')
const routeOutputPath = path.join(root, 'public', 'data', 'oriental-stork-migration-routes.geojson')

const readJson = async (filePath) => JSON.parse((await fs.readFile(filePath, 'utf8')).replace(/^\uFEFF/, ''))
const range = await readJson(rangePath)
const routes = await readJson(routePath)
const routeRows = (await fs.readFile(routeCsvPath, 'utf8')).replace(/^\uFEFF/, '').trim().split(/\r?\n/).slice(1).map((line) => {
  const [routeId, routeName, routeDesc, seq, lon, lat, vertexLabel] = line.split(',')
  return { routeId, routeName, routeDesc, seq: Number(seq), lon: Number(lon), lat: Number(lat), vertexLabel }
})
const byRange = new Map(range.features.map((feature) => [feature.properties?.range_id, feature]))

const smooth = (feature, tolerance = 0.18) => {
  const simplified = turf.simplify(feature, { tolerance, highQuality: true, mutate: false })
  // A small positive/negative buffer removes digitizing spikes while preserving the observed footprint.
  const softened = turf.buffer(simplified, 7, { units: 'kilometers', steps: 8 })
  return softened ? turf.buffer(softened, -7, { units: 'kilometers', steps: 8 }) || simplified : simplified
}

const intersect = (base, mask) => {
  if (!base) return null
  try {
    return turf.intersect(turf.featureCollection([base, mask]))
  } catch {
    return null
  }
}

const polygon = (coordinates) => turf.polygon([coordinates.concat([coordinates[0]])])

// These envelopes are control shapes digitized from the supplied reference image.
// They constrain the GBIF-derived footprint without inventing a new distribution.
const breedingEastMask = polygon([
  [119.2, 39.4], [125.2, 40.3], [130.1, 39.8], [136.6, 42.0],
  [140.2, 46.0], [138.0, 52.8], [132.2, 54.1], [126.7, 51.4],
  [121.5, 49.4], [117.8, 45.0],
])
const breedingWestMask = polygon([
  [108.1, 40.8], [115.6, 40.4], [121.3, 43.8], [119.0, 48.4],
  [112.4, 48.6], [108.2, 46.2],
])
const winterMask = polygon([
  [106.0, 24.5], [114.0, 25.3], [122.2, 27.0], [129.8, 32.0],
  [128.0, 38.7], [121.0, 42.0], [113.2, 41.0], [106.0, 36.2],
])

const breedingBase = byRange.get('breeding')
const winterBase = byRange.get('wintering')
const breedingParts = [breedingWestMask, breedingEastMask]
  .map((mask) => intersect(breedingBase, mask))
  .filter(Boolean)
  .map((feature) => smooth(feature, 0.34))
const breeding = breedingParts.length === 1
  ? breedingParts[0]
  : turf.union(turf.featureCollection(breedingParts))

const winter = smooth(intersect(winterBase, winterMask) || winterBase, 0.34)

const routeFeatures = routes.features.filter((feature) => feature.geometry?.type === 'LineString')
const widths = { R1: 145, R2: 115, R3: 95 }
const corridors = routeFeatures
  .map((route) => turf.buffer(route, widths[route.properties?.route_id] || 110, { units: 'kilometers', steps: 12 }))
  .filter(Boolean)
let passage = corridors.shift()
for (const corridor of corridors) passage = turf.union(turf.featureCollection([passage, corridor]))
passage = smooth(passage, 0.24)

const feature = (id, label, geometry, method, color) => ({
  type: 'Feature',
  properties: {
    id,
    label,
    color,
    source_basis: 'GBIF seasonal range + reference-image cartographic adjustment',
    geometry_status: 'schematic_adjusted',
    method,
    is_legal_boundary: false,
    is_individual_gps_track: false,
  },
  geometry: geometry.geometry,
})

const output = {
  type: 'FeatureCollection',
  features: [
    feature('passage', '迁徙经过区', passage, 'R1/R2/R3 route buffers unioned and smoothed', '#3fc9a5'),
    feature('breeding', '繁殖区', breeding, 'GBIF breeding polygon clipped by reference-image envelopes and smoothed', '#e58b7f'),
    feature('nonBreeding', '非繁殖区', winter, 'GBIF wintering polygon clipped by reference-image envelope and smoothed', '#7394bd'),
  ],
}
await fs.mkdir(path.dirname(outputPath), { recursive: true })
await fs.writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8')
const routeOutput = {
  type: 'FeatureCollection',
  features: routes.features.map((route) => {
    const routeId = route.properties?.route_id
    const vertices = routeRows.filter((row) => row.routeId === routeId).sort((a, b) => a.seq - b.seq)
    const rawCoordinates = route.geometry.coordinates
    const samplesPerSegment = 14
    const displayCoordinates = []
    for (let index = 0; index < rawCoordinates.length - 1; index += 1) {
      const p0 = rawCoordinates[Math.max(0, index - 1)]
      const p1 = rawCoordinates[index]
      const p2 = rawCoordinates[index + 1]
      const p3 = rawCoordinates[Math.min(rawCoordinates.length - 1, index + 2)]
      for (let step = 0; step < samplesPerSegment; step += 1) {
        const t = step / samplesPerSegment
        const t2 = t * t
        const t3 = t2 * t
        displayCoordinates.push([0, 1].map((axis) => 0.5 * ((2 * p1[axis]) + (-p0[axis] + p2[axis]) * t + (2 * p0[axis] - 5 * p1[axis] + 4 * p2[axis] - p3[axis]) * t2 + (-p0[axis] + 3 * p1[axis] - 3 * p2[axis] + p3[axis]) * t3)))
      }
    }
    displayCoordinates.push(rawCoordinates.at(-1))
    const cumulativeKm = [0]
    for (let index = 1; index < displayCoordinates.length; index += 1) {
      cumulativeKm.push(cumulativeKm.at(-1) + turf.distance(displayCoordinates[index - 1], displayCoordinates[index], { units: 'kilometers' }))
    }
    const totalDistanceKm = cumulativeKm.at(-1)
    const enrichedVertices = vertices.map(({ seq, lon, lat, vertexLabel }, index) => {
      const sampleIndex = Math.min(displayCoordinates.length - 1, index * samplesPerSegment)
      return { seq, lon, lat, label: vertexLabel, distance_km: Math.round(cumulativeKm[sampleIndex]), route_progress: Number((cumulativeKm[sampleIndex] / totalDistanceKm).toFixed(5)) }
    })
    return {
      ...route,
      properties: {
        ...route.properties,
        role: routeId === 'R1' ? 'primary' : 'secondary',
        geometry_status: 'representative_route_not_gps_track',
        total_distance_km: Math.round(totalDistanceKm),
        display_coordinates: displayCoordinates.map(([lon, lat]) => [Number(lon.toFixed(5)), Number(lat.toFixed(5))]),
        cumulative_km: cumulativeKm.map((distance) => Number(distance.toFixed(2))),
        vertices: enrichedVertices,
      },
    }
  }),
}
await fs.writeFile(routeOutputPath, `${JSON.stringify(routeOutput, null, 2)}\n`, 'utf8')
console.log(`Wrote ${outputPath}`)
console.log(`Wrote ${routeOutputPath}`)
console.log(`Features: ${output.features.length}; breeding parts: ${breedingParts.length}; routes: ${routeFeatures.length}`)
