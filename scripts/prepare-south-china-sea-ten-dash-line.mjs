import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import shapefile from 'shapefile'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sourceRepository = 'Supeset/China-GeoData'
const sourceCommit = '5822c4c0a0bdfd73327f9454976c8661bfd6ad9f'
const sourceStem = 'china_nine_dotted_line'
const sourceFiles = ['shp', 'shx', 'dbf', 'prj'].map((extension) => `${sourceStem}.${extension}`)
const backupDir = path.join(root, '地图基本底图数据', '东亚概览', '备份', '原始输入', '南海十段线')
const outputPath = path.join(root, 'src', 'data', 'south-china-sea-dash-line.json')
const officialReference = {
  organization: '中华人民共和国自然资源部标准地图服务系统',
  serviceHome: 'http://bzdt.ch.mnr.gov.cn/',
  standardMapService: 'http://bzdt.ch.mnr.gov.cn/iserver/services/map-1E_WorldMap_0825/rest/maps/1E_WorldMap_0825',
  officialLayer: '南海诸岛归属范围线',
  standardMapCatalog: '2023年版标准地图（可检索 GS(2023)2767号等标准地图）',
  checkedAt: '2026-10-13',
}

const githubHeaders = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'yellow-river-bird-atlas-data-preparer',
}

const fetchGithubContent = async (repositoryPath) => {
  const url = `https://api.github.com/repos/${sourceRepository}/contents/${repositoryPath}?ref=${sourceCommit}`
  const response = await fetch(url, { headers: githubHeaders })
  if (!response.ok) throw new Error(`Failed to fetch ${repositoryPath}: ${response.status} ${response.statusText}`)
  const payload = await response.json()
  if (payload.encoding !== 'base64' || !payload.content) throw new Error(`Unsupported GitHub response for ${repositoryPath}`)
  return {
    bytes: Buffer.from(payload.content.replace(/\s/g, ''), 'base64'),
    sha: payload.sha,
    url: payload.html_url,
  }
}

const roundCoordinates = (value) => Array.isArray(value)
  ? value.map((item) => typeof item === 'number' ? Number(item.toFixed(6)) : roundCoordinates(item))
  : value

await fs.mkdir(backupDir, { recursive: true })
const sourceManifest = []
for (const fileName of sourceFiles) {
  const source = await fetchGithubContent(`shp/${fileName}`)
  await fs.writeFile(path.join(backupDir, fileName), source.bytes)
  sourceManifest.push({ file: fileName, sha: source.sha, url: source.url, bytes: source.bytes.length })
}

const sourceCollection = await shapefile.read(
  path.join(backupDir, `${sourceStem}.shp`),
  path.join(backupDir, `${sourceStem}.dbf`),
)

// The fixed source contains ten independent LineString segments. Keep all of
// them, including the short segment east/northeast of Taiwan, which was
// incorrectly removed by the former nine-segment preparation script.
const tenFeatures = sourceCollection.features.map((feature, index) => ({
  feature,
  sourceFeatureIndex: index + 1,
}))

if (sourceCollection.features.length !== 10) {
  throw new Error(`Unexpected source geometry: expected 10 source features, received ${sourceCollection.features.length}`)
}

const output = {
  type: 'FeatureCollection',
  name: 'south-china-sea-ten-dash-line',
  metadata: {
    coordinateOrder: 'longitude, latitude',
    crs: 'EPSG:4326',
    sourceRepository: `https://github.com/${sourceRepository}`,
    sourceCommit,
    sourceFile: `shp/${sourceStem}.shp`,
    sourceLicense: 'MIT',
    sourceFeatureCount: sourceCollection.features.length,
    outputFeatureCount: tenFeatures.length,
    geometryNote: '离线网页资产使用该固定版本中完整的 10 条独立 LineString；第 4 条为台湾以东/东北方向的第十段。未对原始折线进行几何简化。',
    officialReference,
    provenanceNote: '自然资源部标准地图服务用于核验官方制图语义与图层名称；本地几何由上述可追溯第三方开放数据生成，不将第三方矢量冒称为自然资源部原始数据。',
  },
  features: tenFeatures.map(({ feature, sourceFeatureIndex }, index) => ({
    type: 'Feature',
    properties: {
      id: `dash-${String(index + 1).padStart(2, '0')}`,
      name_zh: '南海十段线',
      source_feature_index: sourceFeatureIndex,
      segment_role: index === 3 ? '第十段（台湾以东/东北）' : `第${index + 1}段`,
    },
    geometry: {
      type: feature.geometry.type,
      coordinates: roundCoordinates(feature.geometry.coordinates),
    },
  })),
}

await fs.writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8')

const sourceNote = `# 南海十段线数据来源与处理说明

- 几何来源仓库：<https://github.com/${sourceRepository}>
- 固定版本：\`${sourceCommit}\`
- 原始文件：\`shp/${sourceStem}.*\`
- 许可：MIT License，Copyright (c) 2025 圈集
- 输出文件：\`src/data/south-china-sea-dash-line.json\`
- 坐标系：WGS84 / EPSG:4326
- 输出要素：完整保留 10 条独立 LineString，第 4 条为台湾以东/东北方向的第十段

## 官方制图核验依据

- 机构：${officialReference.organization}
- 服务首页：<${officialReference.serviceHome}>
- 世界标准地图服务：<${officialReference.standardMapService}>
- 官方图层名称：\`${officialReference.officialLayer}\`
- 标准图索引：${officialReference.standardMapCatalog}
- 核验日期：${officialReference.checkedAt}

自然资源部服务公开提供标准地图和“南海诸岛归属范围线”图层语义，但未提供可直接下载的独立十段线矢量。因此网页使用上方固定版本的完整十段几何，并将自然资源部服务作为官方制图参考；两者 provenance 分开记录。

## 原始文件清单

${sourceManifest.map((item) => `- \`${item.file}\`：${item.bytes} bytes，Git blob \`${item.sha}\`，<${item.url}>`).join('\n')}
`
await fs.writeFile(path.join(backupDir, '数据来源说明.md'), sourceNote, 'utf8')

console.log(`Prepared ${tenFeatures.length} ten-segment features at ${path.relative(root, outputPath)}`)
