import migrationJourneysData from '../data/migration-journeys.json' with { type: 'json' }
import storkDistributionData from '../data/oriental-stork-distribution-zones.json' with { type: 'json' }

export const MIGRATION_FPS = 30
export const MIGRATION_DURATION_IN_FRAMES = 24 * MIGRATION_FPS
export const MIGRATION_TERM_COUNT = 24

const profile = migrationJourneysData.species?.['YR-C009']
const terms = Array.isArray(profile?.terms) ? profile.terms : []

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const haversineKm = (a, b) => {
  const rad = Math.PI / 180
  const dLat = (b[1] - a[1]) * rad
  const dLon = (b[0] - a[0]) * rad
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))))
}

export const MIGRATION_TERMS = terms.map((item) => item.term)
export const MIGRATION_COORDINATES = terms.map((item) => [...item.coordinates])

const cumulative = [0]
for (let index = 1; index < MIGRATION_COORDINATES.length; index += 1) {
  const distance = haversineKm(MIGRATION_COORDINATES[index - 1], MIGRATION_COORDINATES[index])
  cumulative.push(cumulative[index - 1] + (Number.isFinite(distance) ? distance : 0))
}

export const MIGRATION_CUMULATIVE_DISTANCE_KM = cumulative
export const MIGRATION_TOTAL_DISTANCE_KM = cumulative.at(-1) || 0
export const MIGRATION_TERM_FRAMES = MIGRATION_TERMS.map((_, index) => {
  if (MIGRATION_TERMS.length <= 1) return 0
  return Math.round(index * (MIGRATION_DURATION_IN_FRAMES - 1) / (MIGRATION_TERMS.length - 1))
})
export const MIGRATION_TERM_MARKERS = MIGRATION_TERMS.map((term, termIndex) => ({
  term,
  termIndex,
  frame: MIGRATION_TERM_FRAMES[termIndex],
  routeProgress: MIGRATION_TOTAL_DISTANCE_KM > 0
    ? cumulative[termIndex] / MIGRATION_TOTAL_DISTANCE_KM
    : termIndex / Math.max(1, MIGRATION_TERMS.length - 1),
}))

export const MIGRATION_MAP_BOUNDS = { minLon: 78, maxLon: 145, minLat: 20, maxLat: 55 }

const ZONE_LABELS = {
  wintering: '越冬地',
  stopover: '停歇地',
  passage: '迁徙通道',
  breeding: '繁殖地',
}

const ZONE_FALLBACKS = [
  { id: 'wintering', routeProgress: 0, anchor: MIGRATION_COORDINATES[0] || [0, 0] },
  { id: 'stopover', routeProgress: .135, anchor: [118.7, 33.76] },
  { id: 'passage', routeProgress: .187, anchor: [123.27, 40.61] },
  { id: 'breeding', routeProgress: .212, anchor: [131.6, 46.34] },
]

const normalizeFeatureRings = (feature) => {
  const geometry = feature?.geometry
  if (!geometry) return []
  if (geometry.type === 'Polygon') return geometry.coordinates || []
  if (geometry.type === 'MultiPolygon') return (geometry.coordinates || []).flatMap((polygon) => polygon || [])
  return []
}

const pointInRing = (point, ring) => {
  if (!Array.isArray(point) || !Array.isArray(ring) || ring.length < 3) return false
  let inside = false
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const a = ring[index]
    const b = ring[previous]
    const crosses = ((a[1] > point[1]) !== (b[1] > point[1]))
      && point[0] < ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1]) + a[0]
    if (crosses) inside = !inside
  }
  return inside
}

const pointInFeature = (point, feature) => normalizeFeatureRings(feature).some((ring) => pointInRing(point, ring))

const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const segmentIntersection = (a, b, c, d) => {
  const denominator = cross(a, b, c) - cross(a, b, d)
  if (Math.abs(denominator) < 1e-10) return null
  const t = cross(c, d, a) / -denominator
  const u = -cross(a, b, c) / -denominator
  if (t < -1e-8 || t > 1 + 1e-8 || u < -1e-8 || u > 1 + 1e-8) return null
  return {
    t: clamp(t, 0, 1),
    point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
  }
}

