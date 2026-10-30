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
      if (!match || process.env[match[1]]) continue
      process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '')
    }
  } catch {
    // A local env file is optional when running the preview command.
  }
}
await loadLocalEnv()

const key = resolveAmapWebKey(loadAmapCredentialsSync(root))
const endpoint = process.env.AMAP_TEXT_ENDPOINT || 'https://restapi.amap.com/v5/place/text'
const names = (process.env.AMAP_PRIORITY_NAMES || [
  '扎陵湖', '鄂陵湖', '乌梁素海', '运城盐湖', '黄河三角洲', '东平湖', '白云湖',
  '宿鸭湖水库', '洽川黄河湿地', '民权黄河故道', '青铜峡库区湿地', '银川黄河外滩',
  '包头黄河湿地', '三门峡黄河湿地', '新乡黄河湿地', '兰州黄河湿地',
].join(',')).split(',').map((value) => value.trim()).filter(Boolean)
const bounds = { west: 90, south: 32, east: 120, north: 44 }
const timestamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-')
const rawDir = path.join(root, 'data', 'raw', 'amap-priority', timestamp)

if (!key) {
  console.log('AMAP_WEB_KEY is not set; no network request was made.')
  process.exit(0)
}
await fs.mkdir(rawDir, { recursive: true })

const requestJson = async (name) => {
  const params = new URLSearchParams({ key, keywords: name, page_size: '25', page_num: '1', extensions: 'all', output: 'json' })
  const response = await fetch(`${endpoint}?${params}`, { headers: { accept: 'application/json' } })
  const body = await response.json()
  if (!response.ok || (body.status && !['1', '0', 1, 0].includes(body.status))) throw new Error(body.info || `HTTP ${response.status}`)
  return body
}

const recordsById = new Map()
for (const name of names) {
  try {
    const response = await requestJson(name)
    await fs.writeFile(path.join(rawDir, `${name}.json`), `${JSON.stringify({ name, response }, null, 2)}\n`, 'utf8')
    for (const poi of Array.isArray(response.pois) ? response.pois : []) {
      const [lon, lat] = String(poi.location || '').split(',').map(Number)
      if (!Number.isFinite(lon) || !Number.isFinite(lat) || lon < bounds.west || lon > bounds.east || lat < bounds.south || lat > bounds.north) continue
      const record = {
        id: poi.id || null,
        name: poi.name || null,
        type: poi.type || null,
        typecode: poi.typecode || null,
        location: [lon, lat],
        pname: poi.pname || null,
        cityname: poi.cityname || null,
        adname: poi.adname || null,
        address: poi.address || null,
        keyword: `priority:${name}`,
        source: 'AMAP Place Text Search API',
        source_crs: 'GCJ-02',
        boundary_status: 'point_only_unverified',
      }
      const id = record.id || `${record.name}|${record.location.join(',')}`
      if (!recordsById.has(id)) recordsById.set(id, record)
    }
  } catch (error) {
    await fs.writeFile(path.join(rawDir, `${name}-error.json`), `${JSON.stringify({ name, error: error.message }, null, 2)}\n`, 'utf8')
  }
}

const outputPath = path.join(root, 'public', 'data', 'amap-hydro-pois.json')
let existing = { records: [], metadata: {} }
try { existing = JSON.parse(await fs.readFile(outputPath, 'utf8')) } catch { /* First priority run. */ }
for (const record of Array.isArray(existing.records) ? existing.records : []) {
  const id = record.id || `${record.name}|${record.location?.join(',')}`
  if (id && !recordsById.has(id)) recordsById.set(id, record)
}

const output = {
  metadata: {
    ...existing.metadata,
    priority_source: 'AMap Place Text Search API',
    priority_names: names,
    priority_request_count: names.length,
    priority_raw_directory: path.relative(root, rawDir),
    generated_at: new Date().toISOString(),
    note: 'Priority name results are merged for enrichment only; validate against authoritative geometry before scientific use.',
  },
  records: [...recordsById.values()],
}
await fs.writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8')
console.log(`Merged ${recordsById.size} unique AMap points after ${names.length} priority queries.`)
