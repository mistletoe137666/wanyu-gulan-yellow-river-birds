import fs from 'node:fs/promises'
import path from 'node:path'
import * as turf from '@turf/turf'

const root = process.cwd()
const preferredDraftPath = path.join(root, '候鸟迁徙', '东方白鹳', 'oriental-stork-distribution-zones-drawn (2).geojson')
const fallbackDraftPath = path.join(root, '.playwright-mcp', 'oriental-stork-distribution-zones-drawn.geojson')
const contextPath = path.join(root, 'public', 'data', 'east-asia-context-merged.geojson')
const outputPath = path.join(root, 'public', 'data', 'oriental-stork-distribution-zones.geojson')

const readJson = async (file) => JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, ''))
const fileExists = async (file) => fs.access(file).then(() => true).catch(() => false)
const draftPath = await fileExists(preferredDraftPath) ? preferredDraftPath : fallbackDraftPath
const draft = await readJson(draftPath)
const context = await readJson(contextPath)
const previousOutput = await readJson(outputPath)

const countryLines = context.features
  .filter((feature) => feature.properties?.layer === 'countries')
  .flatMap((feature) => turf.flatten(feature).features.map((part) => turf.polygonToLine(part)))
const countryBoundary = turf.featureCollection(countryLines)
const hasDraftPassage = draft.features.some((feature) => ['passage'].includes(feature.properties?.id))
const passageFeatures = hasDraftPassage ? [] : previousOutput.features.filter((feature) => feature.properties?.id === 'passage')
const sourceFeatures = [...draft.features, ...passageFeatures]
const draftBoundaries = turf.featureCollection(sourceFeatures
  .filter((feature) => feature.geometry?.type === 'Polygon')
  .map((feature, index) => { const line = turf.polygonToLine(feature); line.properties = { sourceKey: `${feature.properties?.id || 'unknown'}-${index}` }; return line }))

const palette = {
  breeding: { label: '繁殖地', color: '#d47761' },
  stopover: { label: '停歇地', color: '#c89a58' },
  passage: { label: '迁徙通道', color: '#4f9f98' },
  wintering: { label: '越冬地', color: '#607fa1' },
}
// Broad cartographic snap tolerance for hand-drawn boundaries. This keeps
// near-country and near-zone edges visually coherent without pulling distant
// coastlines or the intentionally detached southwest Korea edge.
const SNAP_THRESHOLD_KM = 45
const MIN_CONTIGUOUS_SNAP_POINTS = 3

const nearestBoundaryCandidate = (point, currentKey) => {
  const pointFeature = turf.point(point)
  const candidates = []
  const countryCandidate = turf.nearestPointOnLine(countryBoundary, pointFeature, { units: 'kilometers' })
  candidates.push({ candidate: countryCandidate, line: countryBoundary, distance: turf.distance(pointFeature, countryCandidate, { units: 'kilometers' }), source: 'country' })
  for (const boundary of draftBoundaries.features.filter((item) => item.properties?.sourceKey !== currentKey)) {
    const nearby = turf.nearestPointOnLine(boundary, pointFeature, { units: 'kilometers' })
    candidates.push({ candidate: nearby, line: boundary, distance: turf.distance(pointFeature, nearby, { units: 'kilometers' }), source: 'zone' })
  }
  return candidates.sort((a, b) => a.distance - b.distance)[0]
}

// Snap only contiguous runs to one canonical line. Independent point snaps
// are what caused the former jagged, non-coincident zone edges.
const snapNearBoundaries = (ring, currentKey) => {
  const result = ring.slice()
  let snappedSegments = 0
  for (let start = 0; start < ring.length;) {
    const first = nearestBoundaryCandidate(ring[start], currentKey)
    if (!first || first.distance > SNAP_THRESHOLD_KM) { start += 1; continue }
    let end = start
    while (end + 1 < ring.length) {
      const next = nearestBoundaryCandidate(ring[end + 1], currentKey)
      if (!next || next.distance > SNAP_THRESHOLD_KM || next.source !== first.source) break
      end += 1
    }
    if (end - start + 1 >= MIN_CONTIGUOUS_SNAP_POINTS) {
      for (let index = start; index <= end; index += 1) {
        const projected = turf.nearestPointOnLine(first.line, turf.point(ring[index]), { units: 'kilometers' })
        result[index] = projected.geometry.coordinates
      }
      snappedSegments += 1
    }
    start = Math.max(end + 1, start + 1)
  }
  return { ring: result, snappedSegments }
}