const frameForRouteOrdinal = (ordinal, termFrames = MIGRATION_TERM_FRAMES) => {
  if (termFrames.length <= 1) return termFrames[0] || 0
  const safe = clamp(Number(ordinal) || 0, 0, termFrames.length - 1)
  const index = Math.min(termFrames.length - 2, Math.floor(safe))
  const ratio = safe - index
  return Math.round(termFrames[index] + ratio * (termFrames[index + 1] - termFrames[index]))
}

const routeProgressForOrdinal = (ordinal, cumulativeDistances = MIGRATION_CUMULATIVE_DISTANCE_KM) => {
  if (cumulativeDistances.length <= 1) return 0
  const safe = clamp(Number(ordinal) || 0, 0, cumulativeDistances.length - 1)
  const index = Math.min(cumulativeDistances.length - 2, Math.floor(safe))
  const ratio = safe - index
  const start = cumulativeDistances[index] || 0
  const end = cumulativeDistances[index + 1] || start
  const totalDistance = cumulativeDistances.at(-1) || 0
  return totalDistance > 0 ? clamp((start + (end - start) * ratio) / totalDistance, 0, 1) : 0
}

const boundsForFeatures = (features) => {
  const coordinates = features.flatMap((feature) => normalizeFeatureRings(feature).flat())
  if (!coordinates.length) return null
  const lons = coordinates.map((point) => point[0])
  const lats = coordinates.map((point) => point[1])
  return [[Math.min(...lats), Math.min(...lons)], [Math.max(...lats), Math.max(...lons)]]
}

const interiorPointForFeature = (feature) => {
  const rings = normalizeFeatureRings(feature).filter((ring) => ring.length >= 3)
  if (!rings.length) return null
  const points = rings.flat()
  const lons = points.map((point) => point[0])
  const lats = points.map((point) => point[1])
  const minLon = Math.min(...lons)
  const maxLon = Math.max(...lons)
  const minLat = Math.min(...lats)
  const maxLat = Math.max(...lats)
  const candidates = [
    [(minLon + maxLon) / 2, (minLat + maxLat) / 2],
    [points.reduce((sum, point) => sum + point[0], 0) / points.length, points.reduce((sum, point) => sum + point[1], 0) / points.length],
  ]
  for (let row = 1; row <= 5; row += 1) {
    for (let column = 1; column <= 5; column += 1) {
      candidates.push([minLon + (maxLon - minLon) * column / 6, minLat + (maxLat - minLat) * row / 6])
    }
  }
  return candidates.find((candidate) => pointInFeature(candidate, feature)) || points[0]
}

const labelAnchorForFeatures = (features, fallback) => {
  const candidates = features
    .map((feature) => ({ feature, point: interiorPointForFeature(feature) }))
    .filter((item) => item.point)
    .sort((left, right) => normalizeFeatureRings(right.feature).flat().length - normalizeFeatureRings(left.feature).flat().length)
  return [...(candidates[0]?.point || fallback)]
}

export const buildMigrationZoneLabelAnchors = (features = [], fallbackCoordinate = MIGRATION_COORDINATES[0] || [0, 0]) => Object.keys(ZONE_LABELS).reduce((anchors, id) => {
  const matching = (Array.isArray(features) ? features : []).filter((feature) => feature.properties?.id === id)
  anchors[id] = labelAnchorForFeatures(matching, fallbackCoordinate)
  return anchors
}, {})

/**
 * Build first-touch zone events from the fetched distribution GeoJSON. The
 * route is intentionally treated as a representative annual narrative, so
 * one event is emitted per ecological zone id even when polygons overlap.
 */
