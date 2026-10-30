import fs from 'node:fs'
import path from 'node:path'
import shapefile from 'shapefile'
import { simplify } from '@turf/turf'

const root = path.resolve(import.meta.dirname, '..')
const sourceCsv = path.join(root, '地图基本底图数据', '东亚概览', '湿地与城市坐标_WGS84.csv')
const sourceShp = path.join(root, '地图基本底图数据', '东亚概览', '东亚裁切山脉', 'GMBA_Inventory_v2.0_standard_300_eastasia.shp')
const overlayOutput = path.join(root, 'public', 'data', 'east-asia-migration-overlays.geojson')
const annotationOutput = path.join(root, 'src', 'data', 'east-asia-migration-annotations.json')
const backupDir = path.join(root, '地图基本底图数据', '东亚概览', '备份')

const mountainDefinitions = {
  'Greater Khingan': { id: 'greater-khingan', nameZh: '大兴安岭', showOverview: true, showMainLabel: true, labelPoint: [121.3, 47.2] },
  'Lesser Khingan': { id: 'lesser-khingan', nameZh: '小兴安岭', showOverview: false, showMainLabel: false, labelPoint: [128.0, 48.2] },
  'Changbai Mountains': { id: 'changbai', nameZh: '长白山', showOverview: true, showMainLabel: true, labelPoint: [128.1, 42.1] },
  'Yan Mountains': { id: 'yan-mountains', nameZh: '燕山', showOverview: false, showMainLabel: false, labelPoint: [116.7, 40.5] },
  'Yin Mountains': { id: 'yin-mountains', nameZh: '阴山山脉', showOverview: false, showMainLabel: false, labelPoint: [109.4, 40.9] },
  'Qin Ling': { id: 'qinling', nameZh: '秦岭', showOverview: true, showMainLabel: true, labelPoint: [108.4, 33.8] },
  'Sikhote-Alin': { id: 'sikhote-alin', nameZh: '锡霍特山脉', showOverview: true, showMainLabel: true, labelPoint: [136.2, 45.8] },
}

const wetlandDefinitions = {
  '三江平原(洪河)': { id: 'honghe', role: '繁殖地 · 停歇地', showOverview: true, showMainLabel: true },
  '兴凯湖': { id: 'xingkai', role: '停歇地', showOverview: true, showMainLabel: true },
  '黄河三角洲': { id: 'yellow-river-delta', role: '停歇地', showOverview: true, showMainLabel: true },
  '乌梁素海': { id: 'wuliangsuhai', role: '停歇地', showOverview: false, showMainLabel: true },
  '渤海湾': { id: 'bohai-bay', role: '停歇地', showOverview: false, showMainLabel: false },
  '鄱阳湖': { id: 'poyang', role: '越冬地', showOverview: true, showMainLabel: true },
  '洞庭湖': { id: 'dongting', role: '越冬地', showOverview: false, showMainLabel: false },
}

const cityDefinitions = {
  新西伯利亚: { id: 'novosibirsk', className: 'siberia', tier: 'reference', showMainLabel: true, showOverviewLabel: true, offset: [13, -14] },
  克拉斯诺亚尔斯克: { id: 'krasnoyarsk', className: 'siberia', tier: 'reference', showMainLabel: true, showOverviewLabel: true, offset: [13, 14] },
  '海参崴(符拉迪沃斯托克)': { id: 'vladivostok', nameZh: '海参崴', className: 'reference', tier: 'reference', showMainLabel: true, showOverviewLabel: false, offset: [13, -14] },
  沈阳: { id: 'shenyang', className: 'reference', tier: 'reference', showMainLabel: true, showOverviewLabel: false, offset: [-13, -14] },
  天津: { id: 'tianjin', className: 'reference', tier: 'reference', showMainLabel: true, showOverviewLabel: false, offset: [13, 14] },
  大连: { id: 'dalian', className: 'reference', tier: 'reference', showMainLabel: false, showOverviewLabel: false, offset: [13, -14] },
}

