import fs from 'node:fs/promises'
import { distance, point, pointOnFeature, simplify } from '@turf/turf'

const wetlandPath = 'src/data/wetlands.json'
const lakePath = 'public/data/lakes-named.geojson'
const poiPath = 'public/data/amap-hydro-pois-wgs84.geojson'
const outputPath = 'public/data/wetland-anchor-overrides.json'
const surfaceOutputPath = 'public/data/habitat-water-surfaces.geojson'

const lakeAliases = {
  w01: ['扎陵湖', '鄂陵湖'],
  w05: ['乌梁素海'],
  w12: ['东平湖'],
  w14: ['白云湖'],
  w16: ['青海湖'],
  w17: ['尕海'],
  w19: ['红碱淖'],
  w20: ['岱海'],
  w21: ['黄旗海'],
  w22: ['西居延海', '东居延海'],
  w23: ['达里诺尔'],
  w24: ['官厅水库'],
  w25: ['白洋淀'],
  w26: ['衡水湖'],
  w29: ['圣天湖'],
  w30: ['微山湖'],
  w32: ['丹江口水库'],
  w33: ['洪泽湖'],
  w34: ['高邮湖'],
}

const poiAliases = {
  w02: ['银滩湿地公园', '鱼跃湖'],
  w03: ['青铜峡库区湿地自然保护区'],
  w04: ['鸣翠湖国家湿地公园'],
  w06: ['小白河湿地公园'],
  w08: ['金水河湿地公园', '处女泉'],
  w09: ['河南黄河湿地国家级自然保护区'],
  w10: ['黄河湿地鸟类国家级自然保护区'],
  w11: ['黄河故道桥', '民权县黄河故道生态旅游度假区'],
  w13: ['山东黄河三角洲国家级自然保护区'],
  w27: ['东榆林水库'],
  w28: ['壶流河湿地'],
  w31: ['开封柳园口黄河湿地'],
}
const readJson = async (path) => JSON.parse(await fs.readFile(path, 'utf8'))
const flattenCoordinates = (coordinates, output = []) => {
  if (!Array.isArray(coordinates)) return output
  if (typeof coordinates[0] === 'number') output.push(coordinates)
  else coordinates.forEach((child) => flattenCoordinates(child, output))
  return output
}
const geometryBounds = (features) => {
  const points = features.flatMap((feature) => flattenCoordinates(feature.geometry?.coordinates))
  if (!points.length) return null
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
}
const normalizedSurfacePaths = (features) => {
  const simplified = features.map((feature) => simplify(feature, { tolerance: 0.003, highQuality: true }))
  const bounds = geometryBounds(simplified)
  if (!bounds) return []
  const width = Math.max(0.0001, bounds.maxX - bounds.minX)
  const height = Math.max(0.0001, bounds.maxY - bounds.minY)
  const project = ([x, y]) => [
    4 + ((x - bounds.minX) / width) * 72,
    4 + ((bounds.maxY - y) / height) * 44,
  ]
  const ringsFor = (feature) => {
    if (feature.geometry?.type === 'Polygon') return feature.geometry.coordinates
    if (feature.geometry?.type === 'MultiPolygon') return feature.geometry.coordinates.flat()
    return []
  }
  return simplified.flatMap((feature) => ringsFor(feature).map((ring) => {
    if (ring.length < 3) return ''
    const points = ring.map(project)
    return `${points.map(([x, y], index) => `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')} Z`
  })).filter(Boolean)
}

const wetlands = (await readJson(wetlandPath)).wetlands
const lakes = (await readJson(lakePath)).features
  .map((feature, sourceIndex) => ({
    ...feature,
    properties: { ...feature.properties, source_index: sourceIndex },
  }))
  .filter((feature) => ['Polygon', 'MultiPolygon'].includes(feature.geometry?.type))
const pois = (await readJson(poiPath)).features.filter((feature) => feature.geometry?.type === 'Point')
const wetlandById = new Map(wetlands.map((wetland) => [wetland.id, wetland]))
const matchedSurfaceFeatures = new Map()

const compositeLakeIds = new Set(['w01', 'w22'])
const matchLakes = (wetland, names) => {
  const matches = []
  names.forEach((name) => {
    const candidates = lakes
      .filter((feature) => String(feature.properties?.name ?? '').includes(name))
      .map((feature) => ({ feature, distance: distance(point([wetland.longitude, wetland.latitude]), pointOnFeature(feature)) }))
      .sort((a, b) => a.distance - b.distance)
    const selected = candidates[0]?.feature
    if (selected && !matches.includes(selected)) matches.push(selected)
  })
  if (!compositeLakeIds.has(wetland.id) && matches.length > 1) return [matches[0]]
  return matches
}
const matchPoi = (wetland) => {
  const aliases = poiAliases[wetland.id] ?? []
  const candidates = pois.map((feature) => {
    const name = String(feature.properties?.name ?? '')
    const aliasScore = aliases.reduce((score, alias) => name.includes(alias) ? Math.max(score, alias.length) : score, 0)
    const [lon, lat] = feature.geometry.coordinates
    const d = distance(point([wetland.longitude, wetland.latitude]), point([lon, lat]))
    return { feature, aliasScore, distance: d }
  }).filter((item) => item.aliasScore >= 2 && item.distance <= 70)
    .sort((a, b) => b.aliasScore - a.aliasScore || a.distance - b.distance)
  return candidates[0]?.feature ?? null
}

