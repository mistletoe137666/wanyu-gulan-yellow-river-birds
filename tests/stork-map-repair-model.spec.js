import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createStorkJourneyScore } from '../src/stork-journey-model.js'
import { constrainJourneyCamera } from '../src/journey-camera-extent.js'
import { createStorkZoneEffects, sampleZoneReveal } from '../src/stork-journey-zone-effects.js'
import { buildMigrationZoneEvents, frameForTerm } from '../src/remotion/migration-timeline.js'

const records = JSON.parse(readFileSync(new URL('../src/data/migration-journeys.json', import.meta.url), 'utf8')).species['YR-C009'].terms
const features = JSON.parse(readFileSync(new URL('../public/data/oriental-stork-distribution-zones.geojson', import.meta.url), 'utf8')).features
const score = createStorkJourneyScore(records, records.map((_, index) => frameForTerm(index)))
const events = buildMigrationZoneEvents(features, { coordinates: score.coordinates, cumulativeDistances: score.cumulative, termFrames: score.termFrames }).map((event) => ({ ...event, triggerFrame: score.frameAtDistance(event.routeProgress * score.total) }))

test('camera never exposes pixels beyond the actual basemap bounds at any edge', () => {
  const extent = { left: -400, top: -500, right: 1500, bottom: 1100 }
  for (const width of [926, 1160, 1480]) {
    for (const translateX of [-1800, -500, 0, 1800]) {
      for (const translateY of [-1600, -500, 0, 1200]) {
        for (const scale of [.35, 1.1, 1.625]) {
          const result = constrainJourneyCamera({ width, height: 798, scale, translateX, translateY, extent })
          expect(extent.left * result.scale + result.translateX).toBeLessThanOrEqual(-1.99)
          expect(extent.top * result.scale + result.translateY).toBeLessThanOrEqual(-1.99)
          expect(extent.right * result.scale + result.translateX).toBeGreaterThanOrEqual(width + 1.99)
          expect(extent.bottom * result.scale + result.translateY).toBeGreaterThanOrEqual(799.99)
        }
      }
    }
  }
})

const fixture = () => {
  const fills = new Map()
  const starts = []
  const group = { layers: new Set(), removeLayer(layer) { this.layers.delete(layer) } }
  const layer = () => {
    const rings = { span: { style: {} }, i: { style: {} } }
    const element = { style: {}, dataset: {}, setAttribute() {}, querySelector: (selector) => rings[selector] }
    return { addTo(target) { target.layers.add(this); return this }, getElement: () => element }
  }
  const arcs = new Map(events.map((event) => [event.id, [layer(), layer()]]))
  const controller = createStorkZoneEffects({ getEvents: () => events, score, group, getArcs: (id) => arcs.get(id), createPulse: (event) => { starts.push(event.id); return layer() }, setFill: (id, visible, progress = 1) => fills.set(id, { visible, progress }) })
  return { controller, group, starts, fills }
}

test('four reveal events land on existing polygon first-touch anchors despite nonuniform flight timing', () => {
  expect(events.map((event) => event.id)).toEqual(['wintering', 'stopover', 'passage', 'breeding'])
  for (const event of events) {
    const sample = score.sample(event.triggerFrame)
    expect(sample.coordinate[0]).toBeCloseTo(event.anchor[0], 7)
    expect(sample.coordinate[1]).toBeCloseTo(event.anchor[1], 7)
    if (event.triggerFrame > 0) expect(score.sample(event.triggerFrame - .001).target).toBeLessThan(sample.target)
  }
  expect(events[2].triggerFrame).toBeGreaterThan(140)
})

test('each zone pulses and traces exactly once during a complete annual play, including the starting winter region', () => {
  const { controller, starts, group, fills } = fixture()
  controller.reset(0)
  for (let seconds = 0; seconds < score.duration; seconds += .025) controller.sync(score.frameAtSeconds(seconds), { playback: true })
  expect(starts).toEqual(events.map((event) => event.id))
  expect(group.layers.size).toBe(0)
  for (const event of events) expect(fills.get(event.id)).toEqual({ visible: true, progress: 1 })
})

test('pause is a deterministic held frame; scrubbing, reverse entry and reset never queue missed effects', () => {
  const { controller, starts, group } = fixture()
  const event = events[2]
  controller.reset(event.triggerFrame - 1)
  const frame = score.frameAtSeconds(score.secondsForFrame(event.triggerFrame) + .5)
  controller.sync(frame, { playback: true })
  const before = [...group.layers].map((layer) => JSON.stringify(layer.getElement().style))
  controller.sync(frame, { playback: true })
  expect([...group.layers].map((layer) => JSON.stringify(layer.getElement().style))).toEqual(before)
  controller.sync(719)
  expect(group.layers.size).toBe(0)
  expect(starts).toEqual(['passage'])
  controller.reset(event.triggerFrame - 1)
  controller.sync(frame, { playback: true })
  expect(starts).toEqual(['passage', 'passage'])
  controller.clear()
  expect(group.layers.size).toBe(0)
})

test('hidden zones and reduced motion retain semantic fills without pulse or trace layers', () => {
  for (const options of [{ enabled: false }, { reduced: true }]) {
    const { controller, starts, group } = fixture()
    controller.reset(0)
    controller.sync(200, { playback: true, ...options })
    expect(group.layers.size).toBe(0)
    expect(starts).toEqual([])
  }
  expect(sampleZoneReveal(.6).trace).toBeGreaterThan(0)
  expect(sampleZoneReveal(.6).fill).toBeGreaterThan(0)
  expect(sampleZoneReveal(1.65)).toMatchObject({ complete: true, fill: 1, traceOpacity: 0, pulseOpacity: 0 })
})