const requiredCityAdditions = [
  { id: 'chongqing', nameZh: '重庆', nameEn: 'Chongqing', position: [29.563, 106.551], className: 'major', tier: 'major', showMainLabel: true, showOverviewLabel: false, isMigrationOverlay: true, offset: [13, 14], sourceNote: 'WGS84 city centre, approximate' },
  { id: 'taipei', nameZh: '台北', nameEn: 'Taipei', position: [25.033, 121.565], className: 'major', tier: 'major', showMainLabel: true, showOverviewLabel: false, isMigrationOverlay: true, offset: [13, -14], sourceNote: 'WGS84 city centre, approximate' },
  { id: 'changchun', nameZh: '长春', nameEn: 'Changchun', position: [43.8171, 125.3235], className: 'reference supplemental', tier: 'reference', showMainLabel: true, showOverviewLabel: false, isMigrationOverlay: true, offset: [-13, -14], sourceNote: 'WGS84 city centre, approximate' },
  { id: 'jinan', nameZh: '济南', nameEn: 'Jinan', position: [36.6512, 117.1201], className: 'reference supplemental', tier: 'reference', showMainLabel: false, showOverviewLabel: false, isMigrationOverlay: true, offset: [-13, -14], sourceNote: 'WGS84 city centre, approximate' },
  { id: 'nanjing', nameZh: '南京', nameEn: 'Nanjing', position: [32.0603, 118.7969], className: 'reference supplemental', tier: 'reference', showMainLabel: true, showOverviewLabel: false, isMigrationOverlay: true, offset: [13, 14], sourceNote: 'WGS84 city centre, approximate' },
  { id: 'hangzhou', nameZh: '杭州', nameEn: 'Hangzhou', position: [30.2741, 120.1551], className: 'reference supplemental', tier: 'reference', showMainLabel: false, showOverviewLabel: false, isMigrationOverlay: true, offset: [13, -14], sourceNote: 'WGS84 city centre, approximate' },
  { id: 'sapporo', nameZh: '札幌', nameEn: 'Sapporo', position: [43.0618, 141.3545], className: 'reference supplemental', tier: 'reference', showMainLabel: true, showOverviewLabel: false, isMigrationOverlay: true, offset: [13, -14], sourceNote: 'WGS84 city centre, approximate' },
  { id: 'kyoto', nameZh: '京都', nameEn: 'Kyoto', position: [35.0116, 135.7681], className: 'reference supplemental', tier: 'reference', showMainLabel: false, showOverviewLabel: false, isMigrationOverlay: true, offset: [13, 14], sourceNote: 'WGS84 city centre, approximate' },
]

const parseCsv = (text) => {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    const next = text[index + 1]
    if (char === '"' && quoted && next === '"') { cell += '"'; index += 1; continue }
    if (char === '"') { quoted = !quoted; continue }
    if (char === ',' && !quoted) { row.push(cell.trim()); cell = ''; continue }
    if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && next === '\n') index += 1
      row.push(cell.trim()); cell = ''
      if (row.some(Boolean)) rows.push(row)
      row = []
      continue
    }
    cell += char
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row) }
  return rows
}

const readCoordinateRows = () => {
  const rows = parseCsv(fs.readFileSync(sourceCsv, 'utf8').replace(/^\uFEFF/, ''))
  const wetlands = []
  const cities = []
  rows.slice(1).forEach((columns) => {
    const category = columns[0]
    const name = columns[1]
    if (!category || !name) return
    const malformedWetland = category === '湿地' && columns.length >= 8
    const english = malformedWetland ? columns[3] : columns[2]
    const latitude = Number(malformedWetland ? columns[4] : columns[3])
    const longitude = Number(malformedWetland ? columns[5] : columns[4])
    const reference = malformedWetland ? columns[6] : columns[5]
    const note = malformedWetland ? columns.slice(7).join(',') : columns.slice(6).join(',')
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new Error(`Invalid coordinate for ${name}`)
    if (category === '湿地') {
      const definition = wetlandDefinitions[name]
      if (!definition) return
      wetlands.push({ id: definition.id, nameZh: name, nameEn: english, longitude, latitude, role: definition.role, showMain: true, showMainLabel: definition.showMainLabel, showOverview: definition.showOverview, sourceNote: `${reference}；${note}` })
    } else if (category === '城市') {
      const definition = cityDefinitions[name]
      if (!definition) return
      cities.push({ id: definition.id, nameZh: definition.nameZh || name, nameEn: english, position: [latitude, longitude], className: definition.className, tier: definition.tier, showMainLabel: definition.showMainLabel, showOverviewLabel: definition.showOverviewLabel, offset: definition.offset, isMigrationOverlay: true, sourceNote: `${reference}；${note}` })
    }
  })
  return { wetlands, cities }
}