const records = wetlands.map((wetland) => {
  const originalCoordinates = [wetland.longitude, wetland.latitude]
  const surfaceNames = lakeAliases[wetland.id] ?? []
  const surfaceFeatures = matchLakes(wetland, surfaceNames)
  if (surfaceFeatures.length) {
    matchedSurfaceFeatures.set(wetland.id, surfaceFeatures)
    const anchorPoints = surfaceFeatures.map((feature) => pointOnFeature(feature).geometry.coordinates)
    const coordinates = [
      anchorPoints.reduce((sum, [lon]) => sum + lon, 0) / anchorPoints.length,
      anchorPoints.reduce((sum, [, lat]) => sum + lat, 0) / anchorPoints.length,
    ]
    return {
      wetlandId: wetland.id,
      anchorType: surfaceFeatures.length > 1 ? 'multipolygon' : 'polygon',
      anchorSource: 'lakes-named.geojson',
      anchorName: surfaceFeatures.map((feature) => feature.properties?.name).join('、'),
      coordinates,
      originalCoordinates,
      confidence: 'high',
      offsetMeters: Math.round(distance(point(originalCoordinates), point(coordinates), { units: 'meters' })),
      surfacePaths: normalizedSurfacePaths(surfaceFeatures),
      note: '点位吸附到本地水体几何内部；形态仅作制图表达，不代表法定边界。',
    }
  }

  const poi = matchPoi(wetland)
  if (poi) {
    const coordinates = poi.geometry.coordinates
    return {
      wetlandId: wetland.id,
      anchorType: 'river-or-wetland-poi',
      anchorSource: 'amap-hydro-pois-wgs84.geojson',
      anchorName: poi.properties?.name ?? '',
      coordinates,
      originalCoordinates,
      confidence: 'medium',
       offsetMeters: Math.round(distance(point(originalCoordinates), point(coordinates), { units: 'meters' })),
      surfacePaths: [],
      note: '使用名称匹配的水文辅助点校正位置；不代表法定边界。',
    }
  }

  return {
    wetlandId: wetland.id,
    anchorType: 'representative',
    anchorSource: 'wetlands.json',
    anchorName: wetland.name,
    coordinates: originalCoordinates,
    originalCoordinates,
    confidence: 'low',
    offsetMeters: 0,
    surfacePaths: [],
    note: '暂无可靠本地几何匹配，仅保留代表性栖息地节点，不生成水体示意面。',
  }
})

const output = {
  metadata: {
    title: '黄河流域湿地地图锚点校正',
    method: '湖泊水体内部点 + 名称匹配水文辅助点 + 代表性点回退',
    source: [lakePath, poiPath, wetlandPath],
    note: '本文件只用于制图定位和交互，不表达法定湿地边界。',
  },
  anchors: records,
}
const allowedWaterClasses = new Set(['lake', 'river', 'reservoir', 'herbaceous-marsh', 'coastal-herbaceous-marsh'])
const missingClassification = wetlands.filter((wetland) => !allowedWaterClasses.has(wetland.waterClass) || !wetland.waterClassBasis)
if (missingClassification.length) throw new Error(`Missing water classification: ${missingClassification.map((wetland) => wetland.id).join(', ')}`)

const combinedGeometry = (features) => {
  const polygons = features.flatMap((feature) => feature.geometry.type === 'Polygon'
    ? [feature.geometry.coordinates]
    : feature.geometry.coordinates)
  return polygons.length === 1
    ? { type: 'Polygon', coordinates: polygons[0] }
    : { type: 'MultiPolygon', coordinates: polygons }
}
const habitatSurfaceFeatures = [...matchedSurfaceFeatures.entries()].map(([wetlandId, features]) => {
  const wetland = wetlandById.get(wetlandId)
  const sourceWaterNames = [...new Set(features.map((feature) => feature.properties?.name).filter(Boolean))]
  return {
    type: 'Feature',
    id: `habitat-water-${wetlandId}`,
    properties: {
      wetlandId,
      wetlandName: wetland.name,
      waterClass: wetland.waterClass,
      waterClassBasis: wetland.waterClassBasis,
      sourceWaterNames,
      sourceFeatureIds: features.map((feature) => feature.id ?? feature.properties?.source_index).filter((value) => value != null),
      boundarySource: lakePath,
      boundaryStatus: 'matched',
    },
    geometry: combinedGeometry(features),
  }
})
const missingSurfaceIds = habitatSurfaceFeatures.filter((feature) => feature.properties.sourceFeatureIds.length !== feature.properties.sourceWaterNames.length)
if (missingSurfaceIds.length) throw new Error(`Missing source feature IDs: ${missingSurfaceIds.map((feature) => feature.properties.wetlandId).join(', ')}`)
const surfaceOutput = {
  type: 'FeatureCollection',
  metadata: {
    title: '候鸟栖息地已匹配水体边界',
    source: lakePath,
    classificationSource: wetlandPath,
    crs: 'EPSG:4326',
    matchedWetlandCount: habitatSurfaceFeatures.length,
    note: '仅收录已匹配可靠湖泊或水库几何的栖息地；未匹配节点不生成示意面。',
  },
  features: habitatSurfaceFeatures,
}
await fs.writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8')
await fs.writeFile(surfaceOutputPath, `${JSON.stringify(surfaceOutput)}\n`, 'utf8')
console.log(`Wrote ${records.length} wetland anchors to ${outputPath}`)
console.log(`Wrote ${habitatSurfaceFeatures.length} habitat water surfaces to ${surfaceOutputPath}`)
console.log(JSON.stringify(records.map(({ wetlandId, anchorType, anchorName, confidence, offsetMeters }) => ({ wetlandId, anchorType, anchorName, confidence, offsetMeters })), null, 2))
