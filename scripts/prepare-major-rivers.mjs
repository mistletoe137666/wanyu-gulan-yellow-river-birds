/**
 * Rebuild the web major-river layer from the authoritative level-1 shapefile.
 *
 * The old export filtered on LEVEL_LAKE === 0. FID 148 and 149 are the two
 * intentional exceptions: both are level-1 Yellow River segments with a
 * non-zero lake code, and they are required to keep the centerline continuous.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as shapefile from 'shapefile'

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const sourcePath = path.join(root, '地图基本底图数据', '研究区河流', '黄河一级河流.shp')
const dbfPath = sourcePath.replace(/\.shp$/i, '.dbf')
const outputPath = path.join(root, 'public', 'data', 'rivers-major.geojson')

function readDbfNames(filePath) {
  const raw = fs.readFileSync(filePath)
  const headerLength = raw.readUInt16LE(8)
  const recordLength = raw.readUInt16LE(10)
  let offset = 1
  let nameOffset = -1
  let nameLength = 0
  for (let cursor = 32; cursor < headerLength - 1; cursor += 32) {
    const descriptor = raw.subarray(cursor, cursor + 32)
    const fieldName = descriptor.subarray(0, 11).toString('ascii').replace(/\0.*$/, '')
    const length = descriptor[16]
    if (fieldName === 'NAME') {
      nameOffset = offset
      nameLength = length
      break
    }
    offset += length
  }
  if (nameOffset < 0) throw new Error('NAME field not found in river DBF')

  const names = []
  for (let cursor = headerLength; cursor + recordLength <= raw.length; cursor += recordLength) {
    const record = raw.subarray(cursor, cursor + recordLength)
    if (record[0] === 0x2a) {
      names.push('')
      continue
    }
    names.push(record.subarray(nameOffset, nameOffset + nameLength).toString('utf8').trim())
  }
  return names
}

function geometryHasCoordinates(geometry) {
  if (!geometry?.coordinates) return false
  const walk = (value) => {
    if (typeof value?.[0] === 'number') return Number.isFinite(value[0]) && Number.isFinite(value[1])
    return Array.isArray(value) && value.some(walk)
  }
  return walk(geometry.coordinates)
}

function lineLength(coordinates) {
  return coordinates.slice(1).reduce((total, point, index) => total + Math.hypot(point[0] - coordinates[index][0], point[1] - coordinates[index][1]), 0)
}

function endpointKey(point) {
  return `${Number(point[0]).toFixed(7)},${Number(point[1]).toFixed(7)}`
}

// Identify one cartographic trunk through each long connected component.
// The source contains genuine anabranches around Ningxia and Hetao; keeping
// them is important, but they should not all receive the overview line weight.
function mainStemFeatureIndexes(features) {
  const edges = []
  const adjacency = new Map()
  const addEdge = (node, edgeIndex) => {
    if (!adjacency.has(node)) adjacency.set(node, [])
    adjacency.get(node).push(edgeIndex)
  }

  features.forEach((feature, featureIndex) => {
    if (Number(feature.properties?.LEVEL_RIVE) !== 1 || Number(feature.properties?.GBCODE) !== 21011 || feature.geometry?.type !== 'LineString') return
    const coordinates = feature.geometry.coordinates
    const a = endpointKey(coordinates[0])
    const b = endpointKey(coordinates[coordinates.length - 1])
    const edgeIndex = edges.length
    edges.push({ featureIndex, a, b, weight: lineLength(coordinates) })
    addEdge(a, edgeIndex)
    addEdge(b, edgeIndex)
  })

  const seenNodes = new Set()
  const mainStem = new Set()
  for (const seed of adjacency.keys()) {
    if (seenNodes.has(seed)) continue
    const nodes = []
    const stack = [seed]
    seenNodes.add(seed)
    while (stack.length) {
      const node = stack.pop()
      nodes.push(node)
      for (const edgeIndex of adjacency.get(node) ?? []) {
        const edge = edges[edgeIndex]
        const neighbor = edge.a === node ? edge.b : edge.a
        if (!seenNodes.has(neighbor)) {
          seenNodes.add(neighbor)
          stack.push(neighbor)
        }
      }
    }

    const longitudes = nodes.map((node) => Number(node.split(',')[0]))
    if (Math.max(...longitudes) - Math.min(...longitudes) < 1.5) continue
    const endpoints = nodes.filter((node) => (adjacency.get(node)?.length ?? 0) === 1)
    const candidates = endpoints.length >= 2 ? endpoints : nodes
    const start = candidates.reduce((best, node) => Number(node.split(',')[0]) < Number(best.split(',')[0]) ? node : best)
    const end = candidates.reduce((best, node) => Number(node.split(',')[0]) > Number(best.split(',')[0]) ? node : best)
    const distance = new Map([[start, 0]])
    const previous = new Map()
    const unsettled = new Set(nodes)
    while (unsettled.size) {
      let current = null
      for (const node of unsettled) if (distance.has(node) && (current === null || distance.get(node) < distance.get(current))) current = node
      if (current === null || current === end) break
      unsettled.delete(current)
      for (const edgeIndex of adjacency.get(current) ?? []) {
        const edge = edges[edgeIndex]
        const neighbor = edge.a === current ? edge.b : edge.a
        if (!unsettled.has(neighbor)) continue
        const nextDistance = distance.get(current) + edge.weight
        if (nextDistance < (distance.get(neighbor) ?? Infinity)) {
          distance.set(neighbor, nextDistance)
          previous.set(neighbor, { node: current, edgeIndex })
        }
      }
    }
    let cursor = end
    while (previous.has(cursor)) {
      const step = previous.get(cursor)
      mainStem.add(edges[step.edgeIndex].featureIndex)
      cursor = step.node
    }
  }
  return mainStem
}

const names = readDbfNames(dbfPath)
const source = await shapefile.open(sourcePath)
const features = []
const selectedSourceFids = []
let sourceFid = 0

while (true) {
  const result = await source.read()
  if (result.done) break
  const feature = result.value
  const properties = feature.properties ?? {}
  const riverLevel = Number(properties.LEVEL_RIVE ?? 0)

  // Keep the existing major-water convention. Only FID 148/149 are exempted
  // from the LEVEL_LAKE filter; other lake-coded level-1 records remain out.
  const lakeLevel = Number(properties.LEVEL_LAKE ?? 0)
  const keepYellowRiverException = sourceFid === 148 || sourceFid === 149
  const keepMajorSegment = riverLevel === 1 && (lakeLevel === 0 || keepYellowRiverException)
  if (!keepMajorSegment || !geometryHasCoordinates(feature.geometry)) {
    sourceFid += 1
    continue
  }

  const name = names[sourceFid] || String(properties.NAME ?? '').trim()
  features.push({
    type: 'Feature',
    properties: { ...properties, NAME: name, source_fid: sourceFid },
    geometry: feature.geometry,
  })
  selectedSourceFids.push(sourceFid)
  sourceFid += 1
}

const mainStem = mainStemFeatureIndexes(features)
// FID 148 and 149 share the same endpoints around the lake-coded break west
// of Lanzhou. Promote only the shorter, more direct FID 149 route so the
// overview trunk stays continuous without drawing both parallel banks heavily.
const continuityFeatureIndex = features.findIndex((feature) => feature.properties.source_fid === 149)
if (continuityFeatureIndex >= 0) mainStem.add(continuityFeatureIndex)
features.forEach((feature, featureIndex) => {
  feature.properties.main_stem = mainStem.has(featureIndex)
})

const payload = {
  type: 'FeatureCollection',
  name: '黄河一级河流（主干优先级概化）',
  features,
}
fs.writeFileSync(outputPath, `${JSON.stringify(payload)}\n`, 'utf8')

const restoredLevelOneExceptions = [148, 149].filter((fid) => selectedSourceFids.includes(fid))
const excludedLakeCodedLevelOneSegments = [136, 137, 138, 200, 222, 223]
  .filter((fid) => !selectedSourceFids.includes(fid))
console.log(`saved ${outputPath}`)
console.log(`source records selected: ${features.length}`)
console.log(`overview main-stem records: ${mainStem.size}`)
console.log(`restored level-1 lake-coded exceptions: ${restoredLevelOneExceptions.join(', ')}`)
console.log(`excluded other lake-coded level-1 segments: ${excludedLakeCodedLevelOneSegments.join(', ')}`)
