import fs from 'node:fs/promises'
import { pointOnFeature, booleanIntersects, intersect, featureCollection } from '@turf/turf'

const root = new URL('..', import.meta.url)
const basinPath = new URL('./public/data/basin.geojson', root)
const outputPath = new URL('./public/data/yellow-river-cities.geojson', root)
const tablePath = new URL('./地图基本底图数据/地理位置数据（仅表格）/城市.csv', root)
const gadmUrl = 'https://geodata.ucdavis.edu/gadm/gadm4.1/json/gadm41_CHN_2.json'

const nameAliases = new Map([
  ['海东地区', '海东'],
  ['运城县', '运城'],
])
const excludedNames = new Set(['莱芜'])
const seedNames = new Set(['西宁', '兰州', '银川', '包头', '呼和浩特', '太原', '西安', '洛阳', '济南'])
const provinceNames = {
  甘肅: '甘肃省', 甘肃: '甘肃省', 河南: '河南省', 内蒙古: '内蒙古自治区', 內蒙古自治區: '内蒙古自治区',
  宁夏: '宁夏回族自治区', 青海: '青海省', 陕西: '陕西省', 山西: '山西省', 山东: '山东省', 四川: '四川省',
}

const normalizeName = (value) => {
  const raw = String(value ?? '').split('|')[0].replace(/市$/, '')
  return nameAliases.get(raw) ?? raw
}
const normalizeProvince = (value) => {
  const raw = String(value ?? '').split('|').find((item) => provinceNames[item]) ?? String(value ?? '').split('|')[0]
  return provinceNames[raw] ?? raw
}

const basinData = JSON.parse(await fs.readFile(basinPath, 'utf8'))
const basin = basinData.features[0]
const gadmResponse = await fetch(gadmUrl)
if (!gadmResponse.ok) throw new Error(`GADM download failed: HTTP ${gadmResponse.status}`)
const gadm = await gadmResponse.json()
const current = JSON.parse(await fs.readFile(outputPath, 'utf8'))
const existingCoordinates = new Map((current.features ?? []).map((feature) => [feature.properties?.name, feature.geometry?.coordinates]))

const featuresByName = new Map()
for (const feature of gadm.features ?? []) {
  if (!booleanIntersects(feature, basin)) continue
  const name = normalizeName(feature.properties?.NL_NAME_2 ?? feature.properties?.NAME_2)
  if (!name || excludedNames.has(name) || featuresByName.has(name)) continue
  const province = normalizeProvince(feature.properties?.NL_NAME_1 ?? feature.properties?.NAME_1)
  const overlap = intersect(featureCollection([feature, basin]))
  const useSeedCoordinates = seedNames.has(name) && existingCoordinates.has(name)
  const coordinates = useSeedCoordinates
    ? existingCoordinates.get(name)
    : pointOnFeature(overlap ?? feature).geometry.coordinates
  featuresByName.set(name, {
    type: 'Feature',
    properties: {
      id: `yr-${feature.properties?.GID_2 ?? name}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
      name,
      province,
      priority: name === '银川' ? 95 : name === '西宁' || name === '兰州' || name === '太原' || name === '西安' || name === '郑州' || name === '济南' ? 90 : 70,
      coordinate_basis: useSeedCoordinates ? '项目城市表行政中心坐标' : 'GADM 4.1 市级行政区与流域交集代表点',
      source: 'GADM 4.1 China ADM2 + 项目 basin.geojson 相交筛选',
    },
    geometry: { type: 'Point', coordinates: coordinates.map((value) => Number(Number(value).toFixed(6))) },
  })
}

const features = [...featuresByName.values()].sort((a, b) => `${a.properties.province}${a.properties.name}`.localeCompare(`${b.properties.province}${b.properties.name}`, 'zh-CN'))
const output = {
  type: 'FeatureCollection',
  name: 'yellow-river-cities',
  metadata: {
    title: '黄河流域市级城市注记',
    selection: '与项目黄河流域边界相交的市级行政区（GADM ADM2）',
    source: 'GADM 4.1 China ADM2（在线下载）与项目城市.csv',
    source_url: gadmUrl,
    coordinate_reference_system: 'WGS84',
    excluded_obsolete_units: ['莱芜（已并入济南市）'],
    feature_count: features.length,
  },
  features,
}
await fs.writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8')

const lines = (await fs.readFile(tablePath, 'utf8')).split(/\r?\n/).filter(Boolean)
const header = lines.shift() ?? '所属流域,城市名称,经纬度,'
const nonYellowRows = lines.filter((line) => !line.startsWith('黄河流域,'))
const cityRows = features.map((feature) => {
  const [lon, lat] = feature.geometry.coordinates
  return `黄河流域,${feature.properties.name},${lat.toFixed(5)}°N，${lon.toFixed(5)}°E,`
})
await fs.writeFile(tablePath, `${[header, ...cityRows, ...nonYellowRows].join('\n')}\n`, 'utf8')
console.log(`Prepared ${features.length} Yellow River basin city annotations.`)
