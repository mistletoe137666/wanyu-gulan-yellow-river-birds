import fs from 'node:fs/promises'
import { distance, point } from '@turf/turf'

const wetlands = (JSON.parse(await fs.readFile('src/data/wetlands.json', 'utf8'))).wetlands
const anchors = (JSON.parse(await fs.readFile('public/data/wetland-anchor-overrides.json', 'utf8'))).anchors
const byId = new Map(anchors.map((anchor) => [anchor.wetlandId, anchor]))
const errors = []
const warnings = []
const auditRows = []
const reviewThresholdKm = 30
wetlands.forEach((wetland) => {
  const anchor = byId.get(wetland.id)
  if (!anchor) return errors.push(`${wetland.id}: missing anchor`)
  if (!Array.isArray(anchor.coordinates) || anchor.coordinates.length !== 2 || anchor.coordinates.some((value) => !Number.isFinite(value))) {
    errors.push(`${wetland.id}: invalid coordinates`)
    return
  }
  const distanceKm = distance(point([wetland.longitude, wetland.latitude]), point(anchor.coordinates))
  if (distanceKm > reviewThresholdKm) warnings.push(`${wetland.id}: offset ${distanceKm.toFixed(1)} km exceeds ${reviewThresholdKm} km manual-review threshold`)
  if (anchor.anchorType === 'polygon' || anchor.anchorType === 'multipolygon') {
    if (!anchor.surfacePaths?.length) errors.push(`${wetland.id}: polygon anchor has no surface paths`)
  }
  auditRows.push({
    id: wetland.id,
    name: wetland.name,
    original: [wetland.longitude, wetland.latitude],
    corrected: anchor.coordinates,
    source: anchor.anchorSource || 'unspecified',
    offsetKm: distanceKm,
    confidence: anchor.confidence || 'unspecified',
    anchorType: anchor.anchorType || 'unspecified',
  })
})
anchors.forEach((anchor) => {
  if (!wetlands.some((wetland) => wetland.id === anchor.wetlandId)) errors.push(`${anchor.wetlandId}: orphan anchor`)
})
console.log(`Wetlands: ${wetlands.length}`)
console.log(`Anchors: ${anchors.length}`)
console.log(`High confidence surfaces: ${anchors.filter((a) => a.confidence === 'high').length}`)
console.log(`Medium confidence POI anchors: ${anchors.filter((a) => a.confidence === 'medium').length}`)
console.log(`Representative fallbacks: ${anchors.filter((a) => a.confidence === 'low').length}`)
console.log(`Errors: ${errors.length}`)
console.log(`Warnings: ${warnings.length}`)
console.log('\nPer-node audit:')
auditRows.forEach((row) => {
  const [originalLon, originalLat] = row.original
  const [correctedLon, correctedLat] = row.corrected
  console.log(`${row.id}\t${row.name}\t${row.anchorType}/${row.confidence}\t原始 ${originalLon.toFixed(4)},${originalLat.toFixed(4)}\t修正 ${correctedLon.toFixed(4)},${correctedLat.toFixed(4)}\t偏移 ${row.offsetKm.toFixed(3)} km\t来源 ${row.source}`)
})
warnings.forEach((warning) => console.log(`WARN ${warning}`))
if (errors.length) {
  errors.forEach((error) => console.error(`ERROR ${error}`))
  process.exitCode = 1
}
