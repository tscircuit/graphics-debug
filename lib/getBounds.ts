import { getArrowBoundingBox } from "./arrowHelpers"
import { FONT_SIZE_HEIGHT_RATIO, FONT_SIZE_WIDTH_RATIO } from "./constants"
import { getRectCorners } from "./rectGeometry"
import type { GraphicsObject, Point, Viewbox } from "./types"

/**
 * Computes bounds for a graphics object
 */
export function getBounds(graphics: GraphicsObject): Viewbox {
  const points: Point[] = [
    ...(graphics.points || []),
    ...(graphics.lines || []).flatMap((line) => line.points),
    ...(graphics.polygons || []).flatMap((polygon) => polygon.points),
    ...(graphics.rects || []).flatMap((rect) => {
      return getRectCorners(rect)
    }),
    ...(graphics.circles || []).flatMap((circle) => [
      { x: circle.center.x - circle.radius, y: circle.center.y }, // left
      { x: circle.center.x + circle.radius, y: circle.center.y }, // right
      { x: circle.center.x, y: circle.center.y - circle.radius }, // top
      { x: circle.center.x, y: circle.center.y + circle.radius }, // bottom
    ]),
    ...(graphics.arrows || []).flatMap((arrow) => {
      const bounds = getArrowBoundingBox(arrow)
      return [
        { x: bounds.minX, y: bounds.minY },
        { x: bounds.maxX, y: bounds.maxY },
      ]
    }),
    ...(graphics.texts || []).flatMap((text) => {
      const fontSize = text.fontSize ?? 12
      const width = text.text.length * fontSize * FONT_SIZE_WIDTH_RATIO
      const height = fontSize * FONT_SIZE_HEIGHT_RATIO
      const anchor = text.anchorSide ?? "center"
      const offsetMap: Record<string, { dx: number; dy: number }> = {
        top_left: { dx: 0, dy: 0 },
        top_center: { dx: -width / 2, dy: 0 },
        top_right: { dx: -width, dy: 0 },
        center_left: { dx: 0, dy: -height / 2 },
        center: { dx: -width / 2, dy: -height / 2 },
        center_right: { dx: -width, dy: -height / 2 },
        bottom_left: { dx: 0, dy: -height },
        bottom_center: { dx: -width / 2, dy: -height },
        bottom_right: { dx: -width, dy: -height },
      }
      const { dx, dy } = offsetMap[anchor]
      const x0 = text.x + dx
      const y0 = text.y + dy
      if (!text.rotation) {
        return [
          { x: x0, y: y0 },
          { x: x0 + width, y: y0 + height },
        ]
      }
      // Rotate the text box's corners about the anchor so rotated text still
      // contributes its true extents to the bounds.
      const rad = (text.rotation * Math.PI) / 180
      const cos = Math.cos(rad)
      const sin = Math.sin(rad)
      return [
        { x: x0, y: y0 },
        { x: x0 + width, y: y0 },
        { x: x0, y: y0 + height },
        { x: x0 + width, y: y0 + height },
      ].map((corner) => ({
        x: text.x + (corner.x - text.x) * cos - (corner.y - text.y) * sin,
        y: text.y + (corner.x - text.x) * sin + (corner.y - text.y) * cos,
      }))
    }),
  ]

  if (points.length === 0) {
    return { minX: -1, maxX: 1, minY: -1, maxY: 1 }
  }

  return points.reduce(
    (bounds, point) => ({
      minX: Math.min(bounds.minX, point.x),
      maxX: Math.max(bounds.maxX, point.x),
      minY: Math.min(bounds.minY, point.y),
      maxY: Math.max(bounds.maxY, point.y),
    }),
    { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity },
  )
}
