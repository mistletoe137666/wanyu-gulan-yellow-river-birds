import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { loadAmapCredentialsSync, resolveAmapWebKey } from './lib/amap-credentials.mjs'

const root = process.cwd()
const loadLocalEnv = async () => {
  try {
    const text = await fs.readFile(path.join(root, '.env.local'), 'utf8')
    for (const line of text.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)
      if (!match || match[1].startsWith('#') || process.env[match[1]]) continue
      process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '')
    }
  } catch {
    // A missing local env file is expected when running without credentials.
  }
}
await loadLocalEnv()
const key = resolveAmapWebKey(loadAmapCredentialsSync(root))
const detailEndpoint = process.env.AMAP_DETAIL_ENDPOINT || 'https://restapi.amap.com/v3/place/detail'
const aoiEndpoint = process.env.AMAP_AOI_ENDPOINT || 'https://restapi.amap.com/v5/aoi/polyline'
const ids = [
  ...process.argv.filter((arg) => arg.startsWith('--id=')).map((arg) => arg.slice(5)),
  ...(process.env.AMAP_AOI_IDS || '').split(',').map((id) => id.trim()).filter(Boolean),
]

if (!key) {
  console.log('AMAP_WEB_KEY is not set; no network request was made.')
  console.log('Set a newly rotated, IP/domain-restricted key before fetching AOI boundaries.')
  process.exit(0)
}
if (!ids.length) {
  console.log('No POI IDs supplied; use --id=Bxxxxxxxxxx or AMAP_AOI_IDS=id1,id2.')
  process.exit(0)
}

const timestamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-')
const rawDir = path.join(root, 'data', 'raw', 'amap-aoi', timestamp)
await fs.mkdir(rawDir, { recursive: true })

const requestJson = async (endpoint, params) => {
  const url = `${endpoint}?${new URLSearchParams({ ...params, key, output: 'json' })}`
  const response = await fetch(url, { headers: { accept: 'application/json' } })
  const body = await response.json()
  if (!response.ok || (body.status && !['1', '0', 1, 0].includes(body.status))) throw new Error(body.info || `HTTP ${response.status}`)
  return body
}
const redactSecrets = (value) => JSON.parse(JSON.stringify(value, (name, item) => ['key', 'sec_code', 'security_code'].includes(name) ? '[redacted]' : item))

const parsePoint = (value) => {
  const [lon, lat] = String(value).split(',').map(Number)
  return Number.isFinite(lon) && Number.isFinite(lat) ? [lon, lat] : null
}

const parsePolyline = (polyline) => {
  const rings = String(polyline || '').split('|').map((ring) => ring
    .split('_')
    .map(parsePoint)
    .filter(Boolean))
    .filter((ring) => ring.length >= 3)
  if (!rings.length) return null
  const closedRings = rings.map((ring) => {
    const first = ring[0]
    const last = ring.at(-1)
    return first[0] === last[0] && first[1] === last[1] ? ring : [...ring, first]
  })
  return closedRings.length === 1
    ? { type: 'Polygon', coordinates: [closedRings[0]] }
    : { type: 'MultiPolygon', coordinates: closedRings.map((ring) => [ring]) }
}

const features = []
for (const id of [...new Set(ids)]) {
  try {
    const detail = await requestJson(detailEndpoint, { id, extensions: 'all' })
    const detailPoi = detail.pois?.[0] || detail.poi || {}
    const aoi = await requestJson(aoiEndpoint, { id })
    const aoiRecord = aoi.aois?.[0] || {}
    const geometry = parsePolyline(aoiRecord.polyline)
    await fs.writeFile(path.join(rawDir, `${id}.json`), `${JSON.stringify({ id, detail: redactSecrets(detail), aoi: redactSecrets(aoi) }, null, 2)}\n`, 'utf8')
    if (!geometry) continue
    features.push({
      type: 'Feature',
      geometry,
      properties: {
        id,
        name: aoiRecord.name || detailPoi.name || null,
        type: aoiRecord.type || detailPoi.type || null,
        typecode: aoiRecord.typecode || detailPoi.typecode || null,
        location: aoiRecord.location || detailPoi.location || null,
        pname: aoiRecord.pname || detailPoi.pname || null,
        cityname: aoiRecord.cityname || detailPoi.cityname || null,
        adname: aoiRecord.adname || detailPoi.adname || null,
        source: 'AMap AOI Boundary API',
        source_crs: 'GCJ-02',
        render_crs: null,
        boundary_status: 'aoi_returned_unverified',
        verification_required: true,
      },
    })
  } catch (error) {
    await fs.writeFile(path.join(rawDir, `${id}-error.json`), `${JSON.stringify({ id, error: error.message }, null, 2)}\n`, 'utf8')
  }
}

const output = {
  type: 'FeatureCollection',
  metadata: {
    title: 'Selected AMap AOI boundaries',
    source: 'AMap Place Detail and AOI Boundary APIs',
    source_crs: 'GCJ-02',
    render_crs: null,
    status: 'returned_unverified',
    requested_ids: [...new Set(ids)],
    generated_at: new Date().toISOString(),
    raw_directory: path.relative(root, rawDir),
    note: 'AOI geometry is not a complete water/wetland inventory. Validate geometry, licensing and coordinate alignment before use.',
  },
  features,
}
await fs.writeFile(path.join(root, 'public', 'data', 'amap-aoi-boundaries.geojson'), `${JSON.stringify(output, null, 2)}\n`, 'utf8')
console.log(`Saved ${features.length} AOI boundaries from ${ids.length} requested IDs.`)
