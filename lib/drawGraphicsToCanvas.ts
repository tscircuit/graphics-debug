import { defaultColors } from "site/components/InteractiveGraphics/defaultColors"
import {
  type Matrix,
  applyToPoint,
  compose,
  scale,
  translate,
} from "transformation-matrix"
import { getArrowGeometry, getInlineLabelLayout } from "./arrowHelpers"
import { getBounds } from "./getBounds"
import {
  clipInfiniteLineToBounds,
  getViewportBoundsFromMatrix,
} from "./infiniteLineHelpers"
import { getProjectedRectGeometry } from "./rectGeometry"
import type {
  CenterViewbox,
  GraphicsObject,
  TransformOptions,
  Viewbox,
} from "./types"

/**
 * Computes a transformation matrix based on a provided viewbox
 * Handles both min/max style viewboxes and center/width/height style viewboxes
 */
export function computeTransformFromViewbox(
  viewbox: Viewbox | CenterViewbox,
  canvasWidth: number,
  canvasHeight: number,
  options: { padding?: number; yFlip?: boolean } = {},
): Matrix {
  const padding = options.padding ?? 40
  const yFlip = options.yFlip ?? false

  // Convert CenterViewbox to Viewbox if needed
  let bounds: Viewbox
  if ("center" in viewbox) {
    const halfWidth = viewbox.width / 2
    const halfHeight = viewbox.height / 2
    bounds = {
      minX: viewbox.center.x - halfWidth,
      maxX: viewbox.center.x + halfWidth,
      minY: viewbox.center.y - halfHeight,
      maxY: viewbox.center.y + halfHeight,
    }
  } else {
    bounds = viewbox
  }

  const width = bounds.maxX - bounds.minX || 1
  const height = bounds.maxY - bounds.minY || 1

  const scale_factor = Math.min(
    (canvasWidth - 2 * padding) / width,
    (canvasHeight - 2 * padding) / height,
  )

  return compose(
    translate(canvasWidth / 2, canvasHeight / 2),
    scale(scale_factor, yFlip ? -scale_factor : scale_factor),
    translate(-(bounds.minX + width / 2), -(bounds.minY + height / 2)),
  )
}

export { getBounds }

/**
 * Draws a graphics object onto a canvas or context
 * @param graphics - The graphics object to draw
 * @param target - The canvas element or 2D context to draw on
 * @param options - Options for controlling the transform and rendering
 */
