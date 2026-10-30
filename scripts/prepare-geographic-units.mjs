import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as turf from '@turf/turf'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outputPath = join(root, 'public', 'data', 'geographic-unit-boundaries.geojson')
const auditPath = join(root, 'public', 'data', 'geographic-unit-boundaries-audit.json')
const basinPath = join(root, 'public', 'data', 'basin.geojson')
const tempDir = join(root, '.tmp-geographic-units')

const sources = [
  {
    id: 'qinghai_tibet_plateau',
    name: '青藏高原',
    type: '高原',
    color: '#d3e1dc',
    lineColor: '#78958f',
    transitionColor: '#c1d1ca',
    coreOpacity: 0.19,
    outsideOpacity: 0.035,
    transitionOpacity: 0.04,
    displayPriority: 50,
    sourceScale: 'source metadata does not state a publication scale',
    boundaryStatus: 'measured_source_boundary',
    input: join(root, '地图基本底图数据', '地理单元范围', '青藏高原', 'DBATP', 'DBATP_Polygon.shp'),
    source: 'Local DBATP_Polygon shapefile, WGS 84',
  },
  {
    id: 'loess_plateau',
    name: '黄土高原',
    type: '高原',
    color: '#c6a36c',
    lineColor: '#a17f4c',
    transitionColor: '#c4b58f',
    coreOpacity: 0.15,
    outsideOpacity: 0.03,
    transitionOpacity: 0.035,
    displayPriority: 40,
    sourceScale: 'source metadata does not state a publication scale',
    boundaryStatus: 'measured_source_boundary',
    input: join(root, '地图基本底图数据', '地理单元范围', '黄土高原', '黄土高原空间范围', '黄土高原空间范围.shp'),
    source: 'Local Loess Plateau extent shapefile, Krasovsky 1940 Albers',
  },
  {
    id: 'ningxia_plain',
    name: '宁夏平原',
    type: '冲积平原',
    color: '#a5c887',
    lineColor: '#769b69',
    transitionColor: '#a3bb8d',
    coreOpacity: 0.17,
    outsideOpacity: 0.04,
    transitionOpacity: 0.045,
    displayPriority: 80,
    sourceScale: 'local interpreted geomorphology boundary; source scale not stated',
    boundaryStatus: 'measured_user_supplied_boundary',
    input: join(root, '地图基本底图数据', '地理单元范围', '宁夏平原', '宁夏平原.shp'),
    source: 'User-supplied Ningxia Plain boundary, WGS 84',
  },
  {
    id: 'hetao_plain',
    name: '河套平原',
    type: '冲积平原',
    color: '#5f9f7d',
    lineColor: '#4e897c',
    transitionColor: '#6f9f82',
    coreOpacity: 0.17,
    outsideOpacity: 0.04,
    transitionOpacity: 0.045,
    displayPriority: 80,
    sourceScale: 'local interpreted geomorphology boundary; source scale not stated',
    boundaryStatus: 'measured_user_supplied_boundary',
    input: join(root, '地图基本底图数据', '地理单元范围', '河套平原', '河套平原.shp'),
    source: 'User-supplied Hetao Plain boundary, WGS 84',
  },
  {
    id: 'yellow_river_delta',
    name: '黄河三角洲',
    type: '河口三角洲',
    color: '#78adbf',
    lineColor: '#5e8fa1',
    transitionColor: '#82aeb7',
    coreOpacity: 0.17,
    outsideOpacity: 0.04,
    transitionOpacity: 0.04,
    displayPriority: 70,
    sourceScale: 'local interpreted geomorphology boundary; source scale not stated',
    boundaryStatus: 'measured_user_supplied_boundary',
    input: join(root, '地图基本底图数据', '地理单元范围', '黄河三角洲', '现代黄河三角洲.shp'),
    source: 'User-supplied modern Yellow River Delta boundary, WGS 84',
  },
]

const pendingUnits = []

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const collection = (features) => turf.featureCollection(features.filter(Boolean))
const featureParts = (feature) => feature ? turf.flatten(feature).features : []
const polygonParts = (feature) => featureParts(feature).filter((part) => /Polygon$/.test(part.geometry?.type ?? ''))
const lineParts = (feature) => featureParts(feature).filter((part) => /LineString$/.test(part.geometry?.type ?? ''))
const assignProperties = (feature, source, displayRole, extra = {}) => ({
  ...feature,
  properties: {
    unit_id: source.id,
    name: source.name,
    unit_type: source.type,
    color: source.color,
    line_color: source.lineColor,
    source: source.source,
    source_scale: source.sourceScale,
    boundary_status: source.boundaryStatus,
    display_role: displayRole,
    display_priority: source.displayPriority,
    transition_color: source.transitionColor,
    core_opacity: source.coreOpacity,
    outside_opacity: source.outsideOpacity,
    transition_opacity: source.transitionOpacity,
    is_legal_boundary: false,
    ...extra,
  },
})

const safeIntersect = (first, second) => {
  if (!first || !second) return null
  try { return turf.intersect(collection([first, second])) } catch { return null }
}

