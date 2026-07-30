"use client";

// @refresh reset

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Map as MapLibreMap,
  NavigationControl,
  type GeoJSONSource,
  type LngLatBoundsLike,
  type StyleSpecification,
} from "maplibre-gl";

import styles from "./route-editor.module.css";

type PointKind = "STOP" | "WAYPOINT" | "SHAPE";
type BaseMapType = "standard" | "pale";
type SourceMode = "SEGMENTS" | "POINTS";

type RouteSegmentSummary = {
  id: string;
  name: string;
  version: number;
  pointCount: number;
  stopPointCount: number;
  useCount: number;
  updatedAt: string;
};

type RouteSegmentPoint = {
  id: string;
  sequence: number;
  pointKind: PointKind;
  latitude: number;
  longitude: number;
  stopId: string | null;
  stop: {
    id: string;
    name: string;
  } | null;
};

type RouteSegmentDetail = {
  id: string;
  name: string;
  version: number;
  useCount: number;
  points: RouteSegmentPoint[];
};

type EditorSegmentUse = {
  localId: string;
  routeSegmentId: string;
  name: string;
  version: number;
  isReversed: boolean;
  points: RouteSegmentPoint[];
};

type PreviewPoint = {
  sequence: number;
  pointKind: PointKind;
  latitude: number;
  longitude: number;
  stopId: string | null;
};

type RoutePreview = {
  points: PreviewPoint[];
  segmentUses: Array<{
    sequence: number;
    routeSegmentId: string;
    isReversed: boolean;
  }>;
  pointCount: number;
  stopPointCount: number;
};

type RouteSummary = {
  id: string;
  name: string;
  version: number;
  sourceMode: SourceMode;
  pointCount: number;
  stopPointCount: number;
  segmentUseCount: number;
  updatedAt: string;
};

type RouteDetail = {
  id: string;
  name: string;
  version: number;
  sourceMode: SourceMode;
  points: RouteSegmentPoint[];
  segmentUses: Array<{
    id: string;
    sequence: number;
    routeSegmentId: string;
    isReversed: boolean;
    routeSegment: {
      id: string;
      name: string;
      version: number;
      isActive: boolean;
      archivedAt: string | null;
      points: RouteSegmentPoint[];
    };
  }>;
};

type JunctionState = {
  kind: "connected" | "disconnected" | "conflicting";
  message: string;
};

type Props = {
  displayName: string;
};

const STANDARD_SOURCE_ID = "route-editor-gsi-standard-source";
const PALE_SOURCE_ID = "route-editor-gsi-pale-source";
const STANDARD_LAYER_ID = "route-editor-gsi-standard-layer";
const PALE_LAYER_ID = "route-editor-gsi-pale-layer";
const ROUTE_SOURCE_ID = "route-editor-route-source";
const SEGMENT_SOURCE_ID = "route-editor-segment-source";
const POINT_SOURCE_ID = "route-editor-point-source";
const JUNCTION_SOURCE_ID = "route-editor-junction-source";
const ROUTE_OUTLINE_LAYER_ID = "route-editor-route-outline-layer";
const SEGMENT_LAYER_ID = "route-editor-segment-layer";
const SELECTED_SEGMENT_LAYER_ID =
  "route-editor-selected-segment-layer";
const POINT_LAYER_ID = "route-editor-point-layer";
const STOP_LAYER_ID = "route-editor-stop-layer";
const JUNCTION_LAYER_ID = "route-editor-junction-layer";
const COORDINATE_SCALE = 10_000_000;

const SEGMENT_COLORS = [
  "#2f6fb0",
  "#8a4fa3",
  "#16856f",
  "#b06c2f",
  "#5269b4",
  "#a64d6e",
  "#47844b",
  "#8a6a32",
];

const GSI_ATTRIBUTION =
  '<a href="https://maps.gsi.go.jp/development/ichiran.html" ' +
  'target="_blank" rel="noopener noreferrer">地理院タイル</a>';

function createEmptyFeatureCollection() {
  return {
    type: "FeatureCollection" as const,
    features: [],
  };
}

