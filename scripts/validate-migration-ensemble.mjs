import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as turf from '@turf/turf'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))
const catalogData = readJson('src/data/birds.json')
const supplement = readJson('src/data/bird-catalog-supplement.json')
const sourcePageData = readJson('src/data/bird-source-pages.json')
const points = readJson('src/data/migration-ensemble-points.json')
const research = readJson('src/data/migration-ensemble-research.json')
const migration = readJson('src/data/migration-ensemble.json')
const routeEvidence = readJson('src/data/migration-ensemble-route-evidence.json')
const wetlands = readJson('src/data/wetlands.json').wetlands
const terms = readJson('src/data/solar-terms.json').terms
const basin = readJson('public/data/basin.geojson')

const errors = []
const warnings = []
const err = (message) => errors.push(message)
const warn = (message) => warnings.push(message)

const catalog = catalogData.catalog ?? []
const catalogById = new Map(catalog.map((bird) => [bird.id, bird]))
const wetlandById = new Map(wetlands.map((wetland) => [wetland.id, wetland]))
const expectedIds = new Set((migration.birds ?? []).map((bird) => bird.birdId))
const migrationById = new Map((migration.birds ?? []).map((bird) => [bird.birdId, bird]))
const researchById = new Map((research.birds ?? []).map((bird) => [bird.birdId, bird]))
const pointsById = new Map((points.birds ?? []).map((bird) => [bird.birdId, bird]))
const residentIds = new Set((migration.birds ?? []).filter((bird) => bird.profile === 'resident').map((bird) => bird.birdId))
const migratoryIds = new Set([...expectedIds].filter((id) => !residentIds.has(id)))
const routes = routeEvidence.routes ?? []
const singleAnchorRoutes = []
const routesByBirdId = new Map()
routes.forEach((route) => {
  if (!routesByBirdId.has(route.birdId)) routesByBirdId.set(route.birdId, [])
  routesByBirdId.get(route.birdId).push(route)
})

const originalPrimaryIds = ['YR-C001','YR-C002','YR-C003','YR-C004','YR-C005','YR-C007','YR-C008','YR-C009','YR-C010','YR-C011','YR-C012','YR-C014','YR-C015','YR-C022','YR-C025','YR-C029','YR-C040','YR-C042','YR-C044','YR-C045','YR-C046','YR-C056','YR-C057','YR-C062']
const featuredIds = ['oriental-stork','swan','crane','black-stork','spoonbill','avocet']
const requiredStopoverIds = ['YR-C006','YR-C009','YR-C016','YR-C031','YR-C032']
const allowedPhases = new Set(['arrival','stay','departure',null])
const allowedStayTypes = new Set(['stopover','breeding','wintering','resident',null])
const allowedRouteGroups = new Set(['birdlife','gbif'])
const expectedResidentIds = ['YR-C010','YR-C040','YR-C044','YR-C056']
const validUrl = (value) => typeof value === 'string' && /^https:\/\/[^\s]+$/.test(value)

