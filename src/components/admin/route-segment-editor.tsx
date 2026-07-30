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

import styles from "./route-segment-editor.module.css";

type PointKind = "STOP" | "WAYPOINT" | "SHAPE";
type BaseMapType = "standard" | "pale";

type Stop = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
};

type RouteSegmentSummary = {
  id: string;
  name: string;
  version: number;
  pointCount: number;
  stopPointCount: number;
  useCount: number;
  updatedAt: string;
};

type RouteSegmentDetail = {
  id: string;
  name: string;
  version: number;
  isActive: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  useCount: number;
  points: Array<{
    id: string;
    sequence: number;
    pointKind: PointKind;
    latitude: number;
    longitude: number;
    stopId: string | null;
    stop: {
      id: string;
      name: string;
      isActive: boolean;
      archivedAt: string | null;
    } | null;
  }>;
};

type EditorPoint = {
  localId: string;
  pointKind: PointKind;
  latitude: number;
  longitude: number;
  stopId: string | null;
  stopName: string | null;
};

type Props = {
  displayName: string;
};

const STANDARD_SOURCE_ID = "editor-gsi-standard-source";
const PALE_SOURCE_ID = "editor-gsi-pale-source";
const STANDARD_LAYER_ID = "editor-gsi-standard-layer";
const PALE_LAYER_ID = "editor-gsi-pale-layer";
const LINE_SOURCE_ID = "editor-line-source";
const POINT_SOURCE_ID = "editor-point-source";
const LINE_OUTLINE_LAYER_ID = "editor-line-outline-layer";
const LINE_LAYER_ID = "editor-line-layer";
const POINT_LAYER_ID = "editor-point-layer";
const STOP_LAYER_ID = "editor-stop-layer";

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
      [LINE_SOURCE_ID]: {
        type: "geojson",
        data: createEmptyFeatureCollection(),
      },
      [POINT_SOURCE_ID]: {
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
        id: LINE_OUTLINE_LAYER_ID,
        type: "line",
        source: LINE_SOURCE_ID,
        layout: {
          "line-cap": "round",
          "line-join": "round",
        },
        paint: {
          "line-color": "#ffffff",
          "line-width": 9,
        },
      },
      {
        id: LINE_LAYER_ID,
        type: "line",
        source: LINE_SOURCE_ID,
        layout: {
          "line-cap": "round",
          "line-join": "round",
        },
        paint: {
          "line-color": "#d33f3f",
          "line-width": 5,
        },
      },
      {
        id: POINT_LAYER_ID,
        type: "circle",
        source: POINT_SOURCE_ID,
        filter: ["!=", ["get", "pointKind"], "STOP"],
        paint: {
          "circle-radius": 5,
          "circle-color": [
            "match",
            ["get", "pointKind"],
            "WAYPOINT",
            "#e48b20",
            "#2366b1",
          ],
          "circle-stroke-width": 2,
          "circle-stroke-color": "#ffffff",
        },
      },
      {
        id: STOP_LAYER_ID,
        type: "circle",
        source: POINT_SOURCE_ID,
        filter: ["==", ["get", "pointKind"], "STOP"],
        paint: {
          "circle-radius": 7,
          "circle-color": "#ffffff",
          "circle-stroke-width": 4,
          "circle-stroke-color": "#b42f2f",
        },
      },
    ],
  };
}