function createMapStyle(): StyleSpecification {
  return {
    version: 8,
    sources: {
      [STANDARD_SOURCE_ID]: {
        type: "raster",
        tiles: [
          "https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png",
        ],
        tileSize: 256,
        minzoom: 5,
        maxzoom: 18,
        attribution: GSI_ATTRIBUTION,
      },
      [PALE_SOURCE_ID]: {
        type: "raster",
        tiles: [
          "https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png",
        ],
        tileSize: 256,
        minzoom: 5,
        maxzoom: 18,
        attribution: GSI_ATTRIBUTION,
      },
      [ROUTE_SOURCE_ID]: {
        type: "geojson",
        data: createEmptyFeatureCollection(),
      },
      [SEGMENT_SOURCE_ID]: {
        type: "geojson",
        data: createEmptyFeatureCollection(),
      },
      [POINT_SOURCE_ID]: {
        type: "geojson",
        data: createEmptyFeatureCollection(),
      },
      [JUNCTION_SOURCE_ID]: {
        type: "geojson",
        data: createEmptyFeatureCollection(),
      },
    },
    layers: [
      {
        id: STANDARD_LAYER_ID,
        type: "raster",
        source: STANDARD_SOURCE_ID,
        layout: { visibility: "none" },
      },
      {
        id: PALE_LAYER_ID,
        type: "raster",
        source: PALE_SOURCE_ID,
        layout: { visibility: "visible" },
        paint: {
          "raster-opacity": 0.8,
          "raster-contrast": -0.08,
          "raster-saturation": -0.12,
        },
      },
      {
        id: ROUTE_OUTLINE_LAYER_ID,
        type: "line",
        source: ROUTE_SOURCE_ID,
        layout: {
          "line-cap": "round",
          "line-join": "round",
        },
        paint: {
          "line-color": "#ffffff",
          "line-width": 11,
        },
      },
      {
        id: SEGMENT_LAYER_ID,
        type: "line",
        source: SEGMENT_SOURCE_ID,
        layout: {
          "line-cap": "round",
          "line-join": "round",
        },
        paint: {
          "line-color": ["get", "color"],
          "line-width": 6,
          "line-opacity": 0.82,
        },
      },
      {
        id: SELECTED_SEGMENT_LAYER_ID,
        type: "line",
        source: SEGMENT_SOURCE_ID,
        filter: ["==", ["get", "selected"], true],
        layout: {
          "line-cap": "round",
          "line-join": "round",
        },
        paint: {
          "line-color": "#df3f32",
          "line-width": 9,
          "line-opacity": 0.9,
        },
      },
      {
        id: POINT_LAYER_ID,
        type: "circle",
        source: POINT_SOURCE_ID,
        filter: ["!=", ["get", "pointKind"], "STOP"],
        paint: {
          "circle-radius": 4,
          "circle-color": [
            "match",
            ["get", "pointKind"],
            "WAYPOINT",
            "#e48b20",
            "#2366b1",
          ],
          "circle-stroke-width": 1.5,
          "circle-stroke-color": "#ffffff",
        },
      },
      {
        id: STOP_LAYER_ID,
        type: "circle",
        source: POINT_SOURCE_ID,
        filter: ["==", ["get", "pointKind"], "STOP"],
        paint: {
          "circle-radius": 6,
          "circle-color": "#ffffff",
          "circle-stroke-width": 3,
          "circle-stroke-color": "#b42f2f",
        },
      },
      {
        id: JUNCTION_LAYER_ID,
        type: "circle",
        source: JUNCTION_SOURCE_ID,
        paint: {
          "circle-radius": 8,
          "circle-color": [
            "match",
            ["get", "state"],
            "connected",
            "#21864d",
            "conflicting",
            "#9b3d86",
            "#c33c32",
          ],
          "circle-stroke-width": 3,
          "circle-stroke-color": "#ffffff",
        },
      },
    ],
  };
}

function newLocalId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function errorMessage(
  value: unknown,
  fallback: string,
): string {
  if (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof value.error === "string"
  ) {
    return value.error;
  }

  return fallback;
}

function coordinateKey(value: number): number {
  return Math.round(value * COORDINATE_SCALE);
}

function sameCoordinates(
  left: RouteSegmentPoint,
  right: RouteSegmentPoint,
): boolean {
  return (
    coordinateKey(left.latitude) ===
      coordinateKey(right.latitude) &&
    coordinateKey(left.longitude) ===
      coordinateKey(right.longitude)
  );
}

function orderedPoints(
  segmentUse: EditorSegmentUse,
): RouteSegmentPoint[] {
  const points = [...segmentUse.points].sort(
    (left, right) =>
      left.sequence - right.sequence,
  );

  return segmentUse.isReversed
    ? points.reverse()
    : points;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("ja-JP", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Tokyo",
  }).format(new Date(value));
}