export const buildMigrationZoneEvents = (features = [], options = {}) => {
  const coordinates = Array.isArray(options.coordinates) && options.coordinates.length
    ? options.coordinates
    : MIGRATION_COORDINATES
  const termFrames = Array.isArray(options.termFrames) && options.termFrames.length === coordinates.length
    ? options.termFrames
    : coordinates.map((_, index) => Math.round(index * (MIGRATION_DURATION_IN_FRAMES - 1) / Math.max(1, coordinates.length - 1)))
  const cumulativeDistances = Array.isArray(options.cumulativeDistances) && options.cumulativeDistances.length === coordinates.length
    ? options.cumulativeDistances
    : coordinates.reduce((values, coordinate, index) => {
      if (index === 0) return [0]
      const distance = haversineKm(coordinates[index - 1], coordinate)
      values.push(values.at(-1) + (Number.isFinite(distance) ? distance : 0))
      return values
    }, [])
  const usesDefaultRoute = coordinates === MIGRATION_COORDINATES
  const genericFallbackProgress = { wintering: 0, stopover: .28, passage: .44, breeding: .58 }
  const grouped = new Map()
  ;(Array.isArray(features) ? features : []).forEach((feature, featureIndex) => {
    const id = feature?.properties?.id
    if (!ZONE_LABELS[id]) return
    if (!grouped.has(id)) grouped.set(id, { id, features: [], featureIndexes: [] })
    grouped.get(id).features.push(feature)
    grouped.get(id).featureIndexes.push(featureIndex)
  })
  const events = Object.keys(ZONE_LABELS).map((id) => {
    const group = grouped.get(id)
    const fallback = usesDefaultRoute
      ? (ZONE_FALLBACKS.find((item) => item.id === id) || ZONE_FALLBACKS[0])
      : {
          id,
          routeProgress: genericFallbackProgress[id] || 0,
          anchor: coordinates[Math.round((genericFallbackProgress[id] || 0) * Math.max(0, coordinates.length - 1))] || coordinates[0] || [0, 0],
        }
    let ordinal = null
    let anchor = fallback.anchor
    if (group?.features.length) {
      for (let segment = 0; segment < coordinates.length - 1 && ordinal === null; segment += 1) {
        const a = coordinates[segment]
        const b = coordinates[segment + 1]
        if (segment === 0 && group.features.some((feature) => pointInFeature(a, feature))) {
          ordinal = 0
          anchor = a
          break
        }
        const candidates = []
        group.features.forEach((feature) => normalizeFeatureRings(feature).forEach((ring) => {
          for (let edge = 0; edge < ring.length - 1; edge += 1) {
            const intersection = segmentIntersection(a, b, ring[edge], ring[edge + 1])
            if (intersection) candidates.push(intersection)
          }
        }))
        if (candidates.length) {
          candidates.sort((left, right) => left.t - right.t)
          const candidate = candidates[0]
          ordinal = segment + candidate.t
          anchor = candidate.point
        }
      }
      if (ordinal === null) {
        const containingIndex = coordinates.findIndex((point) => group.features.some((feature) => pointInFeature(point, feature)))
        if (containingIndex >= 0) {
          ordinal = containingIndex
          anchor = coordinates[containingIndex]
        }
      }
    }
    if (ordinal === null) {
      ordinal = (cumulativeDistances.at(-1) || 0) > 0
        ? coordinates.findIndex((point) => point[0] === fallback.anchor[0] && point[1] === fallback.anchor[1])
        : 0
      if (ordinal < 0) ordinal = fallback.routeProgress * Math.max(1, coordinates.length - 1)
    }
    const routeProgress = group?.features.length ? routeProgressForOrdinal(ordinal, cumulativeDistances) : fallback.routeProgress
    const triggerFrame = group?.features.length ? frameForRouteOrdinal(ordinal, termFrames) : frameForRouteOrdinal(fallback.routeProgress * Math.max(1, coordinates.length - 1), termFrames)
    return {
      id,
      label: ZONE_LABELS[id],
      triggerFrame,
      routeProgress,
      anchor: [...anchor],
      labelAnchor: labelAnchorForFeatures(group?.features || [], fallback.anchor),
      featureIndexes: group?.featureIndexes || [],
      bounds: group?.features.length ? boundsForFeatures(group.features) : null,
    }
  })
  return events.sort((left, right) => left.triggerFrame - right.triggerFrame)
}