export function drawGraphicsToCanvas(
  graphics: GraphicsObject,
  target: HTMLCanvasElement | CanvasRenderingContext2D,
  options: TransformOptions = {},
): void {
  const labelsDisabled = options.disableLabels !== false
  const inlineLabelsHidden = options.hideInlineLabels ?? labelsDisabled

  // Get the context
  const ctx =
    target instanceof HTMLCanvasElement ? target.getContext("2d") : target

  if (!ctx) {
    throw new Error("Could not get 2D context from canvas")
  }

  // Get canvas dimensions
  const canvasWidth =
    target instanceof HTMLCanvasElement ? target.width : target.canvas.width

  const canvasHeight =
    target instanceof HTMLCanvasElement ? target.height : target.canvas.height

  // Get or compute the transform matrix
  let matrix: Matrix

  if (options.transform) {
    matrix = options.transform
  } else if (options.viewbox) {
    matrix = computeTransformFromViewbox(
      options.viewbox,
      canvasWidth,
      canvasHeight,
      {
        padding: options.padding,
        yFlip: options.yFlip,
      },
    )
  } else {
    // Auto-compute bounds and transform if not provided
    const bounds = getBounds(graphics)
    const yFlip = graphics.coordinateSystem === "cartesian"
    matrix = computeTransformFromViewbox(bounds, canvasWidth, canvasHeight, {
      padding: options.padding ?? 40,
      yFlip,
    })
  }

  // Clear the canvas
  ctx.clearRect(0, 0, canvasWidth, canvasHeight)

  // Save the current transform state
  ctx.save()

  // Draw the graphics elements
  // Draw rectangles
  if (graphics.rects && graphics.rects.length > 0) {
    graphics.rects.forEach((rect) => {
      const projectedRect = getProjectedRectGeometry(rect, matrix)

      ctx.save()
      ctx.translate(projectedRect.center.x, projectedRect.center.y)
      if (Math.abs(projectedRect.angleRadians) > 1e-6) {
        ctx.rotate(projectedRect.angleRadians)
      }
      ctx.beginPath()
      ctx.rect(
        -projectedRect.width / 2,
        -projectedRect.height / 2,
        projectedRect.width,
        projectedRect.height,
      )

      if (rect.fill) {
        ctx.fillStyle = rect.fill
        ctx.fill()
      }

      if (rect.stroke) {
        ctx.strokeStyle = rect.stroke
        ctx.stroke()
      }

      ctx.restore()
    })
  }

  // Draw circles
  if (graphics.circles && graphics.circles.length > 0) {
    graphics.circles.forEach((circle) => {
      const projected = applyToPoint(matrix, circle.center)
      const scaledRadius = circle.radius * Math.abs(matrix.a) // Use matrix scale factor

      ctx.beginPath()
      ctx.arc(projected.x, projected.y, scaledRadius, 0, 2 * Math.PI)

      if (circle.fill) {
        ctx.fillStyle = circle.fill
        ctx.fill()
      }

      if (circle.stroke) {
        ctx.strokeStyle = circle.stroke ?? "transparent"
        ctx.stroke()
      }
    })
  }

  // Draw polygons
  if (graphics.polygons && graphics.polygons.length > 0) {
    graphics.polygons.forEach((polygon) => {
      if (polygon.points.length === 0) return

      const projectedPoints = polygon.points.map((point) =>
        applyToPoint(matrix, point),
      )

      ctx.beginPath()
      ctx.moveTo(projectedPoints[0].x, projectedPoints[0].y)
      for (let i = 1; i < projectedPoints.length; i++) {
        ctx.lineTo(projectedPoints[i].x, projectedPoints[i].y)
      }
      ctx.closePath()

      if (polygon.fill) {
        ctx.fillStyle = polygon.fill
        ctx.fill()
      }

      if (polygon.stroke) {
        ctx.strokeStyle = polygon.stroke
        if (polygon.strokeWidth !== undefined) {
          ctx.lineWidth = polygon.strokeWidth * Math.abs(matrix.a)
        }
        ctx.stroke()
      }
    })
  }

  if (graphics.arrows && graphics.arrows.length > 0) {
    graphics.arrows.forEach((arrow, arrowIndex) => {
      const geometry = getArrowGeometry(arrow)
      const shaftStart = applyToPoint(matrix, geometry.shaftStart)
      const shaftEnd = applyToPoint(matrix, geometry.shaftEnd)

      const color =
        arrow.color || defaultColors[arrowIndex % defaultColors.length]
      const scaleFactor = Math.hypot(matrix.a, matrix.b)

      ctx.strokeStyle = color
      ctx.fillStyle = color
      ctx.lineWidth = geometry.shaftWidth * (scaleFactor || 1)
      ctx.lineCap = "round"
      ctx.setLineDash([])

      ctx.beginPath()
      ctx.moveTo(shaftStart.x, shaftStart.y)
      ctx.lineTo(shaftEnd.x, shaftEnd.y)
      ctx.stroke()

      geometry.heads.forEach((head) => {
        const tip = applyToPoint(matrix, head.tip)
        const leftWing = applyToPoint(matrix, head.leftWing)
        const rightWing = applyToPoint(matrix, head.rightWing)

        ctx.beginPath()
        ctx.moveTo(tip.x, tip.y)
        ctx.lineTo(leftWing.x, leftWing.y)
        ctx.lineTo(rightWing.x, rightWing.y)
        ctx.closePath()
        ctx.fill()
      })

      const fontSize = 12
      const screenStrokeWidth = geometry.shaftWidth * (scaleFactor || 1)
      const alongSeparation = fontSize * 0.6
      const inlineLabelLayout = getInlineLabelLayout(shaftStart, shaftEnd, {
        fontSize,
        strokeWidth: screenStrokeWidth,
        normalPadding: 6,
        alongOffset: arrow.label ? alongSeparation : 0,
      })
      const arrowLabelLayout = getInlineLabelLayout(shaftStart, shaftEnd, {
        fontSize,
        strokeWidth: screenStrokeWidth,
        normalPadding: 12,
        alongOffset: arrow.inlineLabel ? -alongSeparation : 0,
      })

      ctx.fillStyle = color
      ctx.font = `${fontSize}px sans-serif`

      if (!labelsDisabled && arrow.label) {
        const labelX = arrowLabelLayout.x
        const labelY = arrowLabelLayout.y

        ctx.save()
        ctx.textAlign = "center"
        ctx.textBaseline = "middle"
        ctx.fillText(arrow.label, labelX, labelY)
        ctx.restore()
      }

      if (!inlineLabelsHidden && arrow.inlineLabel) {
        ctx.save()
        ctx.translate(inlineLabelLayout.x, inlineLabelLayout.y)
        ctx.rotate(inlineLabelLayout.angleRadians)
        ctx.textAlign = "center"
        ctx.textBaseline = "middle"
        ctx.fillText(arrow.inlineLabel, 0, 0)
        ctx.restore()
      }
    })
  }

  // Draw lines
  if (graphics.lines && graphics.lines.length > 0) {
    graphics.lines
      .map((line, originalIndex) => ({ line, originalIndex }))
      .sort(
        (a, b) =>
          (a.line.zIndex ?? 0) - (b.line.zIndex ?? 0) ||
          a.originalIndex - b.originalIndex,
      )
      .forEach(({ line, originalIndex: lineIndex }) => {
        if (line.points.length === 0) return

        ctx.beginPath()

        const firstPoint = applyToPoint(matrix, line.points[0])
        ctx.moveTo(firstPoint.x, firstPoint.y)

        for (let i = 1; i < line.points.length; i++) {
          const projected = applyToPoint(matrix, line.points[i])
          ctx.lineTo(projected.x, projected.y)
        }

        ctx.strokeStyle =
          line.strokeColor || defaultColors[lineIndex % defaultColors.length]
        if (line.strokeWidth) {
          ctx.lineWidth = line.strokeWidth * matrix.a
        } else {
          ctx.lineWidth = 2
        }
        ctx.lineCap = "round"
        ctx.lineJoin = "round"

        if (line.strokeDash) {
          if (typeof line.strokeDash === "string") {
            // Convert string to array of numbers, handling single values properly
            let dashArray: number[]

            // If the string contains commas, split and convert to numbers
            if (line.strokeDash.includes(",")) {
              dashArray = line.strokeDash
                .split(",")
                .map((s) => parseFloat(s.trim()))
                .filter((n) => !Number.isNaN(n))
            } else {
              // Handle single value case
              const value = parseFloat(line.strokeDash.trim())
              dashArray = !Number.isNaN(value) ? [value] : []
            }

            // Scale dash values based on transform matrix
            ctx.setLineDash(dashArray)
          } else {
            // Handle array format
            ctx.setLineDash(line.strokeDash.map((n) => n * Math.abs(matrix.a)))
          }
        } else {
          ctx.setLineDash([])
        }

        ctx.stroke()
      })
  }

  if (graphics.infiniteLines && graphics.infiniteLines.length > 0) {
    const viewportBounds = getViewportBoundsFromMatrix(
      matrix,
      canvasWidth,
      canvasHeight,
    )

    graphics.infiniteLines.forEach((line, lineIndex) => {
      const segment = clipInfiniteLineToBounds(line, viewportBounds)
      if (!segment) return

      const [start, end] = segment
      const projectedStart = applyToPoint(matrix, start)
      const projectedEnd = applyToPoint(matrix, end)

      ctx.beginPath()
      ctx.moveTo(projectedStart.x, projectedStart.y)
      ctx.lineTo(projectedEnd.x, projectedEnd.y)

      ctx.strokeStyle =
        line.strokeColor || defaultColors[lineIndex % defaultColors.length]
      ctx.lineWidth = line.strokeWidth
        ? line.strokeWidth * Math.abs(matrix.a)
        : 2
      ctx.lineCap = "round"

      if (line.strokeDash) {
        if (typeof line.strokeDash === "string") {
          let dashArray: number[]
          if (line.strokeDash.includes(",")) {
            dashArray = line.strokeDash
              .split(",")
              .map((s) => parseFloat(s.trim()))
              .filter((n) => !Number.isNaN(n))
          } else {
            const value = parseFloat(line.strokeDash.trim())
            dashArray = !Number.isNaN(value) ? [value] : []
          }
          ctx.setLineDash(dashArray)
        } else {
          ctx.setLineDash(line.strokeDash.map((n) => n * Math.abs(matrix.a)))
        }
      } else {
        ctx.setLineDash([])
      }

      ctx.stroke()
    })
  }

  // Draw texts
  if (graphics.texts && graphics.texts.length > 0) {
    graphics.texts.forEach((text) => {
      const projected = applyToPoint(matrix, { x: text.x, y: text.y })
      ctx.fillStyle = text.color || "black"
      ctx.font = `${(text.fontSize ?? 12) * Math.abs(matrix.a)}px sans-serif`

      const anchor = text.anchorSide ?? "center"
      const alignMap: Record<string, CanvasTextAlign> = {
        top_left: "left",
        center_left: "left",
        bottom_left: "left",
        top_center: "center",
        center: "center",
        bottom_center: "center",
        top_right: "right",
        center_right: "right",
        bottom_right: "right",
      }
      const baselineMap: Record<string, CanvasTextBaseline> = {
        top_left: "top",
        top_center: "top",
        top_right: "top",
        center_left: "middle",
        center: "middle",
        center_right: "middle",
        bottom_left: "bottom",
        bottom_center: "bottom",
        bottom_right: "bottom",
      }
      ctx.textAlign = alignMap[anchor]
      ctx.textBaseline = baselineMap[anchor]

      if (text.rotation) {
        // Text.rotation is counter-clockwise in graphics (y-up) space; canvas
        // rotate() is clockwise in screen (y-down) space, so negate.
        ctx.save()
        ctx.translate(projected.x, projected.y)
        ctx.rotate((-text.rotation * Math.PI) / 180)
        ctx.fillText(text.text, 0, 0)
        ctx.restore()
      } else {
        ctx.fillText(text.text, projected.x, projected.y)
      }
    })
  }

  // Draw points
  if (graphics.points && graphics.points.length > 0) {
    graphics.points.forEach((point, pointIndex) => {
      const projected = applyToPoint(matrix, point)

      // Draw point as a small circle
      ctx.beginPath()
      ctx.arc(projected.x, projected.y, 3, 0, 2 * Math.PI)
      ctx.fillStyle =
        point.color || defaultColors[pointIndex % defaultColors.length]
      ctx.fill()

      // Draw label if present and labels aren't disabled
      if (point.label && !labelsDisabled) {
        ctx.fillStyle = point.color || "black"
        ctx.font = "12px sans-serif"
        ctx.fillText(point.label, projected.x + 5, projected.y - 5)
      }
    })
  }

  // Restore the original transform
  ctx.restore()
}
