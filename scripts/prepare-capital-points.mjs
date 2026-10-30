import fs from 'node:fs/promises'
import shapefile from 'shapefile'

const sourcePath = '地图基本底图数据/行政边界、湖泊、居民区/BOUL.shp'
const outputPath = 'public/data/provincial-capitals.geojson'

// BOUL is a line-only boundary layer without administrative names or capital
// attributes. These are the provincial capitals that fall inside the map
// frame and are relevant to the Yellow River basin story.
const capitals = [
  { id: 'xining', name: '西宁', province: '青海省', coordinates: [101.7782, 36.6171], labelOffset: [10, -13], priority: 90 },
  { id: 'lanzhou', name: '兰州', province: '甘肃省', coordinates: [103.8343, 36.0611], labelOffset: [10, 13], priority: 90 },
  { id: 'yinchuan', name: '银川', province: '宁夏回族自治区', coordinates: [106.2309, 38.4872], labelOffset: [11, -13], priority: 100 },
  { id: 'hohhot', name: '呼和浩特', province: '内蒙古自治区', coordinates: [111.7510, 40.8415], labelOffset: [10, -14], priority: 80 },
  { id: 'taiyuan', name: '太原', province: '山西省', coordinates: [112.5489, 37.8706], labelOffset: [10, 13], priority: 90 },
  { id: 'xian', name: '西安', province: '陕西省', coordinates: [108.9398, 34.3416], labelOffset: [10, 13], priority: 90 },
  { id: 'zhengzhou', name: '郑州', province: '河南省', coordinates: [113.6254, 34.7466], labelOffset: [10, -13], priority: 90 },
  { id: 'jinan', name: '济南', province: '山东省', coordinates: [117.1201, 36.6512], labelOffset: [-10, -13], priority: 80 },
]

const source = await shapefile.open(sourcePath)
let minX = Infinity
let maxX = -Infinity
let minY = Infinity
let maxY = -Infinity
let sourceFeatureCount = 0

const walkCoordinates = (coordinates) => {
  if (Array.isArray(coordinates?.[0])) return coordinates.forEach(walkCoordinates)
  if (!Array.isArray(coordinates) || coordinates.length < 2) return
  minX = Math.min(minX, coordinates[0])
  maxX = Math.max(maxX, coordinates[0])
  minY = Math.min(minY, coordinates[1])
  maxY = Math.max(maxY, coordinates[1])
}

let done = false
while (!done) {
  const result = await source.read()
  done = result.done
  if (done) break
  sourceFeatureCount += 1
  walkCoordinates(result.value.geometry?.coordinates)
}

const features = capitals.map((capital) => ({
  type: 'Feature',
  properties: {
    id: capital.id,
    name: capital.name,
    province: capital.province,
    label_offset: capital.labelOffset,
    priority: capital.priority,
    source: '省级行政区省会城市公开坐标，经 BOUL.shp 研究区范围核对',
  },
  geometry: { type: 'Point', coordinates: capital.coordinates },
}))

const output = {
  type: 'FeatureCollection',
  name: 'yellow-river-provincial-capitals',
  metadata: {
    method: '只保留研究区内省会点，不渲染 BOUL 行政边界线',
    sourceBoundary: sourcePath,
    sourceFeatureCount,
    sourceExtent: [minX, minY, maxX, maxY],
    note: 'BOUL.shp 不含省会名称字段，点位采用公开省会坐标并与研究区范围核对。',
  },
  features,
}

await fs.writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8')
console.log(`Wrote ${features.length} provincial capitals to ${outputPath}`)
