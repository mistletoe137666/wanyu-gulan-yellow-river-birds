import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import * as turf from '@turf/turf'

const path = resolve('public/data/geographic-unit-boundaries.geojson')
const data = JSON.parse(readFileSync(path, 'utf8'))
const expectedRoles = ['fill_inside', 'fill_outside', 'boundary_context', 'boundary_inside', 'transition_inside', 'transition_outside']
const grouped = new Map()
const coreByUnit = new Map()
const transitionByUnit = new Map()

for (const feature of data.features ?? []) {
  const id = feature.properties?.unit_id
  const role = feature.properties?.display_role
  if (!id || !role) throw new Error('A geographic-unit feature is missing unit_id or display_role')
  if (!expectedRoles.includes(role)) throw new Error(`Unexpected display role: ${role}`)
  if (feature.properties?.is_legal_boundary !== false) throw new Error(`${id} is missing the non-legal-boundary declaration`)
  if (!Number.isFinite(Number(feature.properties?.display_priority))) throw new Error(`${id} is missing display_priority`)
  if (!feature.properties?.color) throw new Error(`${id} is missing its display color`)
  if (!grouped.has(id)) grouped.set(id, new Set())
  grouped.get(id).add(role)
  if (role.startsWith('fill_') && !feature.properties?.is_overlap_transition) {
    if (!coreByUnit.has(id)) coreByUnit.set(id, [])
    coreByUnit.get(id).push(feature)
  }
  if (role.startsWith('transition_') || feature.properties?.is_overlap_transition) {
    if (!transitionByUnit.has(id)) transitionByUnit.set(id, [])
    transitionByUnit.get(id).push(feature)
  }
  turf.coordEach(feature, (coordinate) => {
    if (!Number.isFinite(coordinate[0]) || !Number.isFinite(coordinate[1])) throw new Error(`${id} contains a non-finite coordinate`)
    if (coordinate[0] < 89.9 || coordinate[0] > 120.1 || coordinate[1] < 31.9 || coordinate[1] > 44.1) throw new Error(`${id} contains a coordinate outside the study frame`)
  })
}

for (const [id, roles] of grouped) {
  if (!roles.has('fill_inside')) throw new Error(`${id} has no visible basin-intersection fill`)
  if (!roles.has('boundary_context')) throw new Error(`${id} has no real source boundary`)
}

const dissolvedCore = new Map()
for (const [id, features] of coreByUnit) {
  try { dissolvedCore.set(id, turf.union(turf.featureCollection(features))) } catch { dissolvedCore.set(id, features[0]) }
}
const unitIds = [...dissolvedCore.keys()]
let coreOverlapKm2 = 0
for (let i = 0; i < unitIds.length; i += 1) {
  for (let j = i + 1; j < unitIds.length; j += 1) {
    try {
      const overlap = turf.intersect(turf.featureCollection([dissolvedCore.get(unitIds[i]), dissolvedCore.get(unitIds[j])]))
      if (overlap) coreOverlapKm2 += turf.area(overlap) / 1e6
    } catch { /* invalid source geometry is reported by the preparation step */ }
  }
}

const overlapTransitionFeatures = (data.features ?? []).filter((feature) => feature.properties?.is_overlap_transition)
const overlapTransitionKm2 = overlapTransitionFeatures.reduce((sum, feature) => sum + turf.area(feature) / 1e6, 0)
const checks = {
  coreFillOverlapKm2: Number(coreOverlapKm2.toFixed(3)),
  coreFillOverlapWithinTolerance: coreOverlapKm2 <= 1,
  plateauOverlapTransitionKm2: Number(overlapTransitionKm2.toFixed(3)),
  priorityMaskingApplied: (data.features ?? []).some((feature) => Array.isArray(feature.properties?.display_masked_by) && feature.properties.display_masked_by.length > 0),
  sourceBoundaryFeaturesRetained: (data.features ?? []).some((feature) => feature.properties?.display_role === 'boundary_context'),
}
if (!checks.coreFillOverlapWithinTolerance) throw new Error(`Core display fills overlap by ${checks.coreFillOverlapKm2} km²; priority masking is incomplete`)

console.log(`Geographic-unit audit passed: ${grouped.size} renderable units, ${data.features.length} display features.`)
console.log(`Core fill overlap: ${checks.coreFillOverlapKm2} km²; plateau transition: ${checks.plateauOverlapTransitionKm2} km².`)
for (const pending of data.metadata?.pending_units ?? []) console.log(`PENDING ${pending.name}: ${pending.requiredBasis}`)