function newLocalId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function errorMessage(value: unknown, fallback: string): string {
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

export function RouteSegmentEditor({
  displayName,
}: Props) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);

  const [isMapLoaded, setIsMapLoaded] = useState(false);
  const [baseMapType, setBaseMapType] =
    useState<BaseMapType>("pale");
  const [clickPointKind, setClickPointKind] =
    useState<Exclude<PointKind, "STOP">>("SHAPE");
  const clickPointKindRef =
    useRef<Exclude<PointKind, "STOP">>("SHAPE");

  const [name, setName] = useState("");
  const [version, setVersion] = useState("1");
  const [points, setPoints] = useState<EditorPoint[]>([]);
  const [selectedPointId, setSelectedPointId] =
    useState<string | null>(null);

  const [stops, setStops] = useState<Stop[]>([]);
  const [stopQuery, setStopQuery] = useState("");
  const [isStopsLoading, setIsStopsLoading] = useState(true);

  const [segments, setSegments] =
    useState<RouteSegmentSummary[]>([]);
  const [segmentQuery, setSegmentQuery] = useState("");
  const [isSegmentsLoading, setIsSegmentsLoading] =
    useState(true);

  const [editingSegmentId, setEditingSegmentId] =
    useState<string | null>(null);
  const [loadingSegmentId, setLoadingSegmentId] =
    useState<string | null>(null);
  const [archivingSegmentId, setArchivingSegmentId] =
    useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filteredStops = useMemo(() => {
    const query = stopQuery.trim().toLocaleLowerCase();

    if (!query) {
      return stops;
    }

    return stops.filter((stop) =>
      stop.name.toLocaleLowerCase().includes(query),
    );
  }, [stopQuery, stops]);

  const loadStops = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/stops", {
        cache: "no-store",
      });
      const body = (await response.json()) as
        | { stops: Stop[] }
        | { error?: string };

      if (!response.ok || !("stops" in body)) {
        throw new Error(
          errorMessage(body, "停留所を取得できませんでした"),
        );
      }

      setStops(body.stops);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "停留所を取得できませんでした",
      );
    } finally {
      setIsStopsLoading(false);
    }
  }, []);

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
        { cache: "no-store" },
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

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadStops();
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [loadStops]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadSegments();
    }, 250);

    return () => window.clearTimeout(timeoutId);
  }, [loadSegments]);

  useEffect(() => {
    clickPointKindRef.current = clickPointKind;
  }, [clickPointKind]);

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

    map.on("click", (event) => {
      const point: EditorPoint = {
        localId: newLocalId(),
        pointKind: clickPointKindRef.current,
        latitude: event.lngLat.lat,
        longitude: event.lngLat.lng,
        stopId: null,
        stopName: null,
      };

      setPoints((current) => [...current, point]);
      setSelectedPointId(point.localId);
    });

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
      baseMapType === "standard" ? "visible" : "none",
    );
    map.setLayoutProperty(
      PALE_LAYER_ID,
      "visibility",
      baseMapType === "pale" ? "visible" : "none",
    );
  }, [baseMapType, isMapLoaded]);

  useEffect(() => {
    const map = mapRef.current;

    if (!map || !isMapLoaded) {
      return;
    }

    const lineSource = map.getSource(
      LINE_SOURCE_ID,
    ) as GeoJSONSource | undefined;
    const pointSource = map.getSource(
      POINT_SOURCE_ID,
    ) as GeoJSONSource | undefined;

    lineSource?.setData({
      type: "FeatureCollection",
      features:
        points.length >= 2
          ? [
              {
                type: "Feature",
                properties: {},
                geometry: {
                  type: "LineString",
                  coordinates: points.map((point) => [
                    point.longitude,
                    point.latitude,
                  ]),
                },
              },
            ]
          : [],
    });

    pointSource?.setData({
      type: "FeatureCollection",
      features: points.map((point, index) => ({
        type: "Feature",
        id: point.localId,
        properties: {
          pointKind: point.pointKind,
          sequence: index + 1,
          selected: point.localId === selectedPointId,
        },
        geometry: {
          type: "Point",
          coordinates: [
            point.longitude,
            point.latitude,
          ],
        },
      })),
    });
  }, [isMapLoaded, points, selectedPointId]);

  function addStop(stop: Stop): void {
    const point: EditorPoint = {
      localId: newLocalId(),
      pointKind: "STOP",
      latitude: stop.latitude,
      longitude: stop.longitude,
      stopId: stop.id,
      stopName: stop.name,
    };

    setPoints((current) => [...current, point]);
    setSelectedPointId(point.localId);

    const map = mapRef.current;
    map?.easeTo({
      center: [stop.longitude, stop.latitude],
      zoom: Math.max(map.getZoom(), 15),
      duration: 450,
    });
  }

  function movePoint(index: number, direction: -1 | 1): void {
    const nextIndex = index + direction;

    if (nextIndex < 0 || nextIndex >= points.length) {
      return;
    }

    setPoints((current) => {
      const next = [...current];
      [next[index], next[nextIndex]] = [
        next[nextIndex],
        next[index],
      ];
      return next;
    });
  }

  function removePoint(localId: string): void {
    setPoints((current) =>
      current.filter((point) => point.localId !== localId),
    );

    if (selectedPointId === localId) {
      setSelectedPointId(null);
    }
  }

  function clearEditor(): void {
    setEditingSegmentId(null);
    setName("");
    setVersion("1");
    setPoints([]);
    setSelectedPointId(null);
    setNotice(null);
    setError(null);
  }

  function fitPointsOnMap(
    targetPoints: EditorPoint[],
  ): void {
    const map = mapRef.current;

    if (!map || targetPoints.length === 0) {
      return;
    }

    let minLng = targetPoints[0].longitude;
    let maxLng = targetPoints[0].longitude;
    let minLat = targetPoints[0].latitude;
    let maxLat = targetPoints[0].latitude;

    for (const point of targetPoints) {
      minLng = Math.min(minLng, point.longitude);
      maxLng = Math.max(maxLng, point.longitude);
      minLat = Math.min(minLat, point.latitude);
      maxLat = Math.max(maxLat, point.latitude);
    }

    if (targetPoints.length === 1) {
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

  function fitEditorPoints(): void {
    fitPointsOnMap(points);
  }

  async function editSegment(
    segment: RouteSegmentSummary,
  ): Promise<void> {
    if (segment.useCount > 0) {
      setError(
        "使用中の経路断片は直接編集できません。" +
          "新しいバージョンとして登録してください",
      );
      return;
    }

    setLoadingSegmentId(segment.id);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch(
        `/api/admin/route-segments/${segment.id}`,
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
            "経路断片の詳細を取得できませんでした",
          ),
        );
      }

      if (body.routeSegment.useCount > 0) {
        throw new Error(
          "使用中の経路断片は直接編集できません。" +
            "新しいバージョンとして登録してください",
        );
      }

      const nextPoints =
        body.routeSegment.points.map((point) => ({
          localId: newLocalId(),
          pointKind: point.pointKind,
          latitude: point.latitude,
          longitude: point.longitude,
          stopId: point.stopId,
          stopName: point.stop?.name ?? null,
        }));

      setEditingSegmentId(body.routeSegment.id);
      setName(body.routeSegment.name);
      setVersion(String(body.routeSegment.version));
      setPoints(nextPoints);
      setSelectedPointId(null);
      setNotice(
        `経路断片「${body.routeSegment.name}」を編集中です`,
      );

      window.setTimeout(() => {
        fitPointsOnMap(nextPoints);
      }, 0);

      window.scrollTo({
        top: 0,
        behavior: "smooth",
      });
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "経路断片の詳細を取得できませんでした",
      );
    } finally {
      setLoadingSegmentId(null);
    }
  }

  async function archiveSegment(
    segment: RouteSegmentSummary,
  ): Promise<void> {
    const confirmed = window.confirm(
      `経路断片「${segment.name}」` +
        `（版${segment.version}）をアーカイブしますか？`,
    );

    if (!confirmed) {
      return;
    }

    setArchivingSegmentId(segment.id);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch(
        `/api/admin/route-segments/${segment.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            isActive: false,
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
            "経路断片をアーカイブできませんでした",
          ),
        );
      }

      if (editingSegmentId === segment.id) {
        setEditingSegmentId(null);
        setName("");
        setVersion("1");
        setPoints([]);
        setSelectedPointId(null);
      }

      setNotice(
        `経路断片「${segment.name}」をアーカイブしました`,
      );
      await loadSegments();
    } catch (archiveError) {
      setError(
        archiveError instanceof Error
          ? archiveError.message
          : "経路断片をアーカイブできませんでした",
      );
    } finally {
      setArchivingSegmentId(null);
    }
  }

  async function saveSegment(): Promise<void> {
    setError(null);
    setNotice(null);

    const normalizedName = name.trim();
    const parsedVersion = Number(version);

    if (!normalizedName) {
      setError("経路断片名を入力してください");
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

    if (points.length < 2) {
      setError("経路断片点を2点以上登録してください");
      return;
    }

    setIsSaving(true);

    try {
      const isEditing = editingSegmentId !== null;
      const response = await fetch(
        isEditing
          ? `/api/admin/route-segments/${editingSegmentId}`
          : "/api/admin/route-segments",
        {
          method: isEditing ? "PATCH" : "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name: normalizedName,
            version: parsedVersion,
            points: points.map((point) => ({
              pointKind: point.pointKind,
              latitude: point.latitude,
              longitude: point.longitude,
              stopId: point.stopId,
            })),
          }),
        },
      );

      const body = (await response.json()) as {
        error?: string;
        routeSegment?: {
          id: string;
          name: string;
        };
      };

      if (!response.ok) {
        throw new Error(
          errorMessage(body, "経路断片を登録できませんでした"),
        );
      }

      setNotice(
        `経路断片「${normalizedName}」を` +
          `${editingSegmentId ? "更新" : "登録"}しました`,
      );
      setEditingSegmentId(null);
      setName("");
      setVersion("1");
      setPoints([]);
      setSelectedPointId(null);
      await loadSegments();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "経路断片を登録できませんでした",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>ADMIN</p>
          <h1>経路断片エディター</h1>
          <p className={styles.subtitle}>
            停留所と道路形状点を順番に配置して、
            再利用可能な経路断片を作成します。
          </p>
        </div>

        <div className={styles.headerActions}>
          <span className={styles.userName}>
            {displayName}
          </span>
          <Link href="/admin" className={styles.secondaryButton}>
            管理画面へ戻る
          </Link>
          <Link href="/" className={styles.secondaryButton}>
            地図へ戻る
          </Link>
        </div>
      </header>

      {(notice || error) && (
        <div
          className={
            error ? styles.errorNotice : styles.successNotice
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
              <div className={styles.editorStatus}>
                {editingSegmentId && (
                  <span className={styles.editingBadge}>
                    編集中
                  </span>
                )}
                <button
                  type="button"
                  className={styles.textButton}
                  onClick={clearEditor}
                >
                  {editingSegmentId
                    ? "編集を中止"
                    : "入力をクリア"}
                </button>
              </div>
            </div>

            <label className={styles.field}>
              <span>経路断片名</span>
              <input
                value={name}
                onChange={(event) =>
                  setName(event.target.value)
                }
                maxLength={200}
                placeholder="例：駅前交差点―市役所前"
              />
            </label>

            <label className={styles.field}>
              <span>バージョン</span>
              <input
                type="number"
                min={1}
                step={1}
                value={version}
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
                <h2>停留所を追加</h2>
              </div>
              <span className={styles.countBadge}>
                {filteredStops.length}
              </span>
            </div>

            <input
              className={styles.searchInput}
              value={stopQuery}
              onChange={(event) =>
                setStopQuery(event.target.value)
              }
              placeholder="停留所名で検索"
            />

            <div className={styles.stopList}>
              {isStopsLoading ? (
                <p className={styles.emptyState}>
                  読み込み中…
                </p>
              ) : filteredStops.length === 0 ? (
                <p className={styles.emptyState}>
                  該当する停留所がありません
                </p>
              ) : (
                filteredStops.map((stop) => (
                  <button
                    key={stop.id}
                    type="button"
                    className={styles.stopItem}
                    onClick={() => addStop(stop)}
                  >
                    <strong>{stop.name}</strong>
                    <span>
                      {stop.latitude.toFixed(5)},{" "}
                      {stop.longitude.toFixed(5)}
                    </span>
                  </button>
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

            <div className={styles.segmentedControl}>
              <button
                type="button"
                className={
                  clickPointKind === "SHAPE"
                    ? styles.activeControl
                    : undefined
                }
                onClick={() =>
                  setClickPointKind("SHAPE")
                }
              >
                形状点
              </button>
              <button
                type="button"
                className={
                  clickPointKind === "WAYPOINT"
                    ? styles.activeControl
                    : undefined
                }
                onClick={() =>
                  setClickPointKind("WAYPOINT")
                }
              >
                経由点
              </button>
            </div>

            <button
              type="button"
              className={styles.secondaryButton}
              onClick={fitEditorPoints}
              disabled={points.length === 0}
            >
              全体表示
            </button>
          </div>

          <div ref={mapContainerRef} className={styles.map} />

          <div className={styles.mapHint}>
            地図をクリックすると
            <strong>
              {clickPointKind === "SHAPE"
                ? "形状点"
                : "経由点"}
            </strong>
            を末尾へ追加します。停留所は左側から追加します。
          </div>
        </section>

        <aside className={styles.rightPanel}>
          <section className={styles.panelSection}>
            <div className={styles.sectionHeading}>
              <div>
                <p className={styles.sectionNumber}>03</p>
                <h2>点の順序</h2>
              </div>
              <span className={styles.countBadge}>
                {points.length}
              </span>
            </div>

            <div className={styles.pointList}>
              {points.length === 0 ? (
                <p className={styles.emptyState}>
                  停留所または地図上の点を追加してください
                </p>
              ) : (
                points.map((point, index) => (
                  <article
                    key={point.localId}
                    className={`${styles.pointItem} ${
                      selectedPointId === point.localId
                        ? styles.selectedPointItem
                        : ""
                    }`}
                    onClick={() =>
                      setSelectedPointId(point.localId)
                    }
                  >
                    <div className={styles.pointSummary}>
                      <span className={styles.sequence}>
                        {index + 1}
                      </span>
                      <div>
                        <strong>
                          {point.pointKind === "STOP"
                            ? point.stopName
                            : point.pointKind === "WAYPOINT"
                              ? "経由点"
                              : "形状点"}
                        </strong>
                        <span>
                          {point.latitude.toFixed(6)},{" "}
                          {point.longitude.toFixed(6)}
                        </span>
                      </div>
                    </div>

                    <div className={styles.pointActions}>
                      <button
                        type="button"
                        aria-label="一つ上へ"
                        disabled={index === 0}
                        onClick={(event) => {
                          event.stopPropagation();
                          movePoint(index, -1);
                        }}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        aria-label="一つ下へ"
                        disabled={index === points.length - 1}
                        onClick={(event) => {
                          event.stopPropagation();
                          movePoint(index, 1);
                        }}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        aria-label="削除"
                        className={styles.deleteButton}
                        onClick={(event) => {
                          event.stopPropagation();
                          removePoint(point.localId);
                        }}
                      >
                        ×
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>

            <button
              type="button"
              className={styles.primaryButton}
              disabled={isSaving || points.length < 2}
              onClick={() => void saveSegment()}
            >
              {isSaving
                ? editingSegmentId
                  ? "更新しています…"
                  : "登録しています…"
                : editingSegmentId
                  ? "経路断片を更新"
                  : "経路断片を登録"}
            </button>
          </section>
        </aside>
      </section>

      <section className={styles.listSection}>
        <div className={styles.listHeader}>
          <div>
            <p className={styles.sectionNumber}>04</p>
            <h2>登録済み経路断片</h2>
          </div>

          <input
            className={styles.searchInput}
            value={segmentQuery}
            onChange={(event) =>
              setSegmentQuery(event.target.value)
            }
            placeholder="経路断片名で検索"
          />
        </div>

        <p className={styles.listNote}>
          使用経路が1件以上ある断片は、既存経路との
          整合性を維持するため直接編集できません。
          修正する場合は新しいバージョンとして登録します。
        </p>

        <div className={styles.tableWrap}>
          <table>
            <thead>
              <tr>
                <th>名称</th>
                <th>版</th>
                <th>点数</th>
                <th>停留所</th>
                <th>使用経路</th>
                <th>更新日時</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {isSegmentsLoading ? (
                <tr>
                  <td colSpan={7}>読み込み中…</td>
                </tr>
              ) : segments.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    該当する経路断片がありません
                  </td>
                </tr>
              ) : (
                segments.map((segment) => (
                  <tr key={segment.id}>
                    <td>
                      <strong>{segment.name}</strong>
                    </td>
                    <td>{segment.version}</td>
                    <td>{segment.pointCount}</td>
                    <td>{segment.stopPointCount}</td>
                    <td>{segment.useCount}</td>
                    <td>
                      {new Intl.DateTimeFormat("ja-JP", {
                        dateStyle: "medium",
                        timeStyle: "short",
                        timeZone: "Asia/Tokyo",
                      }).format(new Date(segment.updatedAt))}
                    </td>
                    <td>
                      <div className={styles.tableActions}>
                        <button
                          type="button"
                          className={styles.smallButton}
                          disabled={
                            segment.useCount > 0 ||
                            loadingSegmentId !== null ||
                            archivingSegmentId !== null ||
                            isSaving
                          }
                          title={
                            segment.useCount > 0
                              ? "使用中のため直接編集できません"
                              : undefined
                          }
                          onClick={() =>
                            void editSegment(segment)
                          }
                        >
                          {loadingSegmentId === segment.id
                            ? "読込中…"
                            : "編集"}
                        </button>
                        <button
                          type="button"
                          className={`${styles.smallButton} ${styles.dangerButton}`}
                          disabled={
                            archivingSegmentId !== null ||
                            loadingSegmentId !== null ||
                            isSaving
                          }
                          onClick={() =>
                            void archiveSegment(segment)
                          }
                        >
                          {archivingSegmentId === segment.id
                            ? "処理中…"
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