const cleanFeature = (feature, polygonIndex = 0, sourceKey = '') => {
  const rawId = feature.properties?.id
  const id = rawId === 'nonBreeding' ? 'wintering' : rawId
  const style = palette[id] || palette.passage
  let ring = feature.geometry?.coordinates?.[0] || []
  if (ring.length > 1 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1]) ring = ring.slice(0, -1)
  const snapped = snapNearBoundaries(ring, sourceKey)
  ring = snapped.ring
  if (ring.length < 3) return null
  let polygon = turf.polygon([[...ring, ring[0]]])
  // A small smoothing pass removes hand-click spikes while retaining the drawn footprint.
  polygon = turf.polygonSmooth(polygon, { iterations: 1 }).features[0]
  polygon = turf.simplify(polygon, { tolerance: 0.035, highQuality: true, mutate: false })
  polygon = turf.cleanCoords(polygon)
  return {
    type: 'Feature',
    properties: {
      id,
      polygon_index: polygonIndex,
      label: style.label,
      color: style.color,
      source_basis: 'user-drawn draft on East Asia map; Natural Earth near-border alignment',
      geometry_status: 'user_drawn_smoothed_aligned',
      alignment_tolerance_km: SNAP_THRESHOLD_KM,
      smoothing: 'turf polygonSmooth iteration 1 + simplify 0.035 degrees',
      is_legal_boundary: false,
      is_individual_gps_track: false,
      snapped_segments: snapped.snappedSegments,
      topology_status: 'shared_edges_reconciled',
      clip_mask: 'stopover',
    },
    geometry: polygon.geometry,
  }
}

const cleaned = sourceFeatures.flatMap((feature, sourceIndex) => {
    const rawId = feature.properties?.id
    const id = rawId === 'nonBreeding' ? 'wintering' : rawId
    if (!palette[id]) return []
    if (feature.geometry?.type !== 'Polygon') {
      const style = palette[id]
      return [{ ...feature, properties: { ...feature.properties, id, polygon_index: sourceIndex, label: style.label, color: style.color, alignment_tolerance_km: SNAP_THRESHOLD_KM, topology_status: 'shared_edges_reconciled', clip_mask: 'stopover' } }]
    }
    const cleanedFeature = cleanFeature({ ...feature, properties: { ...feature.properties, id } }, sourceIndex, `${id}-${sourceIndex}`)
    return cleanedFeature ? [cleanedFeature] : []
  })

const unionFeatures = (features) => {
  let result = null
  for (const feature of features) {
    if (!result) result = feature
    else {
      try { result = turf.union(turf.featureCollection([result, feature])) || result } catch { /* Keep separate polygons when union is invalid. */ }
    }
  }
  return result
}

// Stopover polygons are the authoritative mask: passage and wintering areas
// remain separate where they do not overlap, but never stack underneath it.
const stopoverMask = unionFeatures(cleaned.filter((feature) => feature.properties.id === 'stopover'))
const clipped = cleaned.flatMap((feature) => {
  if (!stopoverMask || !['passage', 'wintering'].includes(feature.properties.id)) return [feature]
  try {
    const difference = turf.difference(turf.featureCollection([feature, stopoverMask]))
    if (!difference) return []
    return [{ ...difference, properties: { ...feature.properties, topology_status: 'shared_edges_reconciled', clip_mask: 'stopover' } }]
  } catch {
    return [feature]
  }
})

const nextIndexById = new Map()
clipped.forEach((feature) => {
  const id = feature.properties.id
  feature.properties.polygon_index = nextIndexById.get(id) || 0
  nextIndexById.set(id, feature.properties.polygon_index + 1)
})
const output = {
  type: 'FeatureCollection',
  features: clipped,
}
await fs.writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8')
console.log(`Wrote ${outputPath}`)
console.log(`Features: ${output.features.length}; types: ${output.features.map((feature) => `${feature.properties.id}:${feature.geometry.type}`).join(', ')}`)
