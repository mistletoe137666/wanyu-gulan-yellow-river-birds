import fs from 'node:fs'
import path from 'node:path'
import { lineString, simplify } from '@turf/turf'

const root = path.resolve(import.meta.dirname, '..')
const apiUrl = 'https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json'
const outputPath = path.join(root, 'public', 'data', 'east-asia-provinces.geojson')
const annotationPath = path.join(root, 'src', 'data', 'east-asia-province-annotations.json')
const backupDir = path.join(root, '地图基本底图数据', '东亚概览', '备份')
const rawBackupPath = path.join(backupDir, '100000_full.json')

// Render every requested province-level unit with a restrained label. The web
// geometry contains shared internal borders only; collision handling decides
// which low-priority label yields to a route, city or wetland label.
const labelNames = new Set([
  '北京市', '天津市', '河北省', '山西省', '内蒙古自治区', '辽宁省',
  '吉林省', '黑龙江省', '上海市', '江苏省', '浙江省', '安徽省',
  '福建省', '江西省', '山东省', '河南省', '湖北省', '湖南省',
  '广东省', '广西壮族自治区', '海南省', '重庆市', '四川省', '贵州省',
  '云南省', '西藏自治区', '陕西省', '甘肃省', '青海省', '宁夏回族自治区',
  '新疆维吾尔自治区', '台湾省',
])
// Shanghai remains a city reference. Beijing, Tianjin and Chongqing are
// represented by province-style labels in the migration view.
const municipalityNames = new Set(['上海市'])
const majorNames = new Set(['内蒙古自治区', '黑龙江省', '辽宁省', '山东省', '河南省', '陕西省', '四川省'])
const overviewNames = new Set(['内蒙古自治区', '黑龙江省', '吉林省', '辽宁省', '山东省', '河南省', '陕西省', '四川省', '台湾省'])

// Curated interior anchors avoid capital-centric placement and keep labels
// inside the visual mass of each province at the East Asia overview scale.
const labelAnchors = {
  '北京市': [116.45, 40.21],
  '天津市': [117.37, 39.34],
  '河北省': [116.19, 39.58],
  '山西省': [112.36, 37.64],
  '内蒙古自治区': [111.9, 42.8],
  '黑龙江省': [127.6, 48.38],
  '吉林省': [126.24, 43.63],
  '辽宁省': [122.38, 41.17],
  '上海市': [121.1, 31.15],
  '浙江省': [120.38, 29.26],
  '安徽省': [117.25, 31.9],
  '福建省': [118.09, 26.07],
  '江西省': [115.79, 27.5],
  '山东省': [118.48, 36.47],
  '河南省': [113.87, 33.98],
  '陕西省': [108.85, 35.32],
  '甘肃省': [102.5, 37.6],
  '青海省': [96.03, 35.62],
  '宁夏回族自治区': [106.13, 37.31],
  '四川省': [102.68, 30.69],
  '湖北省': [111.98, 30.9],
  '江苏省': [119.27, 33.06],
  '湖南省': [111.69, 27.51],
  '广东省': [113.7, 22.65],
  '广西壮族自治区': [108.64, 23.86],
  '海南省': [109.8, 19.2],
  '重庆市': [107.94, 30.07],
  '贵州省': [106.76, 26.84],
  '云南省': [101.69, 25.35],
  '西藏自治区': [88.84, 31.59],
  '新疆维吾尔自治区': [85.16, 41.13],
  '台湾省': [120.95, 23.75],
}

const displayNames = {
  '北京市': '北京', '天津市': '天津', '河北省': '河北', '山西省': '山西',
  '内蒙古自治区': '内蒙古', '辽宁省': '辽宁', '吉林省': '吉林', '黑龙江省': '黑龙江',
  '上海市': '上海', '江苏省': '江苏', '浙江省': '浙江', '安徽省': '安徽',
  '福建省': '福建', '江西省': '江西', '山东省': '山东', '河南省': '河南',
  '湖北省': '湖北', '湖南省': '湖南', '广东省': '广东', '广西壮族自治区': '广西',
  '海南省': '海南', '重庆市': '重庆', '四川省': '四川', '贵州省': '贵州',
  '云南省': '云南', '西藏自治区': '西藏', '陕西省': '陕西', '甘肃省': '甘肃',
  '青海省': '青海', '宁夏回族自治区': '宁夏', '新疆维吾尔自治区': '新疆',
  '台湾省': '台湾',
}

