import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readJson = (relativePath) => JSON.parse(fs.readFileSync(path.join(root, relativePath), 'utf8'))

const wetlands = readJson('src/data/wetlands.json').wetlands ?? []
const birdData = readJson('src/data/birds.json')
const roleData = readJson('src/data/habitat-bird-roles.json')
const wetlandIds = new Set(wetlands.map((wetland) => wetland.id))
const birdIds = new Set([...(birdData.catalog ?? []), ...(birdData.birds ?? [])].map((bird) => bird.id))
const sourceIds = new Set((roleData.sources ?? []).map((source) => source.id))
const featuredWetlandIds = new Set(roleData.featuredWetlandIds ?? [])
const allowedRoles = new Set(['breeding', 'stopover', 'wintering', 'resident'])
const catalogBirds = birdData.catalog ?? []
const linkedPairs = new Set()
for (const bird of catalogBirds) {
  for (const wetlandId of bird.mappedWetlandIds ?? bird.wetlands ?? []) {
    if (featuredWetlandIds.has(wetlandId)) linkedPairs.add(`${wetlandId}:${bird.id}`)
  }
}
const seenPairs = new Set()
const errors = []

for (const id of featuredWetlandIds) {
  if (!wetlandIds.has(id)) errors.push(`Unknown featured wetland: ${id}`)
}

for (const [index, record] of (roleData.records ?? []).entries()) {
  const label = `records[${index}]`
  const pair = `${record.wetlandId}:${record.birdId}`
  if (!wetlandIds.has(record.wetlandId)) errors.push(`${label} references unknown wetland ${record.wetlandId}`)
  if (!featuredWetlandIds.has(record.wetlandId)) errors.push(`${label} is outside featuredWetlandIds: ${record.wetlandId}`)
  if (!birdIds.has(record.birdId)) errors.push(`${label} references unknown bird ${record.birdId}`)
  if (seenPairs.has(pair)) errors.push(`${label} duplicates ${pair}`)
  seenPairs.add(pair)
  if (!Array.isArray(record.roles) || record.roles.length !== 1) errors.push(`${label} must have exactly one primary role`)
  if (new Set(record.roles ?? []).size !== (record.roles ?? []).length) errors.push(`${label} repeats a role`)
  for (const role of record.roles ?? []) if (!allowedRoles.has(role)) errors.push(`${label} has invalid role ${role}`)
  if (!String(record.seasonWindow ?? '').trim()) errors.push(`${label} has no seasonWindow`)
  if (!String(record.summary ?? '').trim()) errors.push(`${label} has no summary`)
  if (!Array.isArray(record.sourceIds) || !record.sourceIds.length) errors.push(`${label} has no sources`)
  for (const sourceId of record.sourceIds ?? []) if (!sourceIds.has(sourceId)) errors.push(`${label} references unknown source ${sourceId}`)
  if (!linkedPairs.has(pair)) errors.push(`${label} does not match a catalog bird association: ${pair}`)
}

for (const wetlandId of featuredWetlandIds) {
  if (!(roleData.records ?? []).some((record) => record.wetlandId === wetlandId)) errors.push(`Featured wetland has no role records: ${wetlandId}`)
}

// A catalog wetland association is a representative spatial link used by the
// explorer and the habitat detail list.  It is not, by itself, evidence that
// the species breeds, stops over, winters, or resides at that station.  Only
// the curated role records make that claim, so we validate every role record
// against the catalog links but deliberately allow catalog links without role
// evidence.  Fabricating a role for every new GBIF-assisted link would turn a
// spatial screen into an unsupported seasonal assertion.
const uncuratedAssociations = [...linkedPairs].filter((pair) => !seenPairs.has(pair))

if (errors.length) {
  console.error(`Habitat bird role validation failed (${errors.length}):`)
  errors.forEach((error) => console.error(`- ${error}`))
  process.exit(1)
}

const roleCounts = [...allowedRoles].map((role) => `${role}=${(roleData.records ?? []).filter((record) => record.roles.includes(role)).length}`).join(', ')
console.log(`Validated ${seenPairs.size} curated seasonal-role evidence records across ${featuredWetlandIds.size} habitats (${roleCounts}).`)
console.log(`${uncuratedAssociations.length} catalog habitat associations remain representative spatial links without curated seasonal-role evidence.`)
