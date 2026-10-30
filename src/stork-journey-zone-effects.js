const clamp = (value) => Math.max(0, Math.min(1, value))
const smooth = (value) => { const ratio = clamp(value); return ratio * ratio * (3 - 2 * ratio) }
export const ZONE_REVEAL_SECONDS = 1.65

export const sampleZoneReveal = (seconds) => {
  const pulse = clamp(seconds / 1.05)
  const core = clamp(seconds / .7)
  return {
    complete: seconds >= ZONE_REVEAL_SECONDS,
    pulseOpacity: .9 * (1 - pulse) ** 2,
    pulseScale: .18 + 1.62 * smooth(pulse),
    coreOpacity: 1 - core,
    coreScale: .18 + 1.07 * smooth(core),
    trace: smooth((seconds - .16) / .74),
    traceOpacity: seconds < .16 ? 0 : 1 - smooth((seconds - 1.15) / .5),
    fill: smooth((seconds - .45) / .65),
  }
}

export const createStorkZoneEffects = ({ getEvents, score, group, getArcs, createPulse, setFill }) => {
  const active = new Map()
  const visited = new Set()
  let lastFrame = -1

  const remove = (id) => {
    const effect = active.get(id)
    if (!effect) return
    group.removeLayer(effect.pulse)
    effect.arcs.forEach((layer) => group.removeLayer(layer))
    active.delete(id)
  }
  const clear = () => {
    for (const id of [...active.keys()]) remove(id)
    visited.clear()
    lastFrame = -1
  }
  const reset = (frame) => {
    clear()
    lastFrame = frame
    for (const event of getEvents()) {
      const visible = frame > 0 && event.triggerFrame <= frame
      if (visible) visited.add(event.id)
      setFill(event.id, visible)
    }
    return [...visited]
  }
  const start = (event) => {
    const pulse = createPulse(event).addTo(group)
    const element = pulse.getElement()
    if (element) {
      element.dataset.storkZoneReveal = event.id
      element.dataset.triggerFrame = String(event.triggerFrame)
      element.dataset.anchor = event.anchor.join(',')
    }
    const arcs = getArcs(event.id)
    for (const layer of arcs) {
      layer.addTo(group)
      const path = layer.getElement()
      if (!path) continue
      path.setAttribute('pathLength', '100')
      path.style.strokeDasharray = '100 100'
      path.style.strokeOpacity = '1'
      path.dataset.storkZoneTrace = event.id
    }
    active.set(event.id, { event, pulse, arcs })
  }
  const sync = (frame, { playback = false, enabled = true, reduced = false } = {}) => {
    if (!playback || !enabled || frame < lastFrame) return reset(frame)
    for (const event of getEvents()) {
      if (event.triggerFrame > frame || visited.has(event.id)) continue
      visited.add(event.id)
      if (reduced) setFill(event.id, true)
      else start(event)
    }
    for (const [id, effect] of active) {
      const seconds = score.secondsForFrame(frame) - score.secondsForFrame(effect.event.triggerFrame)
      const appearance = sampleZoneReveal(seconds)
      setFill(id, true, appearance.fill)
      const element = effect.pulse.getElement()
      if (element) {
        element.dataset.revealProgress = String(clamp(seconds / ZONE_REVEAL_SECONDS))
        for (const [selector, opacity, scale] of [['span', appearance.pulseOpacity, appearance.pulseScale], ['i', appearance.coreOpacity, appearance.coreScale]]) {
          const ring = element.querySelector(selector)
          if (!ring) continue
          ring.style.opacity = String(opacity)
          ring.style.transform = 'scale(' + scale + ')'
        }
      }
      for (const layer of effect.arcs) {
        const path = layer.getElement()
        if (!path) continue
        path.style.opacity = String(appearance.traceOpacity)
        path.style.strokeDashoffset = String(100 * (1 - appearance.trace))
      }
      if (appearance.complete) remove(id)
    }
    lastFrame = frame
    return [...visited]
  }
  return { sync, reset, clear }
}