export function RouteEditor({
  displayName,
}: Props) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const previewRequestRef = useRef(0);

  const [isMapLoaded, setIsMapLoaded] = useState(false);
  const [baseMapType, setBaseMapType] =
    useState<BaseMapType>("pale");

  const [name, setName] = useState("");
  const [version, setVersion] = useState("1");
  const [segmentUses, setSegmentUses] =
    useState<EditorSegmentUse[]>([]);
  const [selectedUseId, setSelectedUseId] =
    useState<string | null>(null);

  const [segments, setSegments] =
    useState<RouteSegmentSummary[]>([]);
  const [segmentQuery, setSegmentQuery] = useState("");
  const [isSegmentsLoading, setIsSegmentsLoading] =
    useState(true);
  const [loadingSegmentId, setLoadingSegmentId] =
    useState<string | null>(null);

  const [preview, setPreview] =
    useState<RoutePreview | null>(null);
  const [previewError, setPreviewError] =
    useState<string | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] =
    useState(false);

  const [routes, setRoutes] = useState<RouteSummary[]>([]);
  const [routeQuery, setRouteQuery] = useState("");
  const [isRoutesLoading, setIsRoutesLoading] =
    useState(true);
  const [activeRouteId, setActiveRouteId] =
    useState<string | null>(null);
  const [isReadOnlyDetail, setIsReadOnlyDetail] =
    useState(false);
  const [fixedPreview, setFixedPreview] =
    useState<RoutePreview | null>(null);
  const [loadingRouteId, setLoadingRouteId] =
    useState<string | null>(null);
  const [archivingRouteId, setArchivingRouteId] =
    useState<string | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const displayedPreview = preview ?? fixedPreview;

  const junctions = useMemo<JunctionState[]>(() => {
    const states: JunctionState[] = [];

    for (
      let index = 1;
      index < segmentUses.length;
      index += 1
    ) {
      const leftPoints = orderedPoints(
        segmentUses[index - 1],
      );
      const rightPoints = orderedPoints(
        segmentUses[index],
      );
      const left = leftPoints.at(-1);
      const right = rightPoints[0];

      if (!left || !right) {
        states.push({
          kind: "disconnected",
          message: "接続点を判定できません",
        });
        continue;
      }

      if (!sameCoordinates(left, right)) {
        states.push({
          kind: "disconnected",
          message: "接続座標が一致しません",
        });
        continue;
      }

      if (
        left.stopId !== null &&
        right.stopId !== null &&
        left.stopId !== right.stopId
      ) {
        states.push({
          kind: "conflicting",
          message: "接続点の停留所が異なります",
        });
        continue;
      }

      states.push({
        kind: "connected",
        message: "接続済み",
      });
    }

    return states;
  }, [segmentUses]);

  const loadSegments = useCallback(async () => {
    setIsSegmentsLoading(true);

    try {
      const params = new URLSearchParams();
      const query = segmentQuery.trim();

      if (query) {
        params.set("q", query);
      }

      const suffix = params.size > 0 ? `?${params}` : "";
      const response = await fetch(
        `/api/admin/route-segments${suffix}`,
        {
          cache: "no-store",
        },
      );
      const body = (await response.json()) as
        | { routeSegments: RouteSegmentSummary[] }
        | { error?: string };

      if (
        !response.ok ||
        !("routeSegments" in body)
      ) {
        throw new Error(
          errorMessage(
            body,
            "経路断片一覧を取得できませんでした",
          ),
        );
      }

      setSegments(body.routeSegments);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "経路断片一覧を取得できませんでした",
      );
    } finally {
      setIsSegmentsLoading(false);
    }
  }, [segmentQuery]);

  const loadRoutes = useCallback(async () => {
    setIsRoutesLoading(true);

    try {
      const params = new URLSearchParams();
      const query = routeQuery.trim();

      if (query) {
        params.set("q", query);
      }

      const suffix = params.size > 0 ? `?${params}` : "";
      const response = await fetch(
        `/api/admin/routes${suffix}`,
        {
          cache: "no-store",
        },
      );
      const body = (await response.json()) as
        | { routes: RouteSummary[] }
        | { error?: string };

      if (!response.ok || !("routes" in body)) {
        throw new Error(
          errorMessage(
            body,
            "経路一覧を取得できませんでした",
          ),
        );
      }

      setRoutes(body.routes);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "経路一覧を取得できませんでした",
      );
    } finally {
      setIsRoutesLoading(false);
    }
  }, [routeQuery]);

  const loadPreview = useCallback(async () => {
    const requestId =
      previewRequestRef.current + 1;
    previewRequestRef.current = requestId;

    if (segmentUses.length === 0) {
      setPreview(null);
      setPreviewError(null);
      setIsPreviewLoading(false);
      return;
    }

    setIsPreviewLoading(true);

    try {
      const response = await fetch(
        "/api/admin/routes/preview",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            segmentUses: segmentUses.map(
              (segmentUse) => ({
                routeSegmentId:
                  segmentUse.routeSegmentId,
                isReversed:
                  segmentUse.isReversed,
              }),
            ),
          }),
        },
      );
      const body = (await response.json()) as
        | { preview: RoutePreview }
        | { error?: string };

      if (!response.ok || !("preview" in body)) {
        throw new Error(
          errorMessage(
            body,
            "経路を展開できませんでした",
          ),
        );
      }

      if (
        previewRequestRef.current === requestId
      ) {
        setPreview(body.preview);
        setPreviewError(null);
      }
    } catch (loadError) {
      if (
        previewRequestRef.current === requestId
      ) {
        setPreview(null);
        setPreviewError(
          loadError instanceof Error
            ? loadError.message
            : "経路を展開できませんでした",
        );
      }
    } finally {
      if (
        previewRequestRef.current === requestId
      ) {
        setIsPreviewLoading(false);
      }
    }
  }, [segmentUses]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadSegments();
    }, 250);

    return () => window.clearTimeout(timeoutId);
  }, [loadSegments]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadRoutes();
    }, 250);

    return () => window.clearTimeout(timeoutId);
  }, [loadRoutes]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadPreview();
    }, 180);

    return () => window.clearTimeout(timeoutId);
  }, [loadPreview]);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) {
      return;
    }

    const map = new MapLibreMap({
      container: mapContainerRef.current,
      style: createMapStyle(),
      center: [134.82, 35.54],
      zoom: 10,
      minZoom: 5,
      maxZoom: 19,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
    });

    map.addControl(
      new NavigationControl({
        showCompass: false,
        showZoom: true,
      }),
      "top-right",
    );

    map.once("load", () => setIsMapLoaded(true));

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;

    if (!map || !isMapLoaded) {
      return;
    }

    map.setLayoutProperty(
      STANDARD_LAYER_ID,
      "visibility",
      baseMapType === "standard"
        ? "visible"
        : "none",
    );
    map.setLayoutProperty(
      PALE_LAYER_ID,
      "visibility",
      baseMapType === "pale"
        ? "visible"
        : "none",
    );
  }, [baseMapType, isMapLoaded]);

  useEffect(() => {
    const map = mapRef.current;

    if (!map || !isMapLoaded) {
      return;
    }

    const routeSource = map.getSource(
      ROUTE_SOURCE_ID,
    ) as GeoJSONSource | undefined;
    const segmentSource = map.getSource(
      SEGMENT_SOURCE_ID,
    ) as GeoJSONSource | undefined;
    const pointSource = map.getSource(
      POINT_SOURCE_ID,
    ) as GeoJSONSource | undefined;
    const junctionSource = map.getSource(
      JUNCTION_SOURCE_ID,
    ) as GeoJSONSource | undefined;

    routeSource?.setData({
      type: "FeatureCollection",
      features:
        displayedPreview &&
        displayedPreview.points.length >= 2
          ? [
              {
                type: "Feature",
                properties: {},
                geometry: {
                  type: "LineString",
                  coordinates: displayedPreview.points.map(
                    (point) => [
                      point.longitude,
                      point.latitude,
                    ],
                  ),
                },
              },
            ]
          : [],
    });

    segmentSource?.setData({
      type: "FeatureCollection",
      features: segmentUses.map(
        (segmentUse, index) => {
          const points = orderedPoints(segmentUse);

          return {
            type: "Feature" as const,
            id: segmentUse.localId,
            properties: {
              index,
              color:
                SEGMENT_COLORS[
                  index % SEGMENT_COLORS.length
                ],
              selected:
                segmentUse.localId === selectedUseId,
            },
            geometry: {
              type: "LineString" as const,
              coordinates: points.map((point) => [
                point.longitude,
                point.latitude,
              ]),
            },
          };
        },
      ),
    });

    pointSource?.setData({
      type: "FeatureCollection",
      features: (displayedPreview?.points ?? []).map(
        (point) => ({
          type: "Feature" as const,
          id: point.sequence,
          properties: {
            pointKind: point.pointKind,
            sequence: point.sequence,
          },
          geometry: {
            type: "Point" as const,
            coordinates: [
              point.longitude,
              point.latitude,
            ],
          },
        }),
      ),
    });

    junctionSource?.setData({
      type: "FeatureCollection",
      features: junctions.flatMap(
        (junction, index) => {
          const points = orderedPoints(
            segmentUses[index],
          );
          const point = points.at(-1);

          if (!point) {
            return [];
          }

          return [
            {
              type: "Feature" as const,
              id: `junction-${index}`,
              properties: {
                state: junction.kind,
                message: junction.message,
              },
              geometry: {
                type: "Point" as const,
                coordinates: [
                  point.longitude,
                  point.latitude,
                ],
              },
            },
          ];
        },
      ),
    });
  }, [
    isMapLoaded,
    displayedPreview,
    junctions,
    segmentUses,
    selectedUseId,
  ]);

  async function addSegment(
    summary: RouteSegmentSummary,
  ): Promise<void> {
    setLoadingSegmentId(summary.id);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch(
        `/api/admin/route-segments/${encodeURIComponent(summary.id)}`,
        {
          cache: "no-store",
        },
      );
      const body = (await response.json()) as
        | { routeSegment: RouteSegmentDetail }
        | { error?: string };

      if (
        !response.ok ||
        !("routeSegment" in body)
      ) {
        throw new Error(
          errorMessage(
            body,
            "経路断片を取得できませんでした",
          ),
        );
      }

      const localId = newLocalId();
      const detail = body.routeSegment;

      setSegmentUses((current) => [
        ...current,
        {
          localId,
          routeSegmentId: detail.id,
          name: detail.name,
          version: detail.version,
          isReversed: false,
          points: detail.points,
        },
      ]);
      setSelectedUseId(localId);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "経路断片を取得できませんでした",
      );
    } finally {
      setLoadingSegmentId(null);
    }
  }

  async function loadRouteDetail(
    summary: RouteSummary,
  ): Promise<void> {
    setLoadingRouteId(summary.id);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch(
        `/api/admin/routes/${encodeURIComponent(summary.id)}`,
        {
          cache: "no-store",
        },
      );
      const body = (await response.json()) as
        | { route: RouteDetail }
        | { error?: string };

      if (!response.ok || !("route" in body)) {
        throw new Error(
          errorMessage(
            body,
            "経路を取得できませんでした",
          ),
        );
      }

      const detail = body.route;

      previewRequestRef.current += 1;
      setIsPreviewLoading(false);
      setActiveRouteId(detail.id);
      setName(detail.name);
      setVersion(String(detail.version));
      setSelectedUseId(null);
      setPreview(null);
      setPreviewError(null);

      if (detail.sourceMode === "POINTS") {
        setIsReadOnlyDetail(true);
        setSegmentUses([]);
        setFixedPreview({
          points: detail.points.map((point) => ({
            sequence: point.sequence,
            pointKind: point.pointKind,
            latitude: point.latitude,
            longitude: point.longitude,
            stopId: point.stopId,
          })),
          segmentUses: [],
          pointCount: detail.points.length,
          stopPointCount: detail.points.filter(
            (point) => point.pointKind === "STOP",
          ).length,
        });
        setNotice(
          `直接入力経路「${detail.name}」の詳細を表示しています`,
        );
      } else {
        const uses = [...detail.segmentUses]
          .sort(
            (left, right) =>
              left.sequence - right.sequence,
          )
          .map((segmentUse) => ({
            localId: newLocalId(),
            routeSegmentId:
              segmentUse.routeSegmentId,
            name: segmentUse.routeSegment.name,
            version:
              segmentUse.routeSegment.version,
            isReversed:
              segmentUse.isReversed,
            points: segmentUse.routeSegment.points,
          }));

        setIsReadOnlyDetail(false);
        setFixedPreview(null);
        setSegmentUses(uses);
        setSelectedUseId(
          uses[0]?.localId ?? null,
        );
        setNotice(
          `経路「${detail.name}」を編集中です`,
        );
      }

      window.scrollTo({
        top: 0,
        behavior: "smooth",
      });
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "経路を取得できませんでした",
      );
    } finally {
      setLoadingRouteId(null);
    }
  }

  async function archiveRoute(
    summary: RouteSummary,
  ): Promise<void> {
    const confirmed = window.confirm(
      `経路「${summary.name}」をアーカイブしますか？`,
    );

    if (!confirmed) {
      return;
    }

    setArchivingRouteId(summary.id);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch(
        `/api/admin/routes/${encodeURIComponent(summary.id)}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            action: "archive",
          }),
        },
      );
      const body = (await response.json()) as {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(
          errorMessage(
            body,
            "経路をアーカイブできませんでした",
          ),
        );
      }

      if (activeRouteId === summary.id) {
        clearEditor();
      }

      setNotice(
        `経路「${summary.name}」をアーカイブしました`,
      );
      await loadRoutes();
    } catch (archiveError) {
      setError(
        archiveError instanceof Error
          ? archiveError.message
          : "経路をアーカイブできませんでした",
      );
    } finally {
      setArchivingRouteId(null);
    }
  }

  function reverseSegment(localId: string): void {
    setSegmentUses((current) =>
      current.map((segmentUse) =>
        segmentUse.localId === localId
          ? {
              ...segmentUse,
              isReversed:
                !segmentUse.isReversed,
            }
          : segmentUse,
      ),
    );
  }

  function moveSegment(
    index: number,
    direction: -1 | 1,
  ): void {
    const nextIndex = index + direction;

    if (
      nextIndex < 0 ||
      nextIndex >= segmentUses.length
    ) {
      return;
    }

    setSegmentUses((current) => {
      const next = [...current];
      [next[index], next[nextIndex]] = [
        next[nextIndex],
        next[index],
      ];
      return next;
    });
  }

  function removeSegment(localId: string): void {
    setSegmentUses((current) =>
      current.filter(
        (segmentUse) =>
          segmentUse.localId !== localId,
      ),
    );

    if (selectedUseId === localId) {
      setSelectedUseId(null);
    }
  }

  function clearEditor(): void {
    previewRequestRef.current += 1;
    setIsPreviewLoading(false);
    setActiveRouteId(null);
    setIsReadOnlyDetail(false);
    setFixedPreview(null);
    setName("");
    setVersion("1");
    setSegmentUses([]);
    setSelectedUseId(null);
    setPreview(null);
    setPreviewError(null);
    setNotice(null);
    setError(null);
  }

  function fitRoute(): void {
    const map = mapRef.current;
    const points =
      displayedPreview?.points ??
      segmentUses.flatMap((segmentUse) =>
        orderedPoints(segmentUse),
      );

    if (!map || points.length === 0) {
      return;
    }

    let minLng = points[0].longitude;
    let maxLng = points[0].longitude;
    let minLat = points[0].latitude;
    let maxLat = points[0].latitude;

    for (const point of points) {
      minLng = Math.min(minLng, point.longitude);
      maxLng = Math.max(maxLng, point.longitude);
      minLat = Math.min(minLat, point.latitude);
      maxLat = Math.max(maxLat, point.latitude);
    }

    if (points.length === 1) {
      map.easeTo({
        center: [minLng, minLat],
        zoom: 16,
      });
      return;
    }

    map.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ] as LngLatBoundsLike,
      {
        padding: 70,
        maxZoom: 17,
        duration: 500,
      },
    );
  }

  async function saveRoute(): Promise<void> {
    setError(null);
    setNotice(null);

    const normalizedName = name.trim();
    const parsedVersion = Number(version);

    if (!normalizedName) {
      setError("経路名を入力してください");
      return;
    }

    if (
      !Number.isInteger(parsedVersion) ||
      parsedVersion < 1
    ) {
      setError(
        "バージョンは1以上の整数で指定してください",
      );
      return;
    }

    if (segmentUses.length < 1) {
      setError("経路断片を1件以上追加してください");
      return;
    }

    if (!preview || previewError) {
      setError(
        previewError ??
          "経路の接続確認が完了していません",
      );
      return;
    }

    setIsSaving(true);

    try {
      const response = await fetch(
        activeRouteId
          ? `/api/admin/routes/${encodeURIComponent(activeRouteId)}`
          : "/api/admin/routes",
        {
          method: activeRouteId ? "PATCH" : "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name: normalizedName,
            version: parsedVersion,
            segmentUses: segmentUses.map(
              (segmentUse) => ({
                routeSegmentId:
                  segmentUse.routeSegmentId,
                isReversed:
                  segmentUse.isReversed,
              }),
            ),
          }),
        },
      );
      const body = (await response.json()) as {
        error?: string;
        route?: {
          id: string;
          name: string;
        };
      };

      if (!response.ok) {
        throw new Error(
          errorMessage(
            body,
            "経路を登録できませんでした",
          ),
        );
      }

      previewRequestRef.current += 1;
      setIsPreviewLoading(false);
      setNotice(
        activeRouteId
          ? `経路「${normalizedName}」を更新しました`
          : `経路「${normalizedName}」を登録しました`,
      );
      setActiveRouteId(null);
      setIsReadOnlyDetail(false);
      setFixedPreview(null);
      setName("");
      setVersion("1");
      setSegmentUses([]);
      setSelectedUseId(null);
      setPreview(null);
      setPreviewError(null);
      await loadRoutes();
      await loadSegments();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "経路を登録できませんでした",
      );
    } finally {
      setIsSaving(false);
    }
  }

  const canSave =
    !isSaving &&
    !isPreviewLoading &&
    segmentUses.length > 0 &&
    preview !== null &&
    previewError === null &&
    !isReadOnlyDetail;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>ADMIN</p>
          <h1>経路エディター</h1>
          <p className={styles.subtitle}>
            経路断片を順方向・逆方向で接続し、
            完成経路を作成します。
          </p>
        </div>

        <div className={styles.headerActions}>
          <span className={styles.userName}>
            {displayName}
          </span>
          <Link
            href="/admin"
            className={styles.secondaryButton}
          >
            管理画面へ戻る
          </Link>
          <Link
            href="/"
            className={styles.secondaryButton}
          >
            地図へ戻る
          </Link>
        </div>
      </header>

      {(notice || error) && (
        <div
          className={
            error
              ? styles.errorNotice
              : styles.successNotice
          }
          role="status"
        >
          {error ?? notice}
        </div>
      )}

      <section className={styles.workspace}>
        <aside className={styles.leftPanel}>
          <section className={styles.panelSection}>
            <div className={styles.sectionHeading}>
              <div>
                <p className={styles.sectionNumber}>01</p>
                <h2>基本情報</h2>
              </div>
              <button
                type="button"
                className={styles.textButton}
                onClick={clearEditor}
              >
                {activeRouteId
                  ? "表示を終了"
                  : "入力をクリア"}
              </button>
            </div>

            {activeRouteId && (
              <div
                className={
                  isReadOnlyDetail
                    ? styles.readOnlyNotice
                    : styles.editorModeNotice
                }
              >
                {isReadOnlyDetail
                  ? "直接入力方式のため詳細表示のみです"
                  : "登録済み経路を編集中です"}
              </div>
            )}

            <label className={styles.field}>
              <span>経路名</span>
              <input
                value={name}
                onChange={(event) =>
                  setName(event.target.value)
                }
                maxLength={200}
                disabled={isReadOnlyDetail}
                placeholder="例：駅前―市役所―車庫"
              />
            </label>

            <label className={styles.field}>
              <span>バージョン</span>
              <input
                type="number"
                min={1}
                step={1}
                value={version}
                disabled={isReadOnlyDetail}
                onChange={(event) =>
                  setVersion(event.target.value)
                }
              />
            </label>
          </section>

          <section className={styles.panelSection}>
            <div className={styles.sectionHeading}>
              <div>
                <p className={styles.sectionNumber}>02</p>
                <h2>経路断片を追加</h2>
              </div>
              <span className={styles.countBadge}>
                {segments.length}
              </span>
            </div>

            <input
              className={styles.searchInput}
              value={segmentQuery}
              onChange={(event) =>
                setSegmentQuery(event.target.value)
              }
              placeholder="経路断片名で検索"
            />

            <div className={styles.segmentCatalog}>
              {isSegmentsLoading ? (
                <p className={styles.emptyState}>
                  読み込み中…
                </p>
              ) : segments.length === 0 ? (
                <p className={styles.emptyState}>
                  該当する経路断片がありません
                </p>
              ) : (
                segments.map((segment) => (
                  <article
                    key={segment.id}
                    className={styles.catalogItem}
                  >
                    <div>
                      <strong>{segment.name}</strong>
                      <span>
                        v{segment.version}・
                        {segment.pointCount}点・
                        使用{segment.useCount}件
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void addSegment(segment)
                      }
                      disabled={
                        loadingSegmentId !== null ||
                        isReadOnlyDetail
                      }
                    >
                      {loadingSegmentId === segment.id
                        ? "読込中"
                        : "追加"}
                    </button>
                  </article>
                ))
              )}
            </div>
          </section>
        </aside>

        <section className={styles.mapPanel}>
          <div className={styles.mapToolbar}>
            <div className={styles.segmentedControl}>
              <button
                type="button"
                className={
                  baseMapType === "pale"
                    ? styles.activeControl
                    : undefined
                }
                onClick={() => setBaseMapType("pale")}
              >
                淡色地図
              </button>
              <button
                type="button"
                className={
                  baseMapType === "standard"
                    ? styles.activeControl
                    : undefined
                }
                onClick={() =>
                  setBaseMapType("standard")
                }
              >
                標準地図
              </button>
            </div>

            <button
              type="button"
              className={styles.secondaryButton}
              onClick={fitRoute}
              disabled={segmentUses.length === 0}
            >
              全体表示
            </button>
          </div>

          <div
            ref={mapContainerRef}
            className={styles.map}
          />

          <div className={styles.mapStatus}>
            {isPreviewLoading ? (
              <span>接続を確認しています…</span>
            ) : previewError ? (
              <span className={styles.invalidStatus}>
                {previewError}
              </span>
            ) : displayedPreview ? (
              <span className={styles.validStatus}>
                {isReadOnlyDetail ? "詳細表示" : "接続正常"}・
                {displayedPreview.pointCount}点・
                停留所{displayedPreview.stopPointCount}点
              </span>
            ) : (
              <span>
                左側から経路断片を追加してください
              </span>
            )}
          </div>
        </section>

        <aside className={styles.rightPanel}>
          <section className={styles.panelSection}>
            <div className={styles.sectionHeading}>
              <div>
                <p className={styles.sectionNumber}>03</p>
                <h2>接続順序</h2>
              </div>
              <span className={styles.countBadge}>
                {segmentUses.length}
              </span>
            </div>

            <div className={styles.useList}>
              {segmentUses.length === 0 ? (
                <p className={styles.emptyState}>
                  {isReadOnlyDetail
                    ? "直接入力経路の点列は地図上で確認できます"
                    : "経路断片を追加してください"}
                </p>
              ) : (
                segmentUses.map(
                  (segmentUse, index) => (
                    <div
                      key={segmentUse.localId}
                      className={styles.useBlock}
                    >
                      {index > 0 && (
                        <div
                          className={`${styles.junctionStatus} ${
                            junctions[index - 1]?.kind ===
                            "connected"
                              ? styles.connectedJunction
                              : styles.invalidJunction
                          }`}
                        >
                          {junctions[index - 1]?.message ??
                            "接続確認中"}
                        </div>
                      )}

                      <article
                        className={`${styles.useItem} ${
                          selectedUseId ===
                          segmentUse.localId
                            ? styles.selectedUseItem
                            : ""
                        }`}
                        onClick={() =>
                          setSelectedUseId(
                            segmentUse.localId,
                          )
                        }
                      >
                        <div className={styles.useSummary}>
                          <span
                            className={styles.sequence}
                            style={{
                              borderColor:
                                SEGMENT_COLORS[
                                  index %
                                    SEGMENT_COLORS.length
                                ],
                            }}
                          >
                            {index + 1}
                          </span>
                          <div>
                            <strong>
                              {segmentUse.name}
                            </strong>
                            <span>
                              v{segmentUse.version}・
                              {segmentUse.isReversed
                                ? "逆方向"
                                : "順方向"}
                            </span>
                          </div>
                        </div>

                        <div className={styles.useActions}>
                          <button
                            type="button"
                            disabled={isReadOnlyDetail}
                            onClick={(event) => {
                              event.stopPropagation();
                              reverseSegment(
                                segmentUse.localId,
                              );
                            }}
                          >
                            反転
                          </button>
                          <button
                            type="button"
                            aria-label="一つ上へ"
                            disabled={
                              isReadOnlyDetail ||
                              index === 0
                            }
                            onClick={(event) => {
                              event.stopPropagation();
                              moveSegment(index, -1);
                            }}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            aria-label="一つ下へ"
                            disabled={
                              isReadOnlyDetail ||
                              index ===
                                segmentUses.length - 1
                            }
                            onClick={(event) => {
                              event.stopPropagation();
                              moveSegment(index, 1);
                            }}
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            aria-label="削除"
                            disabled={isReadOnlyDetail}
                            className={styles.deleteButton}
                            onClick={(event) => {
                              event.stopPropagation();
                              removeSegment(
                                segmentUse.localId,
                              );
                            }}
                          >
                            ×
                          </button>
                        </div>
                      </article>
                    </div>
                  ),
                )
              )}
            </div>

            <button
              type="button"
              className={styles.primaryButton}
              disabled={!canSave}
              onClick={() => void saveRoute()}
            >
              {isSaving
                ? activeRouteId
                  ? "更新しています…"
                  : "登録しています…"
                : activeRouteId
                  ? isReadOnlyDetail
                    ? "直接入力経路は編集できません"
                    : "完成経路を更新"
                  : "完成経路を登録"}
            </button>
          </section>
        </aside>
      </section>

      <section className={styles.listSection}>
        <div className={styles.listHeader}>
          <div>
            <p className={styles.sectionNumber}>04</p>
            <h2>登録済み経路</h2>
          </div>

          <input
            className={styles.searchInput}
            value={routeQuery}
            onChange={(event) =>
              setRouteQuery(event.target.value)
            }
            placeholder="経路名で検索"
          />
        </div>

        <div className={styles.tableWrap}>
          <table>
            <thead>
              <tr>
                <th>名称</th>
                <th>版</th>
                <th>作成方式</th>
                <th>断片数</th>
                <th>点数</th>
                <th>停留所</th>
                <th>更新日時</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {isRoutesLoading ? (
                <tr>
                  <td colSpan={8}>読み込み中…</td>
                </tr>
              ) : routes.length === 0 ? (
                <tr>
                  <td colSpan={8}>
                    該当する経路がありません
                  </td>
                </tr>
              ) : (
                routes.map((route) => (
                  <tr key={route.id}>
                    <td>
                      <strong>{route.name}</strong>
                    </td>
                    <td>{route.version}</td>
                    <td>
                      {route.sourceMode === "SEGMENTS"
                        ? "経路断片"
                        : "直接入力"}
                    </td>
                    <td>{route.segmentUseCount}</td>
                    <td>{route.pointCount}</td>
                    <td>{route.stopPointCount}</td>
                    <td>{formatDate(route.updatedAt)}</td>
                    <td>
                      <div className={styles.tableActions}>
                        <button
                          type="button"
                          className={styles.actionButton}
                          disabled={
                            loadingRouteId !== null ||
                            archivingRouteId !== null
                          }
                          onClick={() =>
                            void loadRouteDetail(route)
                          }
                        >
                          {loadingRouteId === route.id
                            ? "読込中"
                            : route.sourceMode ===
                                "SEGMENTS"
                              ? "編集"
                              : "詳細"}
                        </button>
                        <button
                          type="button"
                          className={styles.archiveButton}
                          disabled={
                            loadingRouteId !== null ||
                            archivingRouteId !== null
                          }
                          onClick={() =>
                            void archiveRoute(route)
                          }
                        >
                          {archivingRouteId === route.id
                            ? "処理中"
                            : "アーカイブ"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
