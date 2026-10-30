import fs from 'node:fs/promises'
import path from 'node:path'
import * as turf from '@turf/turf'

const outputPath = path.join(process.cwd(), 'public', 'data', 'oriental-stork-distribution-zones.geojson')
const data = JSON.parse(await fs.readFile(outputPath, 'utf8'))
const mergeIndices = new Set([0, 2])
const targets = data.features.filter((feature) => feature.properties?.id === 'wintering' && mergeIndices.has(feature.properties?.polygon_index))

if (targets.length !== mergeIndices.size || !turf.booleanIntersects(targets[0], targets[1])) {
  throw new Error('Expected the two Wuhan-area wintering polygons to intersect')
}

const merged = turf.union(turf.featureCollection(targets))
if (!merged) throw new Error('Wintering polygon union returned no geometry')

const firstTarget = targets[0]
merged.properties = {
  ...firstTarget.properties,
  polygon_index: 0,
  topology_status: 'overlapping_wuhan_polygons_dissolved',
  merged_polygon_indices: [...mergeIndices],
}

const features = []
let inserted = false
for (const feature of data.features) {
  const isTarget = feature.properties?.id === 'wintering' && mergeIndices.has(feature.properties?.polygon_index)
  if (isTarget) {
    if (!inserted) features.push(merged)
    inserted = true
  } else {
    features.push(feature)
  }
}

let winteringIndex = 0
for (const feature of features) {
  if (feature.properties?.id === 'wintering') feature.properties.polygon_index = winteringIndex++
}

await fs.writeFile(outputPath, `${JSON.stringify({ ...data, features }, null, 2)}\n`, 'utf8')
console.log(`Dissolved Wuhan wintering overlap: ${data.features.length} -> ${features.length} features`)
console.log(`Merged geometry: ${merged.geometry.type}`)
