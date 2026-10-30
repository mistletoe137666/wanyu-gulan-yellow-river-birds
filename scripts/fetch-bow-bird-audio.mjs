import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const birdsPath = path.join(root, 'src', 'data', 'birds.json')
const processedBirdsPath = path.join(root, 'project-data', 'birds', 'processed', 'birds.json')
const sourceDir = path.join(root, 'project-data', 'birds', 'audio', 'source')
const metadataDir = path.join(root, 'project-data', 'birds', 'audio', 'metadata')
const publicDir = path.join(root, 'public', 'assets', 'birds', 'audio')
const manifestPath = path.join(root, 'project-data', 'birds', 'processed', 'bird-audio-manifest.json')
const auditPath = path.join(root, 'project-data', 'birds', 'audit', 'bird-audio-audit.csv')
const taxonomyEndpoint = 'https://birdsoftheworld.org/bow/api/v1/taxa?limit=100&q='
const delayMs = Number(process.env.BOW_AUDIO_DELAY_MS || 700)
const dryRun = process.argv.includes('--dry-run')
const onlyMissing = process.argv.includes('--only-missing')
const limitArg = process.argv.find((arg) => arg.startsWith('--limit='))
const limit = limitArg ? Number(limitArg.slice('--limit='.length)) : Infinity

const headers = {
  accept: 'application/json,text/html;q=0.9,*/*;q=0.8',
  'user-agent': 'Yellow-River-Bird-Atlas/1.0 (authorized audio archive)',
}

