import fs from 'node:fs'
import path from 'node:path'
import { area, simplify } from '@turf/turf'

const root = path.resolve(import.meta.dirname, '..')
const sourcePath = path.join(root, 'public', 'data', 'east-asia-context-merged.geojson')
const chinaBoundaryPath = path.join(root, 'public', 'data', 'china-national-land-boundary.geojson')
const outputPath = path.join(root, 'public', 'data', 'east-asia-overview.geojson')
const source = JSON.parse(fs.readFileSync(sourcePath, 'utf8'))
const chinaBoundary = JSON.parse(fs.readFileSync(chinaBoundaryPath, 'utf8'))
const excludedCountryPolygonNames = new Set(['中华人民共和国', '中华民国', '香港', '澳门'])

const tolerances = {
  land: 0.12,
  countries: 0.12,
  coastline: 0.08,
  lakes: 0.08,
  'yellow-river-basin': 0.08,
  'yellow-river-network': 0.10,
  'study-frame': 0,
}

const features = source.features
  .filter((feature) => {
    const layer = feature.properties?.layer
    if (!(layer in tolerances)) return false
    if (layer === 'countries' && excludedCountryPolygonNames.has(feature.properties?.name)) return false
    if (layer === 'yellow-river-network') return feature.properties?.name === '黄河'
    if (layer === 'land') return area(feature) > 1.5e9
    if (layer === 'lakes') return area(feature) > 2e8
    return true
  })
  .map((feature) => tolerances[feature.properties.layer]
    ? simplify(feature, { tolerance: tolerances[feature.properties.layer], highQuality: false, mutate: false })
    : feature)

features.push(...(chinaBoundary.features || []))

fs.writeFileSync(outputPath, JSON.stringify({
  type: 'FeatureCollection',
  name: 'east-asia-overview',
  features,
}))

console.log(`Wrote ${features.length} overview features to ${outputPath}`)
