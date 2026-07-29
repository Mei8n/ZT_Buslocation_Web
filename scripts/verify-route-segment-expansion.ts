import assert from "node:assert/strict";

import {
  RoutePointKind,
} from "@prisma/client";

import {
  expandRouteSegments,
  RouteSegmentExpansionError,
  type ExpandableRouteSegmentUse,
} from "../src/lib/routes/route-segment-expansion";

function createValidUses():
  ExpandableRouteSegmentUse[] {
  return [
    {
      routeSegmentId: "segment-a",
      sequence: 0,
      isReversed: false,

      points: [
        {
          id: "a-0",
          sequence: 0,
          pointKind:
            RoutePointKind.STOP,
          latitude: 35.541,
          longitude: 134.821,
          stopId: "stop-a",
        },
        {
          id: "a-1",
          sequence: 1,
          pointKind:
            RoutePointKind.SHAPE,
          latitude: 35.542,
          longitude: 134.823,
          stopId: null,
        },
        {
          id: "a-2",
          sequence: 2,
          pointKind:
            RoutePointKind.WAYPOINT,
          latitude: 35.545,
          longitude: 134.827,
          stopId: null,
        },
      ],
    },

    /*
     * DB上は終点側から接続点側へ登録されている。
     * isReversed=trueで反転して使用する。
     */
    {
      routeSegmentId: "segment-b",
      sequence: 1,
      isReversed: true,

      points: [
        {
          id: "b-0",
          sequence: 0,
          pointKind:
            RoutePointKind.STOP,
          latitude: 35.548,
          longitude: 134.835,
          stopId: "stop-b",
        },
        {
          id: "b-1",
          sequence: 1,
          pointKind:
            RoutePointKind.SHAPE,
          latitude: 35.547,
          longitude: 134.831,
          stopId: null,
        },
        {
          id: "b-2",
          sequence: 2,
          pointKind:
            RoutePointKind.WAYPOINT,
          latitude: 35.545,
          longitude: 134.827,
          stopId: null,
        },
      ],
    },
  ];
}

const expanded =
  expandRouteSegments(
    createValidUses(),
  );

assert.equal(
  expanded.points.length,
  5,
);

assert.deepEqual(
  expanded.points.map(
    (point) => point.sequence,
  ),
  [0, 1, 2, 3, 4],
);

assert.equal(
  expanded.points[0].stopId,
  "stop-a",
);

assert.equal(
  expanded.points.at(-1)?.stopId,
  "stop-b",
);

assert.equal(
  expanded.points[2].longitude,
  134.827,
);

assert.deepEqual(
  expanded.segmentUses,
  [
    {
      sequence: 0,
      routeSegmentId: "segment-a",
      isReversed: false,
    },
    {
      sequence: 1,
      routeSegmentId: "segment-b",
      isReversed: true,
    },
  ],
);

assert.throws(
  () => {
    const validUses =
      createValidUses();

    const disconnected:
      ExpandableRouteSegmentUse[] = [
        validUses[0],
        {
          ...validUses[1],

          points:
            validUses[1].points.map(
              (point, index) =>
                index === 2
                  ? {
                      ...point,
                      latitude: 35.6,
                      longitude: 134.9,
                    }
                  : point,
            ),
        },
      ];

    expandRouteSegments(
      disconnected,
    );
  },

  (error: unknown) =>
    error instanceof
      RouteSegmentExpansionError &&
    error.code ===
      "DISCONNECTED_SEGMENTS",
);

assert.throws(
  () => {
    expandRouteSegments([
      {
        routeSegmentId:
          "invalid-endpoints",

        sequence: 0,
        isReversed: false,

        points: [
          {
            id: "x-0",
            sequence: 0,

            pointKind:
              RoutePointKind.WAYPOINT,

            latitude: 35.541,
            longitude: 134.821,
            stopId: null,
          },
          {
            id: "x-1",
            sequence: 1,

            pointKind:
              RoutePointKind.WAYPOINT,

            latitude: 35.545,
            longitude: 134.827,
            stopId: null,
          },
        ],
      },
    ]);
  },

  (error: unknown) =>
    error instanceof
      RouteSegmentExpansionError &&
    error.code ===
      "INVALID_ROUTE_ENDPOINTS",
);

console.log(
  "Route segment expansion verification passed.",
);