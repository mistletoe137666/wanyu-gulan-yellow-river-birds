import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createStorkJourneyScore, flightEnvelope } from '../src/stork-journey-model.js'

const data = JSON.parse(readFileSync(new URL('../src/data/migration-journeys.json', import.meta.url), 'utf8'))
const records = data.species['YR-C009'].terms
const original = JSON.stringify(records)
const termFrames = records.map((_, index) => Math.round(index * 719 / 23))
const score = createStorkJourneyScore(records, termFrames)

test('stationary regions share display anchors without modifying source records', () => {
  for (const index of [0, 1, 2, 19, 20, 21, 22, 23]) expect(score.sample(termFrames[index]).coordinate).toEqual(records[0].coordinates)
  for (const index of [5, 6, 7, 8, 9, 10]) expect(score.sample(termFrames[index]).coordinate).toEqual(records[5].coordinates)
  expect(score.sample(termFrames[11]).coordinate).toEqual(records[11].coordinates)
  expect(score.sample(score.frameAtSeconds(score.elapsed[10] + 2)).behavior.pose).toBe('flight')
  expect(JSON.stringify(records)).toBe(original)
})

test('weighted time and frame mappings are reversible and retain fractional precision', () => {
  expect(score.duration).toBeGreaterThan(55)
  expect(score.duration).toBeLessThan(70)
  for (let frame = 0; frame <= 719; frame += .73) expect(score.frameAtSeconds(score.secondsForFrame(frame))).toBeCloseTo(frame, 8)
  const next = score.advance(termFrames[3], 1 / 60)
  expect(next).toBeGreaterThan(termFrames[3])
  expect(next % 1).not.toBe(0)
  expect(score.advance(719, 10)).toBe(719)
})

test('both delta arrivals hold for three seconds with no bird, path or camera drift', () => {
  for (const index of [4, 18]) {
    const arrival = score.sample(termFrames[index])
    for (const offset of [-.34, 0, .5, 1.5, 2.6]) {
      const sample = score.sample(score.frameAtSeconds(score.elapsed[index] + offset))
      expect(sample.behavior.pose).toBe('stopover')
      expect(sample.coordinate).toEqual(records[index].coordinates)
      expect(sample.target).toBeCloseTo(arrival.target, 8)
      expect(sample.behavior.cameraCoordinate).toEqual(sample.coordinate)
      expect(sample.behavior.cameraZoom).toBeCloseTo(5.65, 8)
    }
    expect(score.sample(score.frameAtSeconds(score.elapsed[index] + 3.2)).behavior.action).toBe('departing')
  }
})

test('stationary spans freeze the traveled route while ecological time advances', () => {
  for (const [start, end] of [[0, 2], [5, 10], [19, 23]]) {
    const first = score.sample(termFrames[start])
    for (let frame = termFrames[start]; frame < termFrames[end]; frame += .37) {
      const sample = score.sample(frame)
      expect(sample.behavior.pose).toBe('resident')
      expect(sample.target).toBe(first.target)
      expect(sample.coordinate).toEqual(first.coordinate)
      expect(sample.behavior.cameraCoordinate).toEqual(first.coordinate)
    }
  }
})

test('flight envelopes accelerate only at departures and decelerate at arrivals', () => {
  expect(flightEnvelope(0, .2, .2)).toEqual({ progress: 0, speed: 0 })
  expect(flightEnvelope(1, .2, .2)).toEqual({ progress: 1, speed: 0 })
  expect(flightEnvelope(.5, .2, .2).speed).toBe(1)
  const waypoint = score.elapsed[3]
  for (const offset of [-.02, .02]) expect(score.sample(score.frameAtSeconds(waypoint + offset)).behavior.speed).toBe(1)
})

test('full-year samples are monotonic, finite and deterministic under reverse scrubbing', () => {
  let target = 0
  for (let frame = 0; frame <= 719; frame += .47) {
    const sample = score.sample(frame)
    expect(sample.target).toBeGreaterThanOrEqual(target)
    expect([...sample.coordinate, sample.bearing, sample.behavior.cameraZoom].every(Number.isFinite)).toBe(true)
    target = sample.target
  }
  for (const frame of [719, 125, 344, 50.23, 563, 0, 125]) expect(score.sample(frame)).toEqual(score.sample(frame))
})
