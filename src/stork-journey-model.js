const clamp = (value, minimum = 0, maximum = 1) => Math.max(minimum, Math.min(maximum, value))
const smooth = (value) => { const ratio = clamp(value); return ratio * ratio * (3 - 2 * ratio) }
const radians = Math.PI / 180
const distanceKm = (start, end) => {
  const latitude = (end[1] - start[1]) * radians
  const longitude = (end[0] - start[0]) * radians
  const arc = Math.sin(latitude / 2) ** 2 + Math.cos(start[1] * radians) * Math.cos(end[1] * radians) * Math.sin(longitude / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(clamp(arc)))
}
const interpolate = (start, end, ratio) => start.map((value, index) => value + (end[index] - value) * ratio)
const angleBetween = (start, end) => Math.atan2(end[1] - start[1], (end[0] - start[0]) * Math.cos((start[1] + end[1]) / 2 * radians)) / radians
const interpolateAngle = (start, end, ratio) => start + ((end - start + 540) % 360 - 180) * ratio
const deltaNodes = new Set([4, 18])
const residentNode = (index) => index <= 2 || (index >= 5 && index <= 11) || index >= 19
const stationaryNode = (index) => residentNode(index) || deltaNodes.has(index)

export const flightEnvelope = (ratio, accelerate, decelerate) => {
  const progress = clamp(ratio)
  const area = 1 - (accelerate + decelerate) / 2
  let traveled
  let speed
  if (accelerate > 0 && progress < accelerate) {
    const local = progress / accelerate
    traveled = accelerate * (local ** 3 - .5 * local ** 4)
    speed = smooth(local)
  } else if (decelerate > 0 && progress > 1 - decelerate) {
    const local = (progress - 1 + decelerate) / decelerate
    traveled = 1 - decelerate - accelerate / 2 + decelerate * (local - local ** 3 + .5 * local ** 4)
    speed = 1 - smooth(local)
  } else {
    traveled = progress - accelerate / 2
    speed = 1
  }
  return { progress: clamp(traveled / area), speed }
}

