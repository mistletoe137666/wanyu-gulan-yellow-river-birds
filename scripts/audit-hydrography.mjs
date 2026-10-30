import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const inputs = [
  ['major', 'public/data/rivers-major.geojson'],
  ['level-2-3', 'public/data/rivers-2-3.geojson'],
  ['level-4', 'public/data/rivers-4.geojson'],
]

const features = inputs.flatMap(([dataset, relativePath]) => {
  const data = JSON.parse(fs.readFileSync(path.join(root, relativePath), 'utf8'))
  return data.features.map((feature, index) => ({ ...feature, dataset, index }))
})

const nameOf = (feature) => String(feature.properties?.name ?? feature.properties?.NAME ?? '').trim()
const levelOf = (feature) => Number(feature.properties?.display_level ?? feature.properties?.level ?? feature.properties?.LEVEL_RIVE ?? 1)
const linesOf = (feature) => {
  const coordinates = feature.geometry?.coordinates ?? []
  if (feature.geometry?.type === 'LineString') return [coordinates]
  if (feature.geometry?.type === 'MultiLineString') return coordinates
  return []
}
const round = (value) => Number(value).toFixed(5)
const lineKey = (line) => {
  const forward = line.map(([x, y]) => `${round(x)},${round(y)}`).join(';')
  const reverse = [...line].reverse().map(([x, y]) => `${round(x)},${round(y)}`).join(';')
  return forward < reverse ? forward : reverse
}
const radians = (degrees) => degrees * Math.PI / 180
const pointSegmentDistanceKm = (point, start, end) => {
  const latitude = radians(point[1])
  const scaleX = 111.32 * Math.cos(latitude)
  const scaleY = 110.57
  const px = point[0] * scaleX
  const py = point[1] * scaleY
  const ax = start[0] * scaleX
  const ay = start[1] * scaleY
  const bx = end[0] * scaleX
  const by = end[1] * scaleY
  const dx = bx - ax
  const dy = by - ay
  const denominator = dx * dx + dy * dy
  const ratio = denominator ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / denominator)) : 0
  return Math.hypot(px - (ax + ratio * dx), py - (ay + ratio * dy))
}
const endpointDistanceKm = (a, b) => pointSegmentDistanceKm(a, b, b)
const endpointsOf = (feature) => linesOf(feature).flatMap((line) => line.length ? [line[0], line[line.length - 1]] : [])
const segmentsOf = (collection) => collection.flatMap((feature) => linesOf(feature).flatMap((line) => line.slice(1).map((point, index) => [line[index], point])))
const inside = (feature) => feature.properties?.inside_basin !== false

const invalid = []
const zeroLength = []
features.forEach((feature) => {
  const lines = linesOf(feature)
  if (!lines.length || lines.some((line) => line.length < 2 || line.some((point) => point.length < 2 || !point.every(Number.isFinite)))) invalid.push(`${feature.dataset}:${feature.index}`)
  if (lines.every((line) => line.length < 2 || line.every((point) => point[0] === line[0][0] && point[1] === line[0][1]))) zeroLength.push(`${feature.dataset}:${feature.index}`)
})

const duplicateIndex = new Map()
features.forEach((feature) => linesOf(feature).forEach((line, partIndex) => {
  if (line.length < 2) return
  const key = lineKey(line)
  const refs = duplicateIndex.get(key) ?? []
  refs.push(`${feature.dataset}:${feature.index}:${partIndex}:${nameOf(feature)}`)
  duplicateIndex.set(key, refs)
}))
const duplicateParts = [...duplicateIndex.values()].filter((refs) => refs.length > 1)

