import { describe, expect, test } from "bun:test"
import { decode } from "fast-png"
import {
  FONT_SIZE_HEIGHT_RATIO,
  FONT_SIZE_WIDTH_RATIO,
  getBounds,
  getPngBufferFromGraphicsObject,
} from "../lib"
import { getArrowBoundingBox } from "../lib/arrowHelpers"
import type { Arrow, GraphicsObject } from "../lib/types"

describe("getBounds with text", () => {
  test("calculates text bounds using font size and default anchor", () => {
    const graphics: GraphicsObject = {
      texts: [{ x: 0, y: 0, text: "hello", fontSize: 10 }],
    }
    const bounds = getBounds(graphics)
    const width = "hello".length * 10 * FONT_SIZE_WIDTH_RATIO
    const height = 10 * FONT_SIZE_HEIGHT_RATIO
    expect(bounds.maxX).toBeCloseTo(width / 2)
    expect(bounds.minX).toBeCloseTo(-width / 2)
    expect(bounds.maxY).toBeCloseTo(height / 2)
    expect(bounds.minY).toBeCloseTo(-height / 2)
  })

  test("accounts for anchorSide", () => {
    const graphics: GraphicsObject = {
      texts: [
        { x: 0, y: 0, text: "hi", fontSize: 8, anchorSide: "bottom_right" },
      ],
    }
    const bounds = getBounds(graphics)
    const width = "hi".length * 8 * FONT_SIZE_WIDTH_RATIO
    const height = 8 * FONT_SIZE_HEIGHT_RATIO
    expect(bounds.maxX).toBeCloseTo(0)
    expect(bounds.minX).toBeCloseTo(-width)
    expect(bounds.maxY).toBeCloseTo(0)
    expect(bounds.minY).toBeCloseTo(-height)
  })

  test("includes arrow dimensions", () => {
    const arrow: Arrow = {
      start: { x: 0, y: 0 },
      end: { x: 12, y: 12 },
    }
    const graphics: GraphicsObject = {
      arrows: [arrow],
    }
    const bounds = getBounds(graphics)
    const arrowBounds = getArrowBoundingBox(arrow)
    expect(bounds.minX).toBeCloseTo(arrowBounds.minX)
    expect(bounds.maxX).toBeCloseTo(arrowBounds.maxX)
    expect(bounds.minY).toBeCloseTo(arrowBounds.minY)
    expect(bounds.maxY).toBeCloseTo(arrowBounds.maxY)
  })

  test("ignores infinite lines when computing bounds", () => {
    const graphicsWithRect: GraphicsObject = {
      rects: [{ center: { x: 0, y: 0 }, width: 10, height: 10 }],
    }
    const graphicsWithRectAndInfiniteLine: GraphicsObject = {
      ...graphicsWithRect,
      infiniteLines: [
        {
          origin: { x: 1000, y: 1000 },
          directionVector: { x: 1, y: 1 },
        },
      ],
    }

    expect(getBounds(graphicsWithRectAndInfiniteLine)).toEqual(
      getBounds(graphicsWithRect),
    )
  })

  test("includes rotated rect corners in bounds", () => {
    const graphics: GraphicsObject = {
      rects: [
        {
          center: { x: 0, y: 0 },
          width: 4,
          height: 2,
          ccwRotationDegrees: 45,
        },
      ],
    }

    const bounds = getBounds(graphics)
    const expectedHalfExtent = (4 * Math.SQRT2 + 2 * Math.SQRT2) / 4

    expect(bounds.minX).toBeCloseTo(-expectedHalfExtent)
    expect(bounds.maxX).toBeCloseTo(expectedHalfExtent)
    expect(bounds.minY).toBeCloseTo(-expectedHalfExtent)
    expect(bounds.maxY).toBeCloseTo(expectedHalfExtent)
  })

  test("includes rotated text corners in bounds for 90 degree rotation", () => {
    const graphics: GraphicsObject = {
      texts: [
        {
          x: 0,
          y: 0,
          text: "VERTICAL",
          fontSize: 10,
          rotation: 90,
        },
      ],
    }

    const bounds = getBounds(graphics)
    const width = "VERTICAL".length * 10 * FONT_SIZE_WIDTH_RATIO
    const height = 10 * FONT_SIZE_HEIGHT_RATIO

    expect(bounds.minX).toBeCloseTo(-height / 2)
    expect(bounds.maxX).toBeCloseTo(height / 2)
    expect(bounds.minY).toBeCloseTo(-width / 2)
    expect(bounds.maxY).toBeCloseTo(width / 2)
  })

  test("rotates text bounds about the anchor point for non-center anchors", () => {
    const graphics: GraphicsObject = {
      texts: [
        {
          x: 10,
          y: 20,
          text: "NET123",
          fontSize: 10,
          anchorSide: "center_left",
          rotation: 90,
        },
      ],
    }

    const bounds = getBounds(graphics)
    const width = "NET123".length * 10 * FONT_SIZE_WIDTH_RATIO
    const height = 10 * FONT_SIZE_HEIGHT_RATIO

    expect(bounds.minX).toBeCloseTo(10 - height / 2)
    expect(bounds.maxX).toBeCloseTo(10 + height / 2)
    expect(bounds.minY).toBeCloseTo(20)
    expect(bounds.maxY).toBeCloseTo(20 + width)
  })

  test("includes rotated text corners in bounds for 45 degree rotation", () => {
    const graphics: GraphicsObject = {
      texts: [
        {
          x: 0,
          y: 0,
          text: "ABCD",
          fontSize: 10,
          rotation: 45,
        },
      ],
    }

    const bounds = getBounds(graphics)
    const width = "ABCD".length * 10 * FONT_SIZE_WIDTH_RATIO
    const height = 10 * FONT_SIZE_HEIGHT_RATIO
    const expectedHalfExtent = ((width + height) * Math.SQRT2) / 4

    expect(bounds.minX).toBeCloseTo(-expectedHalfExtent)
    expect(bounds.maxX).toBeCloseTo(expectedHalfExtent)
    expect(bounds.minY).toBeCloseTo(-expectedHalfExtent)
    expect(bounds.maxY).toBeCloseTo(expectedHalfExtent)
  })

  test("does not clip rotated text when auto-fitting PNG viewport", async () => {
    const graphics: GraphicsObject = {
      coordinateSystem: "cartesian",
      texts: [
        {
          x: 0,
          y: 0,
          text: "VERTICAL_LABEL",
          fontSize: 10,
          anchorSide: "center_left",
          rotation: 90,
          color: "#dc2626",
        },
      ],
    }

    const pngBytes = await getPngBufferFromGraphicsObject(graphics, {
      pngWidth: 256,
      pngHeight: 256,
    })
    const decoded = decode(pngBytes)

    let minY = Infinity
    let maxY = -Infinity
    let redPixelCount = 0

    for (let y = 0; y < decoded.height; y++) {
      for (let x = 0; x < decoded.width; x++) {
        const idx = (y * decoded.width + x) * decoded.channels
        const r = decoded.data[idx]
        const g = decoded.data[idx + 1]
        const b = decoded.data[idx + 2]
        if (r > 180 && g < 120 && b < 120) {
          redPixelCount += 1
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
      }
    }

    expect(redPixelCount).toBeGreaterThan(50)
    expect(minY).toBeGreaterThan(10)
    expect(maxY).toBeLessThan(decoded.height - 10)
  })
})