export const createStorkJourneyScore = (records, termFrames) => {
  const coordinates = records.map((record, index) => [...records[index <= 2 || index >= 19 ? 0 : index >= 5 && index <= 10 ? 5 : index].coordinates])
  const cumulative = [0]
  const elapsed = [0]
  const intervals = coordinates.slice(0, -1).map((start, index) => {
    const distance = distanceKm(start, coordinates[index + 1])
    cumulative.push(cumulative[index] + distance)
    const stationary = distance < .001
    const startHold = deltaNodes.has(index) ? 2.65 : index === 10 ? .55 : index === 11 ? .8 : 0
    const endHold = deltaNodes.has(index + 1) ? .35 : [5, 11, 19].includes(index + 1) ? .45 : 0
    const flightSeconds = stationary ? 0 : clamp(2.1 + Math.sqrt(distance) / 13.5, 2.4, 6.4)
    const duration = stationary ? (index <= 1 ? 1.7 : index >= 19 ? 1.15 : 1.25) : startHold + flightSeconds + endHold
    elapsed.push(elapsed[index] + duration)
    return { index, stationary, distance, startHold, endHold, flightSeconds, duration }
  })
  const total = cumulative.at(-1)
  const duration = elapsed.at(-1)
  const intervalForFrame = (frame) => Math.min(intervals.length - 1, Math.max(0, termFrames.findIndex((end, index) => index > 0 && frame < end) - 1))
  const secondsForFrame = (frame) => {
    const safeFrame = clamp(Number(frame) || 0, 0, termFrames.at(-1))
    if (safeFrame >= termFrames.at(-1)) return duration
    const index = intervalForFrame(safeFrame)
    return elapsed[index] + (safeFrame - termFrames[index]) / (termFrames[index + 1] - termFrames[index]) * intervals[index].duration
  }
  const frameAtSeconds = (seconds) => {
    const safeSeconds = clamp(Number(seconds) || 0, 0, duration)
    if (safeSeconds >= duration) return termFrames.at(-1)
    const index = Math.max(0, elapsed.findIndex((end, cursor) => cursor > 0 && safeSeconds < end) - 1)
    return termFrames[index] + (safeSeconds - elapsed[index]) / intervals[index].duration * (termFrames[index + 1] - termFrames[index])
  }
  const sampleBase = (frame) => {
    const safeFrame = clamp(Number(frame) || 0, 0, termFrames.at(-1))
    const index = safeFrame >= termFrames.at(-1) ? intervals.length - 1 : intervalForFrame(safeFrame)
    const interval = intervals[index]
    const localSeconds = secondsForFrame(safeFrame) - elapsed[index]
    const ratio = interval.stationary ? 0 : clamp((localSeconds - interval.startHold) / interval.flightSeconds)
    const accelerate = stationaryNode(index) ? Math.min(.24, .85 / interval.flightSeconds) : 0
    const decelerate = stationaryNode(index + 1) ? Math.min(.28, 1.05 / interval.flightSeconds) : 0
    const envelope = interval.stationary ? { progress: 0, speed: 0 } : flightEnvelope(ratio, accelerate, decelerate)
    const coordinate = interpolate(coordinates[index], coordinates[index + 1], envelope.progress)
    const atStart = interval.stationary || localSeconds < interval.startHold || (ratio === 0 && stationaryNode(index))
    const atEnd = !interval.stationary && ratio >= 1 && stationaryNode(index + 1)
    const anchorIndex = atEnd ? index + 1 : index
    const pose = atStart || atEnd ? deltaNodes.has(anchorIndex) ? 'stopover' : residentNode(anchorIndex) ? 'resident' : 'flight' : 'flight'
    const action = pose === 'flight' ? accelerate > 0 && ratio < accelerate ? 'departing' : decelerate > 0 && ratio > 1 - decelerate ? 'arriving' : 'cruising' : pose === 'stopover' ? 'stopover' : records[anchorIndex].phase === 'wintering' ? 'wintering' : 'breeding'
    let bearing = interval.stationary ? 0 : angleBetween(coordinates[index], coordinates[index + 1])
    if (!stationaryNode(index) && index > 0 && ratio < .18) bearing = interpolateAngle(angleBetween(coordinates[index - 1], coordinates[index]), bearing, .5 + .5 * smooth(ratio / .18))
    if (!stationaryNode(index + 1) && index + 2 < coordinates.length && ratio > .82) bearing = interpolateAngle(bearing, angleBetween(coordinates[index + 1], coordinates[index + 2]), .5 * smooth((ratio - .82) / .18))
    const nearestTerm = termFrames.reduce((nearest, termFrame, cursor) => Math.abs(termFrame - safeFrame) < Math.abs(termFrames[nearest] - safeFrame) ? cursor : nearest, 0)
    const phaseIndex = pose === 'flight' ? nearestTerm : anchorIndex
    const record = records[phaseIndex]
    const target = cumulative[index] + interval.distance * envelope.progress
    return { coordinate, coordinates, cumulative, total, target, index: index + 1, bearing, routeProgress: target / total, segmentProgress: envelope.progress, phase: { id: record.phase, label: record.phaseLabel, direction: record.direction, termIndex: phaseIndex }, behavior: { pose, action, speed: envelope.speed, frame: safeFrame, seconds: secondsForFrame(safeFrame), anchorIndex, location: pose === 'resident' && index <= 2 || pose === 'resident' && index >= 19 ? '鄱阳湖 · 越冬驻留' : pose === 'resident' && index >= 5 && index <= 9 ? '洪河—三江平原 · 繁殖驻留' : record.location } }
  }
  const sample = (frame) => {
    const current = sampleBase(frame)
    const future = sampleBase(frameAtSeconds(current.behavior.seconds + .55))
    const aheadDistance = distanceKm(current.coordinate, future.coordinate)
    current.behavior.cameraCoordinate = current.behavior.pose === 'flight' ? interpolate(current.coordinate, future.coordinate, Math.min(.55, 75 / Math.max(1, aheadDistance))) : [...current.coordinate]
    current.behavior.cameraZoom = 5.1 + (1 - current.behavior.speed) * .55
    return current
  }
  const frameAtDistance = (distance) => {
    const target = clamp(Number(distance) || 0, 0, total)
    if (target === 0) return 0
    let lower = 0
    let upper = termFrames.at(-1)
    for (let iteration = 0; iteration < 48; iteration += 1) {
      const middle = (lower + upper) / 2
      if (sampleBase(middle).target < target) lower = middle
      else upper = middle
    }
    return upper
  }
  return { coordinates, cumulative, total, duration, intervals, elapsed, termFrames, sample, secondsForFrame, frameAtSeconds, frameAtDistance, advance: (frame, seconds) => frameAtSeconds(secondsForFrame(frame) + Math.max(0, seconds)) }
}
