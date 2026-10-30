const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value))

export const constrainJourneyCamera = ({ width, height, scale, translateX, translateY, extent, anchor = null, focus = null, margin = 2 }) => {
  const minimumScale = Math.max((width + 2 * margin) / (extent.right - extent.left), (height + 2 * margin) / (extent.bottom - extent.top))
  const inside = anchor && focus && anchor.x > extent.left && anchor.x < extent.right && anchor.y > extent.top && anchor.y < extent.bottom
  const focusScale = inside ? Math.max((focus.x + margin) / (anchor.x - extent.left), (width - focus.x + margin) / (extent.right - anchor.x), (focus.y + margin) / (anchor.y - extent.top), (height - focus.y + margin) / (extent.bottom - anchor.y)) : 0
  const safeScale = Math.max(scale, minimumScale, focusScale)
  if (inside) {
    translateX = focus.x - anchor.x * safeScale
    translateY = focus.y - anchor.y * safeScale
  }
  return {
    scale: safeScale,
    translateX: clamp(translateX, width + margin - extent.right * safeScale, -margin - extent.left * safeScale),
    translateY: clamp(translateY, height + margin - extent.bottom * safeScale, -margin - extent.top * safeScale),
  }
}