export const MIGRATION_ZONE_FEATURES = storkDistributionData?.features || []
export const MIGRATION_ZONE_EVENTS = buildMigrationZoneEvents(MIGRATION_ZONE_FEATURES)
export const MIGRATION_ZONE_LABEL_ANCHORS = buildMigrationZoneLabelAnchors(MIGRATION_ZONE_FEATURES)
// Keep the wintering label in the western interior of its large polygon so it
// remains legible beside the frame-zero bird marker (the route starts farther
// east). The point is still validated against the source geometry above.
if (MIGRATION_ZONE_FEATURES.some((feature) => feature.properties?.id === 'wintering')) {
  MIGRATION_ZONE_LABEL_ANCHORS.wintering = [111.8, 30.8]
}
export const zoneEventForFrame = (frame = 0) => {
  const target = clamp(Number(frame) || 0, 0, MIGRATION_DURATION_IN_FRAMES - 1)
  return MIGRATION_ZONE_EVENTS.reduce((last, event) => event.triggerFrame <= target ? event : last, null)
}

export const MIGRATION_ZONE_REVEAL_PHASES = {
  dive: 18,
  pulse: 10,
  trace: 20,
  fill: 12,
  return: 18,
}
export const MIGRATION_ZONE_REVEAL_DURATION = Object.values(MIGRATION_ZONE_REVEAL_PHASES).reduce((sum, value) => sum + value, 0)

const smoothstep = (value) => {
  const clamped = clamp(value, 0, 1)
  return clamped * clamped * (3 - 2 * clamped)
}

export const zoneVisualStateForFrame = (frame = 0) => {
  const target = clamp(Number(frame) || 0, 0, MIGRATION_DURATION_IN_FRAMES - 1)
  const states = Object.keys(ZONE_LABELS).reduce((result, id) => {
    result[id] = { id, label: ZONE_LABELS[id], visible: false, labelOpacity: 0, boundaryProgress: 0, fillOpacity: 0, active: false, phase: 'pending', progress: 0 }
    return result
  }, {})
  MIGRATION_ZONE_EVENTS.forEach((event) => {
    const local = target - event.triggerFrame
    if (local < 0) return
    if (event.id === 'wintering' && local === 0) {
      states[event.id] = { ...states[event.id], visible: true, labelOpacity: 1, boundaryProgress: 1, fillOpacity: 1, phase: 'revealed', progress: 1 }
      return
    }
    if (local >= MIGRATION_ZONE_REVEAL_DURATION) {
      states[event.id] = { ...states[event.id], visible: true, labelOpacity: 1, boundaryProgress: 1, fillOpacity: 1, phase: 'revealed', progress: 1 }
      return
    }
    const diveEnd = MIGRATION_ZONE_REVEAL_PHASES.dive
    const pulseEnd = diveEnd + MIGRATION_ZONE_REVEAL_PHASES.pulse
    const traceEnd = pulseEnd + MIGRATION_ZONE_REVEAL_PHASES.trace
    const fillEnd = traceEnd + MIGRATION_ZONE_REVEAL_PHASES.fill
    const phase = local < diveEnd ? 'dive' : local < pulseEnd ? 'pulse' : local < traceEnd ? 'trace' : local < fillEnd ? 'fill' : 'return'
    const traceProgress = local < pulseEnd ? 0 : local < traceEnd ? smoothstep((local - pulseEnd) / MIGRATION_ZONE_REVEAL_PHASES.trace) : 1
    const fillProgress = local < traceEnd ? 0 : local < fillEnd ? smoothstep((local - traceEnd) / MIGRATION_ZONE_REVEAL_PHASES.fill) : 1
    const returnProgress = local < fillEnd ? 0 : smoothstep((local - fillEnd) / MIGRATION_ZONE_REVEAL_PHASES.return)
    states[event.id] = {
      ...states[event.id],
      visible: true,
      labelOpacity: Math.min(1, fillProgress + returnProgress),
      boundaryProgress: traceProgress,
      fillOpacity: fillProgress,
      active: true,
      phase,
      progress: clamp(local / MIGRATION_ZONE_REVEAL_DURATION, 0, 1),
    }
  })
  return states
}