const mainStem = features.filter((feature) => nameOf(feature) === '黄河' && feature.properties?.main_stem === true)
const insideNamed = features.filter((feature) => inside(feature) && nameOf(feature) && nameOf(feature) !== '黄河')
const tributaryGroups = new Map()
insideNamed.filter((feature) => feature.properties?.major_tributary === true).forEach((feature) => {
  const key = nameOf(feature).replace(/[（(].*?[）)]/g, '')
  const group = tributaryGroups.get(key) ?? { level: levelOf(feature), features: [] }
  group.level = Math.min(group.level, levelOf(feature))
  group.features.push(feature)
  tributaryGroups.set(key, group)
})
const attachmentAudit = [...tributaryGroups.entries()].map(([name, group]) => {
  const targets = [
    ...mainStem,
    ...insideNamed.filter((feature) => nameOf(feature).replace(/[（(].*?[）)]/g, '') !== name && levelOf(feature) <= group.level),
  ]
  const targetSegments = segmentsOf(targets)
  const endpoints = group.features.flatMap(endpointsOf)
  let minimumKm = Infinity
  endpoints.forEach((endpoint) => targetSegments.forEach(([start, end]) => {
    minimumKm = Math.min(minimumKm, pointSegmentDistanceKm(endpoint, start, end))
  }))
  return {
    name,
    level: group.level,
    minimumAttachmentKm: Number(minimumKm.toFixed(3)),
    exactOrNearAttachment: minimumKm <= 2,
    visuallyContinuousAtOverview: minimumKm <= 20,
  }
})

const boundaryGroups = new Map()
features.filter((feature) => feature.dataset !== 'major' && feature.properties?.source_fid !== undefined).forEach((feature) => {
  const key = `${feature.dataset}:${feature.properties.source_fid}:${nameOf(feature)}`
  const group = boundaryGroups.get(key) ?? { inside: [], outside: [] }
  group[inside(feature) ? 'inside' : 'outside'].push(feature)
  boundaryGroups.set(key, group)
})
const splitAudit = [...boundaryGroups.entries()].filter(([, group]) => group.inside.length && group.outside.length).map(([key, group]) => {
  const insideEndpoints = group.inside.flatMap(endpointsOf)
  const outsideEndpoints = group.outside.flatMap(endpointsOf)
  let minimumKm = Infinity
  insideEndpoints.forEach((a) => outsideEndpoints.forEach((b) => { minimumKm = Math.min(minimumKm, endpointDistanceKm(a, b)) }))
  return { key, minimumEndpointGapKm: Number(minimumKm.toFixed(3)), continuousWithin250m: minimumKm <= 0.25 }
})

const inComplexPlain = ([longitude, latitude]) => (
  (longitude >= 105.4 && longitude <= 107.5 && latitude >= 37 && latitude <= 39.8)
  || (longitude >= 106.7 && longitude <= 112 && latitude >= 39.1 && latitude <= 41.3)
)
const complexPlainParts = features.flatMap((feature) => linesOf(feature)
  .filter((line) => line.some(inComplexPlain))
  .map((line) => ({ key: lineKey(line), ref: `${feature.dataset}:${feature.index}:${nameOf(feature)}`, primary: feature.properties?.primary_channel !== false })))
const complexDuplicates = [...Map.groupBy(complexPlainParts, (part) => part.key).values()].filter((parts) => parts.length > 1)

const result = {
  featureCount: features.length,
  mainStemFeatureCount: mainStem.length,
  invalidGeometryCount: invalid.length,
  zeroLengthCount: zeroLength.length,
  exactDuplicatePartCount: duplicateParts.length,
  exactDuplicateParts: duplicateParts,
  majorTributaryAttachment: attachmentAudit,
  generalizedEndpointGaps: attachmentAudit.filter((item) => !item.exactOrNearAttachment),
  visuallyDetachedMajorTributaries: attachmentAudit.filter((item) => !item.visuallyContinuousAtOverview),
  basinBoundarySplitGroupCount: splitAudit.length,
  basinBoundaryDiscontinuities: splitAudit.filter((item) => !item.continuousWithin250m),
  complexPlainPartCount: complexPlainParts.length,
  complexPlainExactDuplicateCount: complexDuplicates.length,
  complexPlainExactDuplicates: complexDuplicates,
}

console.log(JSON.stringify(result, null, 2))
