import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

const root = process.cwd()
const input = process.argv.find((arg) => arg.startsWith('--input='))?.slice(8) || 'public/data/amap-hydro-pois.json'
const output = process.argv.find((arg) => arg.startsWith('--output='))?.slice(9) || 'public/data/amap-hydro-pois-wgs84.geojson'
const inputPath = path.resolve(root, input)
try {
  await fs.access(inputPath)
} catch {
  console.log(`Input file not found: ${input}. Fetch AMap discovery points first; no output was written.`)
  process.exit(0)
}
const source = JSON.parse(await fs.readFile(inputPath, 'utf8'))

const PI = Math.PI
const AXIS = 6378245.0
const EE = 0.00669342162296594323
const outOfChina = (lon, lat) => lon < 72.004 || lon > 137.8347 || lat < 0.8293 || lat > 55.8271
const transformLat = (x, y) => {
  let ret = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x))
  ret += (20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2 / 3
  ret += (20 * Math.sin(y * PI) + 40 * Math.sin(y / 3 * PI)) * 2 / 3
  ret += (160 * Math.sin(y / 12 * PI) + 320 * Math.sin(y * PI / 30)) * 2 / 3
  return ret
}
const transformLon = (x, y) => {
  let ret = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x))
  ret += (20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2 / 3
  ret += (20 * Math.sin(x * PI) + 40 * Math.sin(x / 3 * PI)) * 2 / 3
  ret += (150 * Math.sin(x / 12 * PI) + 300 * Math.sin(x / 30 * PI)) * 2 / 3
  return ret
}
const wgs84ToGcj02 = ([lon, lat]) => {
  if (outOfChina(lon, lat)) return [lon, lat]
  const dLat = transformLat(lon - 105, lat - 35)
  const dLon = transformLon(lon - 105, lat - 35)
  const radLat = lat / 180 * PI
  let magic = Math.sin(radLat)
  magic = 1 - EE * magic * magic
  const sqrtMagic = Math.sqrt(magic)
  const mgLat = lat + (dLat * 180) / ((AXIS * (1 - EE)) / (magic * sqrtMagic) * PI)
  const mgLon = lon + (dLon * 180) / (AXIS / sqrtMagic * Math.cos(radLat) * PI)
  return [mgLon, mgLat]
}
const inverseGcj02 = (point) => {
  const guess = point
  const moved = wgs84ToGcj02(guess)
  return [point[0] * 2 - moved[0], point[1] * 2 - moved[1]]
}

const records = Array.isArray(source.records) ? source.records : []
const features = records.map((record) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: inverseGcj02(record.location) },
  properties: {
    ...record,
    location: undefined,
    source_crs: 'GCJ-02',
    render_crs: 'EPSG:4326',
    transform_method: 'approximate_inverse_gcj02_local',
    boundary_status: 'point_only_unverified',
  },
})).map((feature) => {
  delete feature.properties.location
  return feature
})

const result = {
  type: 'FeatureCollection',
  metadata: {
    ...source.metadata,
    source_crs: 'GCJ-02',
    render_crs: 'EPSG:4326',
    status: 'coordinate_normalized_unverified',
    transform_method: 'approximate_inverse_gcj02_local',
    note: 'Approximate inverse transform for display triage only; validate against WGS84/CGCS2000 authoritative geometry before scientific use.',
    generated_at: new Date().toISOString(),
  },
  features,
}
await fs.writeFile(path.resolve(root, output), `${JSON.stringify(result, null, 2)}\n`, 'utf8')
console.log(`Saved ${features.length} normalized AMap points to ${output}`)