// BOW follows its current taxonomy, while the project's 8.22 workbook keeps
// several older combinations. These aliases are used only to resolve the
// same biological species, not to change the project's displayed names.
const taxonomicAliases = new Map([
  ['Grus leucogeranus', ['Leucogeranus leucogeranus']],
  ['Grus vipio', ['Antigone vipio']],
  ['Larus brunnicephalus', ['Chroicocephalus brunnicephalus']],
  ['Larus saundersi', ['Saundersilarus saundersi']],
])

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const readJson = async (file) => JSON.parse(await fs.readFile(file, 'utf8'))
const normalize = (value) => String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
const attr = (tag, name) => {
  const match = tag.match(new RegExp(`data-${name}="([^"]*)"`, 'i'))
  return match ? match[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&') : ''
}
const absoluteSourcePage = (code) => `https://birdsoftheworld.org/bow/species/${code}/cur/introduction`
const audioExtension = (contentType) => {
  const type = String(contentType || '').toLowerCase().split(';')[0]
  if (type === 'audio/mpeg' || type === 'audio/mpeg3' || type === 'audio/mp3') return 'mp3'
  if (type === 'audio/ogg') return 'ogg'
  if (type === 'audio/wav' || type === 'audio/x-wav') return 'wav'
  if (type === 'audio/mp4' || type === 'audio/aac') return 'm4a'
  return null
}
const browserContentType = (extension) => ({ mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4' }[extension] || 'application/octet-stream')
const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex')
const csv = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`

async function fetchWithRetry(url, options = {}, attempts = 3) {
  let lastError = null
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(url, { ...options, signal: options.signal || AbortSignal.timeout(20000), headers: { ...headers, ...(options.headers || {}) } })
      if (response.ok || response.status === 404 || response.status === 401 || response.status === 403) return response
      throw new Error(`HTTP ${response.status}`)
    } catch (error) {
      lastError = error
      if (attempt < attempts - 1) await sleep(1000 * (attempt + 1))
    }
  }
  throw lastError
}

async function resolveTaxon(latin) {
  const queries = [latin, ...(taxonomicAliases.get(latin) || [])]
  let lastStatus = 200
  for (const query of queries) {
    const response = await fetchWithRetry(`${taxonomyEndpoint}${encodeURIComponent(query)}`)
    lastStatus = response.status
    if (!response.ok) continue
    const results = await response.json()
    const exact = results.find((item) => normalize(item.name).endsWith(` - ${normalize(query)}`))
    if (exact) return { status: 'resolved', code: exact.code, taxonomyName: exact.name, responseStatus: response.status }
  }

  // Last fallback: search the epithet and keep a result whose current name
  // still contains the project's genus. This handles minor BOW taxonomy
  // spelling changes without guessing from an unrelated species.
  const parts = latin.split(/\s+/)
  const genus = normalize(parts[0])
  const epithet = normalize(parts[1])
  if (epithet) {
    const response = await fetchWithRetry(`${taxonomyEndpoint}${encodeURIComponent(epithet)}`)
    lastStatus = response.status
    if (response.ok) {
      const results = await response.json()
      const candidate = results.find((item) => {
        const normalizedName = normalize(item.name)
        return normalizedName.endsWith(` ${epithet}`) && normalizedName.includes(` - ${genus} `)
      })
      if (candidate) return { status: 'resolved', code: candidate.code, taxonomyName: candidate.name, responseStatus: response.status }
    }
  }
  return { status: 'taxonomy-no-match', code: null, responseStatus: lastStatus }
}

function parseAudioCards(html) {
  const cards = []
  const cardPattern = /<a\b(?=[^>]*data-media-type="audio")[^>]*>/gi
  for (const match of html.matchAll(cardPattern)) {
    const tag = match[0]
    const assetId = attr(tag, 'asset-id')
    const assetSrc = attr(tag, 'asset-src')
    if (!assetId || !assetSrc) continue
    const restricted = attr(tag, 'asset-restricted').toLowerCase() === 'true'
    const title = attr(tag, 'asset-title') || 'Bird sound'
    const mediaBase = assetSrc.replace(/\/$/, '')
    const mediaUrl = mediaBase.includes('/api/v2/asset')
      ? `${mediaBase}/${assetId}/mp3`
      : `${mediaBase}/audio`
    const score = (/(call|song|vocal)/i.test(title) ? 4 : 0) + (restricted ? -100 : 0)
    cards.push({
      assetId,
      title,
      assetSrc,
      mediaUrl,
      restricted,
      credit: attr(tag, 'asset-credit'),
      recordist: attr(tag, 'asset-username'),
      location: [attr(tag, 'asset-subnational2'), attr(tag, 'asset-subnational1'), attr(tag, 'asset-country')].filter(Boolean).join(', '),
      recordedDate: attr(tag, 'asset-date'),
      macaulayUrl: attr(tag, 'asset-mllink'),
      score,
    })
  }
  return cards.sort((a, b) => b.score - a.score)
}

async function downloadAudio(card) {
  if (card.restricted) return { status: 'needs-authorized-file', reason: 'restricted-media' }
  const response = await fetchWithRetry(card.mediaUrl, { headers: { accept: 'audio/*,*/*;q=0.5' } })
  if (response.status === 401 || response.status === 403) return { status: 'needs-authorized-file', reason: `HTTP ${response.status}` }
  if (!response.ok) return { status: 'source-only', reason: `HTTP ${response.status}` }
  const extension = audioExtension(response.headers.get('content-type'))
  if (!extension) return { status: 'source-only', reason: `unsupported-content-type:${response.headers.get('content-type') || 'unknown'}` }
  const buffer = Buffer.from(await response.arrayBuffer())
  if (!buffer.length) return { status: 'source-only', reason: 'empty-response' }
  return { status: 'local', extension, buffer, contentType: browserContentType(extension), sourceContentType: response.headers.get('content-type') || '' }
}

async function ensureDirs() {
  if (dryRun) return
  await Promise.all([fs.mkdir(sourceDir, { recursive: true }), fs.mkdir(metadataDir, { recursive: true }), fs.mkdir(publicDir, { recursive: true })])
}

async function main() {
  const birdsData = await readJson(birdsPath)
  const catalog = birdsData.catalog || []
  if (catalog.length !== 62) throw new Error(`Expected 62 catalog birds, found ${catalog.length}`)
  await ensureDirs()
  const records = []

  for (const [index, bird] of catalog.entries()) {
    if (index >= limit) break
    const previousAudio = bird.audio || null
    const sourcePageFallback = previousAudio?.sourcePage || null
    const base = {
      id: bird.id,
      name: bird.name,
      latin: bird.latin,
      status: 'unavailable',
      source: 'Birds of the World / Macaulay Library',
      sourcePage: sourcePageFallback,
      licenseStatus: 'user-authorized',
      permissionReference: 'user-confirmed-project-authorization',
      durationSeconds: null,
    }
    if (onlyMissing && bird.audio?.status === 'local') {
      const extension = path.extname(bird.audio.localPath || '').slice(1).toLowerCase()
      records.push({ ...bird.audio, contentType: browserContentType(extension), durationSeconds: bird.audio.durationSeconds ?? null })
      process.stdout.write(`[${index + 1}/${catalog.length}] ${bird.name} local (kept)\n`)
      continue
    }
    try {
      const taxon = await resolveTaxon(bird.latin)
      if (taxon.status !== 'resolved') {
        records.push({ ...base, status: 'unavailable', reason: taxon.status, taxonomyResponseStatus: taxon.responseStatus })
        process.stdout.write(`[${index + 1}/${catalog.length}] ${bird.name} unavailable (${taxon.status})\n`)
        await sleep(delayMs)
        continue
      }
      const sourcePage = absoluteSourcePage(taxon.code)
      const pageResponse = await fetchWithRetry(sourcePage, { headers: { accept: 'text/html,application/xhtml+xml' } })
      if (pageResponse.status === 401 || pageResponse.status === 403) {
        records.push({ ...base, sourcePage, taxonCode: taxon.code, status: 'needs-authorized-file', reason: `HTTP ${pageResponse.status}` })
        process.stdout.write(`[${index + 1}/${catalog.length}] ${bird.name} needs-authorized-file\n`)
        await sleep(delayMs)
        continue
      }
      if (!pageResponse.ok) {
        records.push({ ...base, sourcePage, taxonCode: taxon.code, status: 'unavailable', reason: `HTTP ${pageResponse.status}` })
        process.stdout.write(`[${index + 1}/${catalog.length}] ${bird.name} unavailable (HTTP ${pageResponse.status})\n`)
        await sleep(delayMs)
        continue
      }
      const cards = parseAudioCards(await pageResponse.text())
      if (!cards.length) {
        records.push({ ...base, sourcePage, taxonCode: taxon.code, status: 'unavailable', reason: 'no-public-audio-card' })
        process.stdout.write(`[${index + 1}/${catalog.length}] ${bird.name} unavailable (no-public-audio-card)\n`)
        await sleep(delayMs)
        continue
      }
      const card = cards[0]
      const downloaded = await downloadAudio(card)
      const record = { ...base, sourcePage, taxonCode: taxon.code, assetId: card.assetId, title: card.title, macaulayUrl: card.macaulayUrl || null, recordist: card.recordist || null, location: card.location || null, recordedDate: card.recordedDate || null, credit: card.credit || null, mediaUrl: card.mediaUrl, status: downloaded.status, reason: downloaded.reason || null }
      if (downloaded.status === 'local') {
        const filename = `${bird.id}-bow-primary.${downloaded.extension}`
        const sourcePath = path.join(sourceDir, filename)
        const publicPath = path.join(publicDir, filename)
        record.localPath = `/assets/birds/audio/${filename}`
        record.contentType = downloaded.contentType
        record.sourceContentType = downloaded.sourceContentType
        record.byteLength = downloaded.buffer.length
        record.sha256 = sha256(downloaded.buffer)
        if (!dryRun) {
          await fs.writeFile(sourcePath, downloaded.buffer)
          await fs.writeFile(publicPath, downloaded.buffer)
        }
      }
      records.push(record)
    } catch (error) {
      const transientReason = error instanceof Error ? error.message : String(error)
      const keepPrevious = onlyMissing && ['needs-authorized-file', 'source-only'].includes(previousAudio?.status)
      records.push(keepPrevious
        ? { ...previousAudio, durationSeconds: previousAudio.durationSeconds ?? null }
        : { ...base, status: 'unavailable', reason: transientReason })
    }
    if (index < catalog.length - 1) await sleep(delayMs)
    const lastRecord = records.at(-1)
    process.stdout.write(`[${index + 1}/${catalog.length}] ${bird.name} ${lastRecord.status}${lastRecord.reason ? ` (${lastRecord.reason})` : ''}\n`)
  }

  const byId = new Map(records.map((record) => [record.id, record]))
  const applyAudio = (bird) => {
    const record = byId.get(bird.id) || records.find((item) => normalize(item.latin) === normalize(bird.latin))
    if (!record) return bird
    const { status, ...audio } = record
    return { ...bird, audio: { status, ...audio } }
  }
  const output = { ...birdsData, catalog: catalog.map(applyAudio), birds: birdsData.birds.map(applyAudio) }
  const manifest = { generatedAt: new Date().toISOString(), source: 'Birds of the World / Macaulay Library', catalogCount: catalog.length, completedCount: records.filter((record) => record.status === 'local').length, records }
  if (!dryRun) {
    await fs.writeFile(birdsPath, `${JSON.stringify(output, null, 2)}\n`)
    await fs.writeFile(processedBirdsPath, `${JSON.stringify(output, null, 2)}\n`)
    await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
    await Promise.all(records.map((record) => fs.writeFile(path.join(metadataDir, `${record.id}.json`), `${JSON.stringify(record, null, 2)}\n`)))
    const auditHeader = ['id', 'name', 'latin', 'status', 'taxonCode', 'assetId', 'title', 'recordist', 'location', 'recordedDate', 'localPath', 'byteLength', 'sha256', 'sourcePage', 'macaulayUrl', 'licenseStatus', 'permissionReference', 'reason']
    const auditRows = records.map((record) => auditHeader.map((key) => csv(record[key])).join(','))
    await fs.mkdir(path.dirname(auditPath), { recursive: true })
    await fs.writeFile(auditPath, `\uFEFF${auditHeader.map(csv).join(',')}\n${auditRows.join('\n')}\n`)
  }
  console.log(JSON.stringify({ dryRun, onlyMissing, catalogCount: catalog.length, completedCount: manifest.completedCount, statuses: records.reduce((acc, record) => { acc[record.status] = (acc[record.status] || 0) + 1; return acc }, {}) }, null, 2))
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