// -------------------- Catalog and source ledger --------------------
if (catalog.length !== 130) err('Catalog must contain 130 species, found ' + catalog.length + '.')
if (new Set(catalog.map((bird) => bird.id)).size !== catalog.length) err('Catalog IDs are not unique.')
if (new Set(catalog.map((bird) => String(bird.latin).toLowerCase())).size !== catalog.length) err('Catalog Latin names are not unique.')
if ((catalogData.primaryBirdIds ?? []).join(',') !== originalPrimaryIds.join(',')) err('The original 24 primaryBirdIds changed.')
if ((catalogData.birds ?? []).map((bird) => bird.id).join(',') !== featuredIds.join(',')) err('The six featured specimen records changed.')
if ((supplement.records ?? []).length !== 68) err('Supplement must contain 68 records, found ' + (supplement.records ?? []).length + '.')
if (supplement.metadata?.count !== 68) err('Supplement metadata count must be 68.')
supplement.records?.forEach((record) => {
  if (!catalogById.has(record.id)) err('Supplement record ' + record.id + ' is missing from the catalog.')
  if (record.assetStatus !== 'transparent-specimen' || record.imageStatus !== 'transparent-specimen') err('Supplement record ' + record.id + ' must use the transparent-specimen image status.')
  const catalogRecord = catalogById.get(record.id)
  const imagePath = record.imagePath
  if (!imagePath || catalogRecord?.imagePath !== imagePath) err('Supplement record ' + record.id + ' has a missing or mismatched catalog imagePath.')
  if (!record.imageVariants?.default || record.imageVariants.default !== imagePath) err('Supplement record ' + record.id + ' has no matching default image variant.')
  if (imagePath && !fs.existsSync(path.join(root, 'public', imagePath.split('?')[0].replace(/^\//, '')))) err('Supplement record ' + record.id + ' image file is missing from public assets.')
})
if (Object.keys(sourcePageData.records ?? {}).length !== 130) err('Source-page ledger must contain 130 records.')
catalog.forEach((bird) => {
  const record = sourcePageData.records?.[bird.id]
  if (!record) { err('Missing source pages for ' + bird.id + '.'); return }
  const pages = record.sourcePages ?? {}
  for (const key of ['birdlife','birdsOfTheWorld','gbif','birdreport']) {
    if (!validUrl(pages[key])) err(bird.id + ' has an invalid ' + key + ' source URL.')
  }
  if (!/^https:\/\/datazone\.birdlife\.org\/species\/factsheet\/[a-z0-9-]+$/.test(String(pages.birdlife))) err(bird.id + ' has a non-canonical BirdLife factsheet URL.')
  if (!Array.isArray(bird.sourceIds) || !bird.sourceIds.length) err(bird.id + ' has no sourceIds.')
  if (!bird.sourcePages || !bird.taxonomyNote) err(bird.id + ' is missing sourcePages or taxonomyNote.')
})

// -------------------- Migration ensemble coverage --------------------
if (migratoryIds.size < 45) err('At least 45 migratory birds are required, found ' + migratoryIds.size + '.')
if (residentIds.size !== 4) err('Exactly four resident birds are expected, found ' + residentIds.size + '.')
if ([...expectedResidentIds].sort().join(',') !== [...residentIds].sort().join(',')) err('Resident bird IDs changed.')
if (points.birds.length !== expectedIds.size) err('Point layer has ' + points.birds.length + ' birds, expected ' + expectedIds.size + '.')
if (research.birds.length !== expectedIds.size) err('Research layer has ' + research.birds.length + ' birds, expected ' + expectedIds.size + '.')
if (pointsById.size !== expectedIds.size) err('Point layer has duplicate or missing bird IDs.')
if (researchById.size !== expectedIds.size) err('Research layer has duplicate or missing bird IDs.')

const knownSourceIds = new Set([
  ...(research.sharedSources ?? []).map((source) => source.id),
  ...research.birds.flatMap((bird) => (bird.sources ?? []).map((source) => source.id)),
])
const seenIds = new Set()
const basinFeatures = (basin.features ?? []).filter(Boolean)
if (!basinFeatures.length) err('public/data/basin.geojson has no features.')
// 黄河三角洲是黄河口关联湿地，位于 HydroBASINS 流域面外约 7.6 km；
// 只允许留鸟朱鹮以显式 basinEdge 标记保留地图显示，其余 inside 记录必须在流域面内。
const basinEdgeWetlandIds = new Set(['w13'])
let basinEdgePointCount = 0
let basinEdgePointBirdIds = new Set()
const pointInBasin = (coordinates) => basinFeatures.some((feature) => {
  try { return turf.booleanPointInPolygon(turf.point(coordinates), feature) } catch { return false }
})

points.birds.forEach((bird) => {
  if (seenIds.has(bird.birdId)) err('Duplicate point-layer bird ID: ' + bird.birdId)
  seenIds.add(bird.birdId)
  if (!expectedIds.has(bird.birdId)) err('Unknown point-layer bird ID: ' + bird.birdId)
  if (!Array.isArray(bird.terms) || bird.terms.length !== terms.length) err(bird.birdId + ' must have ' + terms.length + ' term records.')
  bird.terms?.forEach((record, index) => {
    if (record.termIndex !== index || record.term !== terms[index]) err(bird.birdId + ' term ' + index + ' does not match solar-term order.')
    if (!allowedPhases.has(record.phase)) err(bird.birdId + '/' + record.term + ': invalid phase ' + record.phase + '.')
    if (!allowedStayTypes.has(record.stayType)) err(bird.birdId + '/' + record.term + ': invalid stayType ' + record.stayType + '.')
    if (record.phase !== 'stay' && record.stayType !== null) err(bird.birdId + '/' + record.term + ': stayType must be null outside stay.')
    if (record.stayType === 'resident' && record.phase !== 'stay') err(bird.birdId + '/' + record.term + ': resident must be a stay record.')
    if (residentIds.has(bird.birdId) && (record.stayType !== 'resident' || record.phase !== 'stay' || record.presence !== 'inside')) err(bird.birdId + ' must remain resident inside the basin for every term.')
    if (record.presence === 'inside') {
      if (!record.wetlandId || !wetlandById.has(record.wetlandId)) err(bird.birdId + '/' + record.term + ': missing known wetlandId.')
      if (!Array.isArray(record.coordinates) || record.coordinates.length !== 2 || record.coordinates.some((value) => !Number.isFinite(value))) err(bird.birdId + '/' + record.term + ': invalid coordinates.')
      if (Array.isArray(record.coordinates) && record.coordinates.length === 2) {
        const [longitude, latitude] = record.coordinates
        if (!(longitude >= -180 && longitude <= 180 && latitude >= -90 && latitude <= 90)) err(bird.birdId + '/' + record.term + ': coordinates out of range.')
        const wetland = wetlandById.get(record.wetlandId)
        if (wetland && (Math.abs(longitude - wetland.longitude) > 1e-4 || Math.abs(latitude - wetland.latitude) > 1e-4)) warn(bird.birdId + '/' + record.term + ': coordinates differ from the wetland anchor.')
      }
      if (record.outsideRegion !== null) err(bird.birdId + '/' + record.term + ': inside record cannot have outsideRegion.')
      if (!pointInBasin(record.coordinates)) {
        if (record.basinEdge === true && basinEdgeWetlandIds.has(record.wetlandId) && residentIds.has(bird.birdId)) {
          basinEdgePointCount += 1
          basinEdgePointBirdIds.add(bird.birdId)
        } else {
          err(bird.birdId + '/' + record.term + ': inside point is outside the basin polygon.')
        }
      }
    } else if (record.presence === 'outside') {
      if (record.wetlandId !== null || record.coordinates !== null) err(bird.birdId + '/' + record.term + ': outside record cannot have map coordinates.')
      if (!record.outsideRegion) err(bird.birdId + '/' + record.term + ': outside record needs outsideRegion.')
      if (record.phase !== null) err(bird.birdId + '/' + record.term + ': outside record must not carry a map phase.')
    } else err(bird.birdId + '/' + record.term + ': invalid presence ' + record.presence + '.')
    record.sourceIds?.forEach((sourceId) => { if (!knownSourceIds.has(sourceId)) err(bird.birdId + '/' + record.term + ': unknown source ID ' + sourceId + '.') })
    if (!Array.isArray(record.sourceIds) || record.sourceIds.length < 2) warn(bird.birdId + '/' + record.term + ': fewer than two source IDs.')
  })
})
expectedIds.forEach((id) => { if (!seenIds.has(id)) err('Missing point-layer bird ID: ' + id) })

research.birds.forEach((bird) => {
  if (!Array.isArray(bird.phaseByTerm) || bird.phaseByTerm.length !== terms.length) err(bird.birdId + ' research phaseByTerm must have ' + terms.length + ' entries.')
  if (!bird.breedingArea || !bird.stopoverArea || !bird.winteringArea) err(bird.birdId + ' research layer must include breedingArea, stopoverArea and winteringArea.')
  if (!bird.routeNarrative) warn(bird.birdId + ': routeNarrative is missing.')
  if (!bird.sources?.length) warn(bird.birdId + ': no species-specific source entries.')
  const migrationBird = migrationById.get(bird.birdId)
  if (migrationBird?.profile === 'resident' && bird.stayType !== 'resident') err(bird.birdId + ': resident migration profile must use resident stayType.')
  bird.sources?.forEach((source) => { if (!source.id || !validUrl(source.url)) warn(bird.birdId + ': source entry is missing an id or URL.') })
})
requiredStopoverIds.forEach((id) => {
  const bird = researchById.get(id)
  if (!bird || bird.stayType !== 'stopover') err(id + ' must be present as a stopover bird.')
})

// -------------------- 48 species × spring/autumn routes --------------------
if (routeEvidence.metadata?.speciesCount !== migratoryIds.size) err('Route metadata speciesCount is stale.')
if (routeEvidence.metadata?.routeCount !== routes.length) err('Route metadata routeCount is stale.')
if (routes.length !== migratoryIds.size * 2) err('Expected ' + (migratoryIds.size * 2) + ' routes, found ' + routes.length + '.')
const routeIds = new Set()
const routeGroupIds = new Set((routeEvidence.sources ?? []).map((source) => source.group))
if (!routeGroupIds.has('birdlife') || !routeGroupIds.has('gbif')) err('Route source ledger must include independent BirdLife and GBIF groups.')
routes.forEach((route) => {
  if (!route.id || routeIds.has(route.id)) err('Duplicate or missing route id: ' + route.id)
  routeIds.add(route.id)
  if (route.season !== 'spring' && route.season !== 'autumn') err(route.id + ': invalid season.')
  if (route.id !== route.birdId + '-' + route.season) err(route.id + ': id does not encode birdId/season.')
  if (!migratoryIds.has(route.birdId)) err(route.id + ': route bird is not in the 48-bird migratory set.')
  if (!Array.isArray(route.points) || route.points.length < 2) err(route.id + ': route needs at least two anchor points.')
  if (!Array.isArray(route.sourceGroups) || route.sourceGroups.length < 2) err(route.id + ': route needs at least two independent source groups.')
  route.sourceGroups?.forEach((group) => { if (!allowedRouteGroups.has(group)) err(route.id + ': source group ' + group + ' cannot count as independent.') })
  if (route.supplementarySourceIds?.some((id) => route.sourceGroups?.some((group) => String(id).startsWith(group + '-')))) err(route.id + ': supplementary source double-counted as an independent group.')
  if (!route.supplementarySourceIds?.some((id) => String(id).startsWith('birdreport-'))) warn(route.id + ': missing birdreport query entry.')
  if (!(route.distanceKm > 0)) err(route.id + ': distanceKm must be positive.')
  if (!['high','medium','low'].includes(route.confidence)) warn(route.id + ': confidence is not high/medium/low.')
  if (!route.evidenceNote) warn(route.id + ': evidenceNote is missing.')
  if (route.lineStyle !== (route.season === 'spring' ? 'solid' : 'dashed')) err(route.id + ': lineStyle does not match season.')
  if (route.routeType !== 'species-level-seasonal-representation') err(route.id + ': routeType must state species-level seasonal representation.')

  let inBasinCount = 0
  const roles = []
  route.points.forEach((point, index) => {
    if (!Array.isArray(point.coordinates) || point.coordinates.length !== 2 || point.coordinates.some((value) => !Number.isFinite(value))) { err(route.id + ' point ' + index + ': invalid coordinates.'); return }
    const [longitude, latitude] = point.coordinates
    if (!(longitude >= -180 && longitude <= 180 && latitude >= -90 && latitude <= 90)) err(route.id + ' point ' + index + ': coordinates out of range.')
    if (Math.abs(latitude) > 90) err(route.id + ' point ' + index + ': coordinates appear to be [latitude, longitude].')
    if (point.wetlandId) {
      const wetland = wetlandById.get(point.wetlandId)
      if (!wetland) err(route.id + ' point ' + index + ': unknown wetland ' + point.wetlandId + '.')
      else if (Math.abs(longitude - wetland.longitude) > 1e-4 || Math.abs(latitude - wetland.latitude) > 1e-4) err(route.id + ' point ' + index + ': coordinates do not match wetland ' + point.wetlandId + '.')
    }
    const actualInBasin = pointInBasin(point.coordinates)
    if (actualInBasin !== Boolean(point.inBasin)) err(route.id + ' point ' + index + ': inBasin flag disagrees with basin geometry.')
    if (point.inBasin) inBasinCount += 1
    roles.push(point.role)
    point.sourceIds?.forEach((sourceId) => { if (!route.sourceIds?.includes(sourceId)) warn(route.id + ' point ' + index + ': sourceId is absent from the route source list.') })
  })
  if (route.inBasinCount !== inBasinCount) err(route.id + ': inBasinCount is stale.')
  if (inBasinCount < 1) err(route.id + ': route needs at least one in-basin anchor.')
  if (route.inBasinCount === 1) singleAnchorRoutes.push(route.id)
  if (!roles.includes('wintering') || !roles.includes('breeding')) err(route.id + ': route must include wintering and breeding anchors.')
  const expectedRoles = route.season === 'spring' ? ['wintering','breeding'] : ['breeding','wintering']
  if (roles[0] !== expectedRoles[0] || roles.at(-1) !== expectedRoles[1]) err(route.id + ': seasonal direction does not match its role order.')
  const sourceById = new Map((routeEvidence.sources ?? []).map((source) => [source.id, source]))
  const independentDomains = new Set((route.sourceGroups ?? []).map((group) => {
    const source = sourceById.get(group + '-' + route.birdId)
    return source?.url ? new URL(source.url).hostname : group
  }))
  if (independentDomains.size < 2) err(route.id + ': route source groups do not resolve to two independent hosts.')
})

if (singleAnchorRoutes.length) warn(singleAnchorRoutes.length + ' routes use only one in-basin anchor; their summaries must not be described as an in-basin two-point track: ' + singleAnchorRoutes.slice(0, 8).join(', ') + (singleAnchorRoutes.length > 8 ? ', …' : '') + '.')
if (basinEdgePointCount) warn(basinEdgePointCount + ' resident record(s) use the documented Yellow River Delta basin-edge exception (w13, ~7.6 km outside the HydroBASINS polygon): ' + [...basinEdgePointBirdIds].join(', ') + '.')

migratoryIds.forEach((id) => {
  const birdRoutes = routesByBirdId.get(id) ?? []
  if (!birdRoutes.some((route) => route.season === 'spring')) err(id + ': missing spring route.')
  if (!birdRoutes.some((route) => route.season === 'autumn')) err(id + ': missing autumn route.')
})

// -------------------- Optional research-layer coverage --------------------
const missingResearchSources = (research.birds ?? []).filter((bird) => !(bird.sources ?? []).some((source) => source.id === 'birdreport-' + bird.birdId))
if (missingResearchSources.length) warn(missingResearchSources.length + ' research records have no birdreport query entry.')

if (errors.length) {
  console.error('Migration ensemble validation failed with ' + errors.length + ' error(s).')
  errors.forEach((error) => console.error('- ' + error))
  process.exitCode = 1
} else {
  const routeCountLabel = routes.length + ' season routes (' + migratoryIds.size + ' migratory × spring/autumn)'
  console.log('Migration ensemble validation passed: 130 catalog species; ' + migratoryIds.size + ' migratory + ' + residentIds.size + ' resident birds; ' + routeCountLabel + '; ' + points.birds.length + ' × ' + terms.length + ' term records.')
}
if (warnings.length) {
  console.warn('Warnings: ' + warnings.length)
  warnings.slice(0, 16).forEach((warning) => console.warn('- ' + warning))
  if (warnings.length > 16) console.warn('- ... ' + (warnings.length - 16) + ' more warnings')
}
