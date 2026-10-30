import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const dataDir = path.join(root, 'public', 'data')

const readJson = (name) => JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8'))
const writeJson = (name, value) => fs.writeFileSync(path.join(dataDir, name), `${JSON.stringify(value, null, 2)}\n`, 'utf8')

const lakes = readJson('lakes-major.geojson')
const rivers = readJson('rivers-major.geojson')

const waterFeatures = [
  ...lakes.features.map((feature) => ({
    ...feature,
    properties: {
      ...feature.properties,
      hydro_kind: 'permanent_water_surface',
      source_layer: 'lakes-major.geojson',
      boundary_status: 'derived_local_dataset',
    },
  })),
  ...rivers.features.map((feature) => ({
    ...feature,
    properties: {
      ...feature.properties,
      hydro_kind: 'major_river',
      source_layer: 'rivers-major.geojson',
      boundary_status: 'derived_local_dataset',
    },
  })),
]

writeJson('water-bodies.geojson', {
  type: 'FeatureCollection',
  metadata: {
    title: 'Yellow River study-area permanent water and major rivers',
    source: ['HYDA-derived named lake polygons', 'local major-river layer'],
    input_crs: 'CGCS2000 geographic / WGS84 geographic as provided by local exports',
    render_crs: 'EPSG:4326',
    scope: 'Permanent water surfaces and major rivers only; not a complete wetland inventory',
    generated_at: new Date().toISOString(),
  },
  features: waterFeatures,
})

writeJson('wetlands-official.geojson', {
  type: 'FeatureCollection',
  metadata: {
    title: 'Official wetland boundaries pending manual import',
    status: 'pending_manual_import_and_verification',
    scope: 'This placeholder intentionally contains no geometries until an authoritative boundary source and licence are verified.',
    expected_crs: 'EPSG:4326',
    next_sources: ['Ramsar Sites Information Service', 'China national important wetland catalogue', 'provincial wetland inventories'],
    generated_at: new Date().toISOString(),
  },
  features: [],
})

writeJson('amap-aoi-boundaries.geojson', {
  type: 'FeatureCollection',
  metadata: {
    title: 'AMap AOI boundaries pending permission and review',
    status: 'pending_permission_and_manual_verification',
    source_crs: 'GCJ-02',
    render_crs: null,
    scope: 'Placeholder only. AOI boundaries are fetched for selected POI IDs and never treated as a complete water/wetland inventory.',
    generated_at: new Date().toISOString(),
  },
  features: [],
})

console.log(`water-bodies.geojson: ${waterFeatures.length} features`)
console.log('wetlands-official.geojson: 0 features (awaiting authoritative boundary import)')
console.log('amap-aoi-boundaries.geojson: 0 features (awaiting selected POI IDs and permission)')