export const MIGRATION_ZONE_CAMERA_DURATION = MIGRATION_ZONE_REVEAL_DURATION

export const cameraForFrame = (frame = 0) => {
  const safeFrame = clamp(Number(frame) || 0, 0, MIGRATION_DURATION_IN_FRAMES - 1)
  const sample = sampleRouteAtFrame(safeFrame)
  const progress = safeFrame / Math.max(1, MIGRATION_DURATION_IN_FRAMES - 1)
  const baseScale = progress < .24
    ? 1.04 + (1.14 - 1.04) * smoothstep(progress / .24)
    : progress > .72
      ? 1.14 + (1.2 - 1.14) * smoothstep((progress - .72) / .28)
      : 1.14
  const activeEvent = MIGRATION_ZONE_EVENTS.find((event) => safeFrame >= event.triggerFrame && safeFrame < event.triggerFrame + MIGRATION_ZONE_CAMERA_DURATION && event.id !== 'wintering')
  if (!activeEvent || !sample) return { center: [...(sample?.coordinate || MIGRATION_COORDINATES[0] || [0, 0])], scale: baseScale, lookAhead: [...(sample?.coordinate || MIGRATION_COORDINATES[0] || [0, 0])], zoneId: null }
  const local = safeFrame - activeEvent.triggerFrame
  const half = MIGRATION_ZONE_CAMERA_DURATION / 2
  const focus = local < half ? smoothstep(local / half) : 1 - smoothstep((local - half) / half)
  const center = [
    sample.coordinate[0] + (activeEvent.anchor[0] - sample.coordinate[0]) * focus * .62,
    sample.coordinate[1] + (activeEvent.anchor[1] - sample.coordinate[1]) * focus * .62,
  ]
  return { center, scale: baseScale * (1 + .18 * focus), lookAhead: [...activeEvent.anchor], zoneId: activeEvent.id }
}

const FLIGHT_DIRECTION_TERMS = new Set(['northbound', 'southbound'])
const flightWindows = []
for (let index = 0; index < MIGRATION_COORDINATES.length - 1; index += 1) {
  const distance = haversineKm(MIGRATION_COORDINATES[index], MIGRATION_COORDINATES[index + 1])
  const directional = FLIGHT_DIRECTION_TERMS.has(terms[index]?.phase) || FLIGHT_DIRECTION_TERMS.has(terms[index + 1]?.phase)
  if (distance >= 45 || directional) flightWindows.push({ start: MIGRATION_TERM_FRAMES[index], end: MIGRATION_TERM_FRAMES[index + 1] })
}

const mergedFlightWindows = flightWindows.reduce((merged, window) => {
  const previous = merged.at(-1)
  if (previous && window.start <= previous.end + 1) previous.end = Math.max(previous.end, window.end)
  else merged.push({ ...window })
  return merged
}, [])

export const MIGRATION_FLIGHT_CUES = mergedFlightWindows.flatMap(({ start, end }) => {
  const cues = []
  const interval = Math.max(1, Math.round(MIGRATION_FPS * 3.6))
  for (let frame = start + Math.min(24, Math.max(1, Math.round((end - start) * .2))); frame < end; frame += interval) cues.push(frame)
  return cues
}).filter((frame, index, all) => index === 0 || frame - all[index - 1] >= Math.round(MIGRATION_FPS * 2.5))

export const flightCueForFrame = (frame = 0) => {
  const target = clamp(Number(frame) || 0, 0, MIGRATION_DURATION_IN_FRAMES - 1)
  return MIGRATION_FLIGHT_CUES.find((cue) => cue === target) ?? null
}

export const frameForTerm = (termIndex = 0) => {
  if (!MIGRATION_TERM_FRAMES.length) return 0
  const index = clamp(Math.round(Number(termIndex) || 0), 0, MIGRATION_TERM_FRAMES.length - 1)
  return MIGRATION_TERM_FRAMES[index]
}