const geometryRings = (geometry) => {
  if (geometry?.type === 'Polygon') return geometry.coordinates
  if (geometry?.type === 'MultiPolygon') return geometry.coordinates.flat()
  return []
}
const coordinateKey = ([longitude, latitude]) => `${Number(longitude).toFixed(6)},${Number(latitude).toFixed(6)}`
const buildInternalProvinceBoundaries = (provinceFeatures) => {
  const segmentByKey = new Map()
  provinceFeatures.forEach((feature) => {
    const owner = String(feature.properties.adcode)
    geometryRings(feature.geometry).forEach((ring) => {
      for (let index = 1; index < ring.length; index += 1) {
        const a = ring[index - 1]
        const b = ring[index]
        const aKey = coordinateKey(a)
        const bKey = coordinateKey(b)
        if (aKey === bKey) continue
        const key = aKey < bKey ? `${aKey}|${bKey}` : `${bKey}|${aKey}`
        const record = segmentByKey.get(key) || { a, b, aKey, bKey, owners: new Set() }
        record.owners.add(owner)
        segmentByKey.set(key, record)
      }
    })
  })

  const edges = [...segmentByKey.values()].filter((segment) => segment.owners.size > 1)
  const adjacency = new Map()
  const coordinateByKey = new Map()
  edges.forEach((edge, edgeIndex) => {
    coordinateByKey.set(edge.aKey, edge.a)
    coordinateByKey.set(edge.bKey, edge.b)
    ;[edge.aKey, edge.bKey].forEach((key) => {
      const connected = adjacency.get(key) || []
      connected.push(edgeIndex)
      adjacency.set(key, connected)
    })
  })

  const unused = new Set(edges.map((_, index) => index))
  const chains = []
  const trace = (startKey, firstEdgeIndex) => {
    const coordinates = [coordinateByKey.get(startKey)]
    let currentKey = startKey
    let edgeIndex = firstEdgeIndex
    while (unused.has(edgeIndex)) {
      unused.delete(edgeIndex)
      const edge = edges[edgeIndex]
      const nextKey = edge.aKey === currentKey ? edge.bKey : edge.aKey
      coordinates.push(coordinateByKey.get(nextKey))
      const candidates = (adjacency.get(nextKey) || []).filter((candidate) => unused.has(candidate))
      if (candidates.length === 0 || (adjacency.get(nextKey) || []).length !== 2) break
      currentKey = nextKey
      edgeIndex = candidates[0]
    }
    if (coordinates.length >= 2) chains.push(coordinates)
  }

  ;[...adjacency.entries()]
    .filter(([, connected]) => connected.length !== 2)
    .forEach(([key, connected]) => connected.forEach((edgeIndex) => {
      if (unused.has(edgeIndex)) trace(key, edgeIndex)
    }))
  while (unused.size) {
    const edgeIndex = unused.values().next().value
    trace(edges[edgeIndex].aKey, edgeIndex)
  }

  return chains.map((coordinates, index) => {
    const feature = lineString(coordinates, {
      id: `province-internal-${index + 1}`,
      layer: 'province-internal-boundary',
      level: 'province',
      source: apiUrl,
    })
    return simplify(feature, { tolerance: 0.018, highQuality: true, mutate: false })
  })
}

const response = await fetch(apiUrl)
if (!response.ok) throw new Error(`Province boundary API HTTP ${response.status}`)
const source = await response.json()
if (!Array.isArray(source.features)) throw new Error('Province boundary API returned no features')

fs.mkdirSync(path.dirname(outputPath), { recursive: true })
fs.mkdirSync(path.dirname(annotationPath), { recursive: true })
fs.mkdirSync(backupDir, { recursive: true })
fs.writeFileSync(rawBackupPath, `${JSON.stringify(source)}\n`)

