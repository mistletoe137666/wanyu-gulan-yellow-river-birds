import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))
const points = readJson('src/data/migration-ensemble-points.json')
const research = readJson('src/data/migration-ensemble-research.json')
const migration = readJson('src/data/migration-ensemble.json')
const wetlands = readJson('src/data/wetlands.json').wetlands
const terms = readJson('src/data/solar-terms.json').terms
const wetlandById = new Map(wetlands.map((wetland) => [wetland.id, wetland]))
const expectedIds = new Set(migration.birds.map((bird) => bird.birdId))
const migrationById = new Map(migration.birds.map((bird) => [bird.birdId, bird]))
const researchById = new Map(research.birds.map((bird) => [bird.birdId, bird]))
const knownSourceIds = new Set([
  ...(research.sharedSources ?? []).map((source) => source.id),
  ...research.birds.flatMap((bird) => (bird.sources ?? []).map((source) => source.id)),
])
const allowedPhases = new Set(['arrival', 'stay', 'departure', null])
const allowedStayTypes = new Set(['stopover', 'breeding', 'wintering', 'resident', null])
const basinBounds = { minLongitude: 90, maxLongitude: 120, minLatitude: 32, maxLatitude: 44 }
const errors = []
const warnings = []

if (points.birds.length !== expectedIds.size) errors.push(`Expected ${expectedIds.size} birds, found ${points.birds.length}.`)
if (research.birds.length !== expectedIds.size) errors.push(`Research layer has ${research.birds.length} birds, expected ${expectedIds.size}.`)
const residentCount = migration.birds.filter((bird) => bird.profile === 'resident').length
if (migration.birds.length - residentCount !== 24) errors.push(`Expected 24 migratory birds after resident exclusion, found ${migration.birds.length - residentCount}.`)
const requiredStopoverIds = ['YR-C006', 'YR-C009', 'YR-C016', 'YR-C031', 'YR-C032']
requiredStopoverIds.forEach((id) => {
  const bird = researchById.get(id)
  if (!bird || bird.stayType !== 'stopover') errors.push(`${id} must be present as a stopover bird.`)
})
const seenIds = new Set()
points.birds.forEach((bird) => {
  if (seenIds.has(bird.birdId)) errors.push(`Duplicate bird ID: ${bird.birdId}`)
  seenIds.add(bird.birdId)
  if (!expectedIds.has(bird.birdId)) errors.push(`Unknown bird ID: ${bird.birdId}`)
  if (!Array.isArray(bird.terms) || bird.terms.length !== terms.length) errors.push(`${bird.birdId} must have ${terms.length} term records.`)
  bird.terms?.forEach((record, index) => {
    if (record.termIndex !== index || record.term !== terms[index]) errors.push(`${bird.birdId} term ${index} does not match solar-term order.`)
    if (!allowedPhases.has(record.phase)) errors.push(`${bird.birdId}/${record.term}: invalid phase ${record.phase}.`)
    if (!allowedStayTypes.has(record.stayType)) errors.push(`${bird.birdId}/${record.term}: invalid stayType ${record.stayType}.`)
    if (record.phase !== 'stay' && record.stayType !== null) errors.push(`${bird.birdId}/${record.term}: stayType must be null outside stay.`)
    if (record.stayType === 'resident' && record.phase !== 'stay') errors.push(`${bird.birdId}/${record.term}: resident must be a stay record.`)
    if (record.presence === 'inside') {
      if (!record.wetlandId || !wetlandById.has(record.wetlandId)) errors.push(`${bird.birdId}/${record.term}: inside record has no known wetlandId.`)
      if (!Array.isArray(record.coordinates) || record.coordinates.length !== 2 || record.coordinates.some((value) => !Number.isFinite(value))) errors.push(`${bird.birdId}/${record.term}: inside record has invalid coordinates.`)
      if (Array.isArray(record.coordinates) && record.coordinates.length === 2 && record.coordinates.every((value) => Number.isFinite(value))) {
        const [longitude, latitude] = record.coordinates
        if (longitude < basinBounds.minLongitude || longitude > basinBounds.maxLongitude || latitude < basinBounds.minLatitude || latitude > basinBounds.maxLatitude) errors.push(`${bird.birdId}/${record.term}: inside coordinates fall outside the Yellow River study frame.`)
        const wetland = wetlandById.get(record.wetlandId)
        if (wetland && (Math.abs(longitude - wetland.longitude) > 1e-4 || Math.abs(latitude - wetland.latitude) > 1e-4)) warnings.push(`${bird.birdId}/${record.term}: coordinates differ from the wetland anchor by more than 0.0001 degrees.`)
      }
      if (record.outsideRegion !== null) errors.push(`${bird.birdId}/${record.term}: inside record cannot have outsideRegion.`)
    } else if (record.presence === 'outside') {
      if (record.wetlandId !== null || record.coordinates !== null) errors.push(`${bird.birdId}/${record.term}: outside record cannot have map coordinates.`)
      if (!record.outsideRegion) errors.push(`${bird.birdId}/${record.term}: outside record needs outsideRegion.`)
      if (record.phase !== null) errors.push(`${bird.birdId}/${record.term}: outside record must not carry a map phase.`)
    } else errors.push(`${bird.birdId}/${record.term}: invalid presence ${record.presence}.`)
    record.sourceIds?.forEach((sourceId) => { if (!knownSourceIds.has(sourceId)) errors.push(`${bird.birdId}/${record.term}: unknown source ID ${sourceId}.`) })
    if (!Array.isArray(record.sourceIds) || record.sourceIds.length < 2) warnings.push(`${bird.birdId}/${record.term}: fewer than two source IDs.`)
  })
  const compactPhases = bird.terms?.map((record) => record.phase).filter(Boolean).filter((phase, index, phases) => index === 0 || phase !== phases[index - 1]) ?? []
  if (compactPhases.includes('arrival') && compactPhases.includes('departure')) {
    const firstArrival = compactPhases.indexOf('arrival')
    const firstDeparture = compactPhases.indexOf('departure')
    if (firstDeparture < firstArrival && !compactPhases.slice(firstDeparture + 1).includes('arrival')) warnings.push(`${bird.birdId}: departure appears before any later arrival in the annual phase sequence.`)
  }
})
expectedIds.forEach((id) => { if (!seenIds.has(id)) errors.push(`Missing bird ID: ${id}`) })
research.birds.forEach((bird) => {
  if (!Array.isArray(bird.phaseByTerm) || bird.phaseByTerm.length !== terms.length) errors.push(`${bird.birdId} research phaseByTerm must have ${terms.length} entries.`)
  if (!bird.breedingArea || !bird.stopoverArea || !bird.winteringArea) errors.push(`${bird.birdId} research layer must include breedingArea, stopoverArea and winteringArea.`)
  if (!bird.routeNarrative) warnings.push(`${bird.birdId}: routeNarrative is missing.`)
  if (!bird.sources?.length) warnings.push(`${bird.birdId}: no species-specific source entries.`)
  const migrationBird = migrationById.get(bird.birdId)
  if (migrationBird?.profile === 'resident' && bird.stayType !== 'resident') errors.push(`${bird.birdId}: resident migration profile must use resident stayType.`)
  bird.sources?.forEach((source) => { if (!source.id || !source.url) warnings.push(`${bird.birdId}: source entry is missing an id or URL.`) })
})
if (errors.length) {
  console.error(`Migration ensemble validation failed with ${errors.length} error(s).`)
  errors.forEach((error) => console.error(`- ${error}`))
  process.exitCode = 1
} else {
  console.log(`Migration ensemble validation passed: ${points.birds.length} bird records (${points.birds.length - residentCount} migratory + ${residentCount} resident) × ${terms.length} terms.`)
}
if (warnings.length) {
  console.warn(`Warnings: ${warnings.length}`)
  warnings.slice(0, 12).forEach((warning) => console.warn(`- ${warning}`))
}