export const termForFrame = (frame = 0) => {
  if (!MIGRATION_TERM_FRAMES.length) return 0
  const target = clamp(Math.round(Number(frame) || 0), 0, MIGRATION_DURATION_IN_FRAMES - 1)
  let nearest = 0
  let nearestDistance = Infinity
  MIGRATION_TERM_FRAMES.forEach((termFrame, index) => {
    const distance = Math.abs(termFrame - target)
    if (distance < nearestDistance) {
      nearest = index
      nearestDistance = distance
    }
  })
  return nearest
}

const routeIntervalForFrame = (frame) => {
  const target = clamp(Number(frame) || 0, 0, MIGRATION_DURATION_IN_FRAMES - 1)
  if (MIGRATION_TERM_FRAMES.length <= 1) return { index: 0, ratio: 0 }
  let index = MIGRATION_TERM_FRAMES.findIndex((termFrame) => termFrame >= target)
  if (index <= 0) return { index: 0, ratio: 0 }
  if (index < 0) index = MIGRATION_TERM_FRAMES.length - 1
  const startFrame = MIGRATION_TERM_FRAMES[index - 1]
  const endFrame = MIGRATION_TERM_FRAMES[index]
  const span = Math.max(1, endFrame - startFrame)
  return { index: index - 1, ratio: clamp((target - startFrame) / span, 0, 1) }
}

export const routeProgressForFrame = (frame = 0) => {
  if (!MIGRATION_CUMULATIVE_DISTANCE_KM.length) return 0
  const { index, ratio } = routeIntervalForFrame(frame)
  const start = MIGRATION_CUMULATIVE_DISTANCE_KM[index] || 0
  const end = MIGRATION_CUMULATIVE_DISTANCE_KM[Math.min(index + 1, MIGRATION_CUMULATIVE_DISTANCE_KM.length - 1)] || start
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 0
  const distance = start + (end - start) * ratio
  return MIGRATION_TOTAL_DISTANCE_KM > 0 ? clamp(distance / MIGRATION_TOTAL_DISTANCE_KM, 0, 1) : 0
}

const bearingFor = (a, b) => {
  if (!a || !b) return 0
  const bearing = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI
  return Number.isFinite(bearing) ? bearing : 0
}

export const sampleRouteAtFrame = (frame = 0) => {
  const coordinates = MIGRATION_COORDINATES
  if (!coordinates.length) return null
  const safeFrame = clamp(Number(frame) || 0, 0, MIGRATION_DURATION_IN_FRAMES - 1)
  const { index, ratio } = routeIntervalForFrame(safeFrame)
  const routeProgress = routeProgressForFrame(safeFrame)
  const start = coordinates[index] || coordinates[0]
  const end = coordinates[Math.min(index + 1, coordinates.length - 1)] || start
  const coordinate = [
    start[0] + (end[0] - start[0]) * ratio,
    start[1] + (end[1] - start[1]) * ratio,
  ]
  const next = coordinates[Math.min(index + 1, coordinates.length - 1)] || coordinate
  const previous = coordinates[Math.max(0, index - 1)] || coordinate
  return {
    frame: safeFrame,
    termIndex: termForFrame(safeFrame),
    term: MIGRATION_TERMS[termForFrame(safeFrame)] || '',
    segmentIndex: index,
    segmentProgress: ratio,
    routeProgress,
    coordinate,
    next,
    bearing: bearingFor(previous, next),
    distanceKm: MIGRATION_TOTAL_DISTANCE_KM * routeProgress,
  }
}

export const migrationTimeline = {
  fps: MIGRATION_FPS,
  durationInFrames: MIGRATION_DURATION_IN_FRAMES,
  terms: MIGRATION_TERMS,
  coordinates: MIGRATION_COORDINATES,
  cumulativeDistanceKm: MIGRATION_CUMULATIVE_DISTANCE_KM,
  totalDistanceKm: MIGRATION_TOTAL_DISTANCE_KM,
  termFrames: MIGRATION_TERM_FRAMES,
  zoneEvents: MIGRATION_ZONE_EVENTS,
  zoneLabelAnchors: MIGRATION_ZONE_LABEL_ANCHORS,
}