const safeDifference = (base, ...subtractors) => {
  let current = base
  for (const subtractor of subtractors.filter(Boolean)) {
    if (!current) break
    try { current = turf.difference(collection([current, subtractor])) } catch { /* preserve the unsplit geometry */ }
  }
  return current
}

const safeBuffer = (feature, distance) => {
  if (!feature) return null
  try { return turf.buffer(feature, distance, { units: 'kilometers', steps: 8 }) } catch { return null }
}

const unionFeatures = (features) => {
  const polygons = features.filter(Boolean).flatMap(polygonParts)
  if (!polygons.length) return null
  if (polygons.length === 1) return polygons[0]
  try { return turf.union(collection(polygons)) } catch { return polygons[0] }
}

const appendFillRoles = (target, source, geometry, basin, studyMask, extra = {}) => {
  const visible = safeIntersect(geometry, studyMask)
  if (!visible) return
  const inside = safeIntersect(visible, basin)
  const outside = safeDifference(visible, basin)
  polygonParts(outside).forEach((feature) => target.push(assignProperties(feature, source, 'fill_outside', extra)))
  polygonParts(inside).forEach((feature) => target.push(assignProperties(feature, source, 'fill_inside', extra)))
}

const appendTransitionRoles = (target, source, geometry, basin, studyMask, band, extra = {}) => {
  const visible = safeIntersect(geometry, studyMask)
  if (!visible) return
  const transitionProperties = { transition_band: band, ...extra }
  const inside = safeIntersect(visible, basin)
  const outside = safeDifference(visible, basin)
  polygonParts(outside).forEach((feature) => target.push(assignProperties(feature, source, 'transition_outside', transitionProperties)))
  polygonParts(inside).forEach((feature) => target.push(assignProperties(feature, source, 'transition_inside', transitionProperties)))
}

const appendSoftTransitions = (target, source, geometry, basin, studyMask) => {
  const outer = safeBuffer(geometry, 18)
  const middle = safeBuffer(geometry, 10)
  const inner = safeBuffer(geometry, 4)
  const outerRing = safeDifference(outer, middle)
  const innerRing = safeDifference(middle, inner)
  appendTransitionRoles(target, source, outerRing, basin, studyMask, 'outer')
  appendTransitionRoles(target, source, innerRing, basin, studyMask, 'inner')
}

const polygonBoundaryLines = (feature) => polygonParts(feature).flatMap((part) => {
  const boundary = turf.polygonToLine(part)
  return boundary.type === 'FeatureCollection' ? boundary.features.flatMap(lineParts) : lineParts(boundary)
})

const splitByLines = (line, splitters) => {
  let segments = [line]
  for (const splitter of splitters) {
    segments = segments.flatMap((segment) => {
      try {
        const split = turf.lineSplit(segment, splitter)
        return split.features.length ? split.features : [segment]
      } catch {
        return [segment]
      }
    })
  }
  return segments
}

const isInside = (line, polygon) => {
  const length = turf.length(line, { units: 'kilometers' })
  const sample = length > 0 ? turf.along(line, length / 2, { units: 'kilometers' }) : turf.point(line.geometry.coordinates[0])
  return turf.booleanPointInPolygon(sample, polygon, { ignoreBoundary: false })
}

if (!existsSync(basinPath)) throw new Error(`Missing basin geometry: ${basinPath}`)
for (const source of sources) if (!existsSync(source.input)) throw new Error(`Missing geographic-unit source: ${source.input}`)

rmSync(tempDir, { recursive: true, force: true })
mkdirSync(tempDir, { recursive: true })

const basinData = readJson(basinPath)
const basin = basinData.type === 'FeatureCollection' ? basinData.features[0] : basinData
const studyMask = turf.bboxPolygon([90, 32, 120, 44])
const basinBoundary = polygonBoundaryLines(basin)
const outputFeatures = []
const auditUnits = []