const seaLabels = [
  { id: 'sea-okhotsk', nameZh: '鄂霍次克海', nameEn: 'Sea of Okhotsk', longitude: 149, latitude: 54.5, rotation: -12, axisLength: 178, showOverview: false },
  { id: 'sea-japan', nameZh: '日本海', nameEn: 'Sea of Japan', longitude: 135.5, latitude: 40.5, rotation: -24, axisLength: 148, showOverview: true },
  { id: 'yellow-sea', nameZh: '黄海', nameEn: 'Yellow Sea', longitude: 123, latitude: 35, rotation: -62, axisLength: 118, showOverview: true },
  { id: 'bohai-sea', nameZh: '渤海', nameEn: 'Bohai Sea', longitude: 119.5, latitude: 39.05, rotation: -16, axisLength: 88, showOverview: true },
  { id: 'east-china-sea', nameZh: '东海', nameEn: 'East China Sea', longitude: 127, latitude: 28, rotation: -26, axisLength: 166, showOverview: true },
  { id: 'south-china-sea', nameZh: '南海', nameEn: 'South China Sea', longitude: 114.3, latitude: 16.3, rotation: -18, axisLength: 184, showOverview: true },
]

const buildMountainFeatures = async () => {
  const source = await shapefile.open(sourceShp)
  const features = []
  while (true) {
    const result = await source.read()
    if (result.done) break
    const sourceProperties = result.value.properties || {}
    const definition = mountainDefinitions[sourceProperties.MapName]
    if (!definition || !result.value.geometry) continue
    const simplified = simplify({ type: 'Feature', properties: {}, geometry: result.value.geometry }, { tolerance: 0.08, highQuality: false, mutate: false })
    features.push({
      type: 'Feature',
      properties: { layer: 'mountain-range', id: definition.id, name_zh: definition.nameZh, name_en: sourceProperties.Name_EN || sourceProperties.MapName, show_overview: definition.showOverview, importance: definition.showOverview ? 1 : 2, source: 'GMBA Inventory v2.0' },
      geometry: simplified.geometry,
    })
  }
  return features
}

const main = async () => {
  const { wetlands, cities } = readCoordinateRows()
  const mountainFeatures = await buildMountainFeatures()
  const annotations = {
    metadata: { title: '东亚迁徙地图轻量注记', updatedAt: new Date().toISOString().slice(0, 10), crs: 'EPSG:4326', coordinateOrder: 'longitude, latitude', source: 'CSV + GMBA Inventory v2.0 + curated sea label anchors' },
    wetlands,
    cities: [...cities, ...requiredCityAdditions],
    mountainLabels: Object.values(mountainDefinitions).map((definition) => ({ id: definition.id, nameZh: definition.nameZh, longitude: definition.labelPoint[0], latitude: definition.labelPoint[1], showOverview: definition.showOverview, showMainLabel: definition.showMainLabel })),
    seaLabels,
  }
  fs.mkdirSync(path.dirname(overlayOutput), { recursive: true })
  fs.mkdirSync(path.dirname(annotationOutput), { recursive: true })
  fs.mkdirSync(backupDir, { recursive: true })
  fs.writeFileSync(overlayOutput, JSON.stringify({ type: 'FeatureCollection', name: 'east-asia-migration-overlays', features: mountainFeatures }))
  fs.writeFileSync(annotationOutput, JSON.stringify(annotations, null, 2))
  const totalCities = cities.length + requiredCityAdditions.length
  const manifest = `# 东亚迁徙底图数据备份与清理说明\n\n- 原始坐标表：${path.relative(root, sourceCsv)}\n- 原始山脉数据：${path.relative(root, sourceShp)} 及同名 .dbf/.shx/.prj/.cpg 文件\n- 原始输入备份：${path.relative(root, backupDir)}\\原始输入\n- 网页山脉筛选输入：${path.relative(root, overlayOutput)}\n- 网页注记输出：${path.relative(root, annotationOutput)}\n- 网页山影纹理：public/data/east-asia-migration-relief.png 与 east-asia-migration-relief-overview.png\n\n网页只加载预渲染山影纹理、7 条山脉的名称注记、7 个湿地节点、${totalCities} 个新增/补充城市和 5 个海域注记。GMBA 中未选取的 71 个要素及其冗余属性保留在原始目录，不参与运行时加载。原始文件不删除。\n\n山影采用山体遮罩、按 Web Mercator 垂直坐标采样、两次低半径盒式模糊、孤立斑块阈值过滤、主西北光源与东北补光的多方向连续坡面明暗生成；主图 2000×1200、概览图 1000×600，最大像素透明度约 0.17，不代表真实 DEM 高程分析。山脉源：GMBA Inventory v2.0，WGS84。坐标表源：湿地与城市坐标_WGS84.csv。海域坐标为制图定位用近似锚点，不代表严格海域质心。\n`
  fs.writeFileSync(path.join(backupDir, '东亚迁徙底图数据清理说明.md'), manifest)
  console.log(`Wrote ${mountainFeatures.length} mountain features, ${wetlands.length} wetlands and ${cities.length + requiredCityAdditions.length} cities.`)
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
