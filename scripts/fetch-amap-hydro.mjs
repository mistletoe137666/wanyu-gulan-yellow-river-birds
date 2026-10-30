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
    // A missing local env file is expected when running in preview mode.
  }
}
await loadLocalEnv()
const studyBounds = { west: 90, south: 32, east: 120, north: 44 }
const key = resolveAmapWebKey(loadAmapCredentialsSync(root))
const placeEndpoint = process.env.AMAP_PLACE_ENDPOINT || 'https://restapi.amap.com/v5/place/polygon'
const keywords = (process.env.AMAP_HYDRO_KEYWORDS || '湖,湿地,水库').split(',').map((value) => value.trim()).filter(Boolean)
const pageSize = Math.min(Math.max(Number(process.env.AMAP_PAGE_SIZE || 25), 1), 25)
const maxPages = Math.min(Math.max(Number(process.env.AMAP_MAX_PAGES || 8), 1), 8)
const stepLon = Math.max(Number(process.env.AMAP_GRID_STEP_LON || 5), 1)
const stepLat = Math.max(Number(process.env.AMAP_GRID_STEP_LAT || 2), 1)
const delayMs = Math.max(Number(process.env.AMAP_REQUEST_DELAY_MS || 300), 0)
const args = new Set(process.argv.slice(2))

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const timestamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-')

const grid = []
for (let west = studyBounds.west; west < studyBounds.east; west += stepLon) {
  for (let south = studyBounds.south; south < studyBounds.north; south += stepLat) {
    grid.push({
      west,
      south,
      east: Math.min(west + stepLon, studyBounds.east),
      north: Math.min(south + stepLat, studyBounds.north),
    })
  }
}

if (args.has('--preview') || args.has('--dry-run')) {
  console.log(JSON.stringify({ studyBounds, gridCells: grid.length, keywords, pageSize, maxPages, placeEndpoint }, null, 2))
  process.exit(0)
}

if (!key) {
  console.log('AMAP_WEB_KEY is not set; no network request was made.')
  console.log('Set a newly rotated, IP/domain-restricted key in the environment, then run: node scripts/fetch-amap-hydro.mjs')
  process.exit(0)
}

const rawDir = path.join(root, 'data', 'raw', 'amap-hydro', timestamp)
await fs.mkdir(rawDir, { recursive: true })

const requestJson = async (url, attempt = 1) => {
  try {
    const response = await fetch(url, { headers: { accept: 'application/json' } })
    const body = await response.json()
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    if (body.status && body.status !== '1' && body.status !== 1 && body.status !== '0') throw new Error(body.info || 'AMap returned an error')
    return body
  } catch (error) {
    if (attempt >= 3) throw error
    await sleep(attempt * 1000)
    return requestJson(url, attempt + 1)
  }
}

const normalizePoi = (poi, keyword, cell) => {
  const [lon, lat] = String(poi.location || '').split(',').map(Number)
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null
  return {
    id: poi.id || null,
    name: poi.name || null,
    type: poi.type || null,
    typecode: poi.typecode || null,
    location: [lon, lat],
    pname: poi.pname || null,
    cityname: poi.cityname || null,
    adname: poi.adname || null,
    address: poi.address || null,
    keyword,
    query_cell: cell,
    source: 'AMAP Place Search',
    source_crs: 'GCJ-02',
    boundary_status: 'point_only_unverified',
  }
}

const recordsById = new Map()
let requestCount = 0
let failedRequests = 0

for (const keyword of keywords) {
  for (const cell of grid) {
    const polygon = `${cell.west},${cell.south};${cell.east},${cell.south};${cell.east},${cell.north};${cell.west},${cell.north}`
    for (let page = 1; page <= maxPages; page += 1) {
      const params = new URLSearchParams({
        key,
        keywords: keyword,
        polygon,
        page_size: String(pageSize),
        page_num: String(page),
        extensions: 'all',
        output: 'json',
      })
      const url = `${placeEndpoint}?${params}`
      requestCount += 1
      try {
        const body = await requestJson(url)
        await fs.writeFile(path.join(rawDir, `request-${String(requestCount).padStart(4, '0')}.json`), `${JSON.stringify({ keyword, cell, page, response: body }, null, 2)}\n`, 'utf8')
        const pois = Array.isArray(body.pois) ? body.pois : []
        for (const poi of pois) {
          const normalized = normalizePoi(poi, keyword, cell)
          if (!normalized) continue
          const id = normalized.id || `${normalized.name}|${normalized.location.join(',')}`
          if (!recordsById.has(id)) recordsById.set(id, normalized)
        }
        if (pois.length < pageSize) break
      } catch (error) {
        failedRequests += 1
        await fs.writeFile(path.join(rawDir, `request-${String(requestCount).padStart(4, '0')}-error.json`), `${JSON.stringify({ keyword, cell, page, error: error.message }, null, 2)}\n`, 'utf8')
        break
      }
      await sleep(delayMs)
    }
  }
}

const output = {
  metadata: {
    title: 'AMap hydrography discovery points',
    source: 'AMap Place Search API',
    source_url: placeEndpoint,
    source_crs: 'GCJ-02',
    render_crs: null,
    status: 'discovery_only_unverified',
    study_bounds: studyBounds,
    query_keywords: keywords,
    grid_cells: grid.length,
    request_count: requestCount,
    failed_requests: failedRequests,
    max_results_per_query: 200,
    generated_at: new Date().toISOString(),
    note: 'POI points are not complete water or wetland boundaries. Validate against authoritative geometry before rendering as scientific data.',
    raw_directory: path.relative(root, rawDir),
  },
  records: [...recordsById.values()],
}

await fs.writeFile(path.join(root, 'public', 'data', 'amap-hydro-pois.json'), `${JSON.stringify(output, null, 2)}\n`, 'utf8')
console.log(`Saved ${output.records.length} unique AMap points from ${requestCount} requests.`)
