import { expect, test } from "bun:test"
import { getGraphicsObjectsFromLogString } from "../lib/getGraphicsObjectsFromLogString"

test("parses relaxed JSON after a :graphics debug marker", () => {
  // Same input as the CLI example in the README
  const logString =
    ':graphics { points: [{x: 0, y: 0, label: "hello world" }], title: "test graphic" } }'

  expect(getGraphicsObjectsFromLogString(logString)).toEqual([
    {
      points: [{ x: 0, y: 0, label: "hello world" }],
      title: "test graphic",
    },
  ])
})