const provinceSourceFeatures = source.features.filter((feature) => {
    const adcode = Number(feature?.properties?.adcode)
    const isMainlandProvince = adcode < 700000
    const isTaiwanProvince = adcode === 710000
    return feature?.properties?.level === 'province' && (isMainlandProvince || isTaiwanProvince) && feature.geometry
  })
const features = provinceSourceFeatures
  .map((feature) => {
    const properties = feature.properties
    const nameZh = String(properties.name || '').trim()
    const center = labelAnchors[nameZh] || (Array.isArray(properties.center) ? properties.center : properties.centroid)
    return {
      properties: {
        adcode: Number(properties.adcode),
        name_zh: nameZh,
        level: 'province',
        show_label: labelNames.has(nameZh),
        label_tier: majorNames.has(nameZh) ? 'major' : 'reference',
        label_name: displayNames[nameZh] || nameZh,
        source: apiUrl,
      },
      _center: center,
    }
  })

const boundaryFeatures = buildInternalProvinceBoundaries(provinceSourceFeatures)
fs.writeFileSync(outputPath, `${JSON.stringify({ type: 'FeatureCollection', name: 'east-asia-province-internal-boundaries', features: boundaryFeatures })}\n`)

const labels = features
  .filter((feature) => feature.properties.show_label && Array.isArray(feature._center) && feature._center.length >= 2)
  .map((feature) => ({
    id: `province-${feature.properties.adcode}`,
    nameZh: feature.properties.name_zh,
    labelName: feature.properties.label_name || feature.properties.name_zh,
    longitude: Number(feature._center[0]),
    latitude: Number(feature._center[1]),
    tier: feature.properties.label_tier,
    // Shanghai keeps its existing city marker, while Beijing, Tianjin and
    // Chongqing use this province-style label as requested.
    showMain: !municipalityNames.has(feature.properties.name_zh),
    showOverview: overviewNames.has(feature.properties.name_zh),
    source: apiUrl,
  }))
fs.writeFileSync(annotationPath, `${JSON.stringify({ source: apiUrl, labels }, null, 2)}\n`)

const manifestPath = path.join(backupDir, '东亚省界数据说明.md')
fs.writeFileSync(manifestPath, `# 东亚迁徙视角省级边界数据\n\n- 来源：${apiUrl}\n- 原始响应备份：${path.relative(root, rawBackupPath)}\n- 网页省界：${path.relative(root, outputPath)}\n- 网页注记：${path.relative(root, annotationPath)}\n- 中国陆地国界：public\\data\\china-national-land-boundary.geojson（由后续 prepare-china-national-land-boundary.mjs 生成）。\n- 筛选：保留 API 中 31 个大陆省级行政区与台湾省的名称信息，共 32 个省级注记；主地图为每个单元生成内部省名锚点，侧栏概览显示 9 个核心省名（含台湾）；香港、澳门不绘制省名注记。\n- 省界拓扑：网页只输出由两个省级单元共同拥有的内部省际边界，不输出各省完整外环。大陆与海南、台湾等岛屿的海岸线仅由基础海岸线图层表达，避免沿海出现双重轮廓。\n- 国界处理：合并 31 个大陆省级单元后，仅保留中越和中朝两个沿海端点之间经过中国西部、北部与东北部的开放陆地边界；中国海岸线不使用国界符号，台湾仅保留省界与海岸线。\n- 国界符号：按 ArcGIS Pro 3.5 图层文件“世界国界线(1).lyrx”复刻启用图层：3 pt #D8C8F0 底线、0.7 pt 黑色点划线、0.25 pt 黑色短划线、0.3 pt 黑色圆点（3.8675 pt 间隔，0.818125 pt 偏移）；网页按 96 DPI 换算。\n- 注意：LYRX 仅包含符号及对外部 Shapefile 的连接，不内嵌国界几何；网页几何仍来自上述省级边界的大陆外缘。\n- 简化：内部省界 Turf simplify tolerance=0.018°；陆地国界 tolerance=0.012°。二者均仅用于宽视野制图，不用于行政边界测量。\n- 网页运行时不请求完整 API，仅加载精简 GeoJSON、注记 JSON 与预生成底图。\n`)
console.log(`Wrote ${boundaryFeatures.length} internal province boundary chains and ${labels.length} labels.`)