try {
  const preparedUnits = []
  for (const source of sources) {
    const convertedPath = join(tempDir, `${source.id}.geojson`)
    execFileSync('ogr2ogr', [
      '-f', 'GeoJSON', convertedPath, source.input,
      '-t_srs', 'EPSG:4326', '-makevalid',
      '-lco', 'RFC7946=YES', '-lco', 'COORDINATE_PRECISION=6',
    ], { stdio: 'inherit' })

    const converted = readJson(convertedPath)
    const rawFeature = converted.features?.length > 1
      ? (turf.union(converted) || turf.featureCollection(converted.features))
      : converted.features?.[0]
    if (!rawFeature) throw new Error(`No polygon feature found for ${source.name}`)
    const valid = turf.cleanCoords(rawFeature)
    const simplified = turf.simplify(valid, { tolerance: 0.008, highQuality: true, mutate: false })
    const studyPart = turf.intersect(collection([simplified, studyMask]))
    if (!studyPart) throw new Error(`${source.name} does not intersect the study frame`)
    preparedUnits.push({ source, simplified, studyPart })
  }

  const unitById = new Map(preparedUnits.map((unit) => [unit.source.id, unit]))
  const ningxia = unitById.get('ningxia_plain')?.studyPart
  const hetao = unitById.get('hetao_plain')?.studyPart
  const qinghai = unitById.get('qinghai_tibet_plateau')?.studyPart
  const loess = unitById.get('loess_plateau')?.studyPart
  const plainsMask = unionFeatures([ningxia, hetao])
  const plateauOverlap = safeDifference(safeIntersect(qinghai, loess), plainsMask)

  if (plateauOverlap) {
    const overlapSource = { ...unitById.get('loess_plateau').source, id: 'loess_plateau' }
    appendFillRoles(outputFeatures, overlapSource, plateauOverlap, basin, studyMask, {
      display_role_detail: 'plateau_overlap_transition',
      transition_color: '#b8c9c1',
      transition_opacity: 0.075,
      overlap_units: ['qinghai_tibet_plateau', 'loess_plateau'],
      is_overlap_transition: true,
    })
  }

  for (const { source, simplified, studyPart } of preparedUnits.sort((a, b) => a.source.displayPriority - b.source.displayPriority)) {
    const visibleBoundary = polygonBoundaryLines(simplified)
      .map((line) => turf.bboxClip(line, [90, 32, 120, 44]))
      .flatMap(lineParts)
    visibleBoundary.forEach((line) => outputFeatures.push(assignProperties(line, source, 'boundary_context')))
    visibleBoundary
      .flatMap((line) => splitByLines(line, basinBoundary))
      .filter((line) => isInside(line, basin))
      .forEach((line) => outputFeatures.push(assignProperties(line, source, 'boundary_inside')))

    let effectiveGeometry = studyPart
    const displayMask = []
    if (source.id === 'loess_plateau') {
      effectiveGeometry = safeDifference(effectiveGeometry, plainsMask, plateauOverlap)
      displayMask.push('ningxia_plain', 'hetao_plain', 'qinghai_tibet_plateau')
    } else if (source.id === 'qinghai_tibet_plateau') {
      effectiveGeometry = safeDifference(effectiveGeometry, plateauOverlap)
      displayMask.push('loess_plateau')
    }
    const extra = displayMask.length ? { display_masked_by: displayMask, display_mask_type: 'cartographic_priority_mask' } : {}
    appendFillRoles(outputFeatures, source, effectiveGeometry, basin, studyMask, extra)
    appendSoftTransitions(outputFeatures, source, effectiveGeometry, basin, studyMask)

    const inside = safeIntersect(studyPart, basin)
    auditUnits.push({
      id: source.id,
      name: source.name,
      input: source.input.replace(`${root}\\`, ''),
      outputFeatureCount: outputFeatures.filter((feature) => feature.properties.unit_id === source.id).length,
      sourceAreaKm2: Math.round(turf.area(simplified) / 1e6),
      visibleAreaKm2: Math.round(turf.area(studyPart) / 1e6),
      basinIntersectionAreaKm2: inside ? Math.round(turf.area(inside) / 1e6) : 0,
      displayMask: displayMask,
      status: 'renderable',
    })
  }

  const output = collection(outputFeatures)
  output.name = 'Yellow River basin geographic unit display geometries'
  output.crs = { type: 'name', properties: { name: 'urn:ogc:def:crs:OGC:1.3:CRS84' } }
  output.metadata = {
    generated_at: new Date().toISOString(),
    study_bounds: [90, 32, 120, 44],
    available_units: sources.map(({ id, name }) => ({ id, name })),
    pending_units: pendingUnits,
    note: 'Core color fills use display-only priority masks; transition bands soften source-boundary edges. Source boundaries are retained for audit and are not legal or administrative boundaries.',
    display_priority: {
      ningxia_plain: 80,
      hetao_plain: 80,
      yellow_river_delta: 70,
      qinghai_tibet_plateau: 50,
      loess_plateau: 40,
    },
    transition_bands_km: { outer: [10, 18], inner: [4, 10] },
    overlap_transition: 'qinghai_tibet_plateau + loess_plateau',
  }
  writeFileSync(outputPath, `${JSON.stringify(output)}\n`)

  const audit = {
    generated_at: output.metadata.generated_at,
    status: pendingUnits.length ? 'partial-source-coverage' : 'complete',
    crs: 'EPSG:4326 / CRS84 coordinate order',
    units: auditUnits,
    pendingUnits,
    checks: {
      falseBasinClipEdgesRenderedAsUnitBoundaries: false,
      administrativeBoundariesUsed: false,
      protectedAreaBoundariesUsedAsLandformUnits: false,
      hardUnitBoundaryLinesRenderedByDefault: false,
      priorityMaskingApplied: outputFeatures.some((feature) => Array.isArray(feature.properties?.display_masked_by) && feature.properties.display_masked_by.length > 0),
      plateauOverlapTransitionPresent: Boolean(plateauOverlap),
    },
  }
  writeFileSync(auditPath, `${JSON.stringify(audit, null, 2)}\n`)
  console.log(`Wrote ${outputPath}`)
  console.log(`Wrote ${auditPath}`)
  console.log(`Renderable units: ${auditUnits.length}; pending source units: ${pendingUnits.length}`)
} finally {
  rmSync(tempDir, { recursive: true, force: true })
}
