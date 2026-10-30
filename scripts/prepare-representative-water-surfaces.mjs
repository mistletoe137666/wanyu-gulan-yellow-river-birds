import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import { area } from '@turf/turf'

const majorLakePath = 'public/data/lakes-major.geojson'
const namedLakePath = 'public/data/lakes-named.geojson'
const classifiedLakePath = 'public/data/lakes-classified-2015.geojson'
const classificationPath = 'src/data/major-water-classifications.json'
const outputPath = 'public/data/representative-water-surfaces.geojson'

const waterClasses = {
  lake: { value: 3, name: '湖泊' },
  river: { value: 2, name: '河流' },
  reservoir: { value: 5, name: '水库/坑塘' },
}
const expectedClassCounts = { lake: 81, river: 13, reservoir: 46 }
const readJson = async (path) => JSON.parse(await fs.readFile(path, 'utf8'))
const geometryHash = (geometry) => crypto.createHash('sha1').update(JSON.stringify(geometry)).digest('hex')
const assertUnique = (values, label) => {
  const duplicates = values.filter((value, index) => values.indexOf(value) !== index)
  if (duplicates.length) throw new Error(`Duplicate ${label}: ${[...new Set(duplicates)].join(', ')}`)
}

const [majorLakes, namedLakes, classifiedLakes, classification] = await Promise.all([
  readJson(majorLakePath),
  readJson(namedLakePath),
  readJson(classifiedLakePath),
  readJson(classificationPath),
])

if (majorLakes.features?.length !== 140) throw new Error(`Expected 140 major water surfaces, found ${majorLakes.features?.length ?? 0}`)
if (classification.version !== 'manual-major-v1') throw new Error(`Unsupported classification version: ${classification.version}`)
if (classification.entries?.length !== 140) throw new Error(`Expected 140 manual classifications, found ${classification.entries?.length ?? 0}`)

assertUnique(classification.entries.map((entry) => entry.source_index), 'classification source_index')
assertUnique(classification.entries.map((entry) => entry.lake_id), 'classification lake_id')
const classificationBySource = new Map(classification.entries.map((entry) => [Number(entry.source_index), entry]))
const namedIndexesByGeometry = new Map()
namedLakes.features.forEach((feature, sourceIndex) => {
  const hash = geometryHash(feature.geometry)
  const indexes = namedIndexesByGeometry.get(hash) ?? []
  indexes.push(sourceIndex)
  namedIndexesByGeometry.set(hash, indexes)
})
const classifiedBySource = new Map()
classifiedLakes.features.forEach((feature) => {
  const sourceIndex = Number(feature.properties?.source_index)
  if (classifiedBySource.has(sourceIndex)) throw new Error(`Duplicate classified source_index: ${sourceIndex}`)
  classifiedBySource.set(sourceIndex, feature)
})

const classCounts = { lake: 0, river: 0, reservoir: 0 }
const outputFeatures = majorLakes.features.map((feature, majorIndex) => {
  if (!['Polygon', 'MultiPolygon'].includes(feature.geometry?.type)) throw new Error(`Major feature ${majorIndex} has invalid geometry`)
  const sourceIndexes = namedIndexesByGeometry.get(geometryHash(feature.geometry)) ?? []
  if (sourceIndexes.length !== 1) throw new Error(`Major feature ${majorIndex} maps to ${sourceIndexes.length} named lake features`)
  const sourceIndex = sourceIndexes[0]
  const classified = classifiedBySource.get(sourceIndex)
  if (!classified) throw new Error(`Major feature ${majorIndex} has no classified lake for source_index ${sourceIndex}`)
  const manual = classificationBySource.get(sourceIndex)
  if (!manual) throw new Error(`Missing manual classification for source_index ${sourceIndex}`)
  if (manual.lake_id !== classified.properties?.lake_id) throw new Error(`lake_id mismatch for source_index ${sourceIndex}`)
  if (manual.name !== feature.properties?.name) throw new Error(`Name mismatch for source_index ${sourceIndex}: ${manual.name} != ${feature.properties?.name}`)
  if (!waterClasses[manual.waterClass]) throw new Error(`Invalid waterClass for source_index ${sourceIndex}: ${manual.waterClass}`)
  if (!manual.waterClassBasis || manual.reviewStatus !== 'approved') throw new Error(`Unapproved classification for source_index ${sourceIndex}`)
  classCounts[manual.waterClass] += 1
  const definition = waterClasses[manual.waterClass]
  return {
    type: 'Feature',
    id: `representative-water-${manual.lake_id}`,
    properties: {
      lake_id: manual.lake_id,
      source_index: sourceIndex,
      name: manual.name,
      waterClass: manual.waterClass,
      waterClassValue: definition.value,
      waterClassName: definition.name,
      waterClassBasis: manual.waterClassBasis,
      areaKm2: Number((area(feature) / 1_000_000).toFixed(3)),
      boundarySource: majorLakePath,
      boundaryStatus: 'matched',
      classificationSource: classification.version,
    },
    geometry: feature.geometry,
  }
})

Object.entries(expectedClassCounts).forEach(([waterClass, expected]) => {
  if (classCounts[waterClass] !== expected) throw new Error(`Expected ${expected} ${waterClass} surfaces, found ${classCounts[waterClass]}`)
})

const usedSourceIndexes = new Set(outputFeatures.map((feature) => feature.properties.source_index))
const unusedClassifications = classification.entries.filter((entry) => !usedSourceIndexes.has(Number(entry.source_index)))
if (unusedClassifications.length) throw new Error(`Unused manual classifications: ${unusedClassifications.map((entry) => entry.source_index).join(', ')}`)

const output = {
  type: 'FeatureCollection',
  metadata: {
    title: '黄河流域代表性水体人工分类面',
    boundarySource: majorLakePath,
    identitySource: namedLakePath,
    classificationSource: classificationPath,
    classificationVersion: classification.version,
    crs: 'EPSG:4326',
    featureCount: outputFeatures.length,
    classCounts,
    note: '保留主要水体原始边界；分类由逐面人工清单提供，不在前端运行时推断。',
  },
  features: outputFeatures,
}

await fs.writeFile(outputPath, `${JSON.stringify(output)}\n`, 'utf8')
console.log(`Wrote ${outputFeatures.length} representative water surfaces to ${outputPath}`)
console.log(JSON.stringify(classCounts))
