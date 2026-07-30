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
  type MapMouseEvent,
  type StyleSpecification,
} from "maplibre-gl";

import styles from "./stop-editor.module.css";

type BaseMapType = "standard" | "pale";

type StopSummary = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  isActive: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  routePointCount: number;
  routeSegmentPointCount: number;
  useCount: number;
};

type Props = {
  displayName: string;
};

const STANDARD_SOURCE_ID = "stop-editor-gsi-standard-source";
const PALE_SOURCE_ID = "stop-editor-gsi-pale-source";
const STANDARD_LAYER_ID = "stop-editor-gsi-standard-layer";
const PALE_LAYER_ID = "stop-editor-gsi-pale-layer";
const STOP_SOURCE_ID = "stop-editor-stop-source";
const STOP_LAYER_ID = "stop-editor-stop-layer";
const SELECTED_STOP_LAYER_ID = "stop-editor-selected-stop-layer";
const DRAFT_SOURCE_ID = "stop-editor-draft-source";
const DRAFT_LAYER_ID = "stop-editor-draft-layer";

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
      [STOP_SOURCE_ID]: {
        type: "geojson",
        data: createEmptyFeatureCollection(),
      },
      [DRAFT_SOURCE_ID]: {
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
        id: STOP_LAYER_ID,
        type: "circle",
        source: STOP_SOURCE_ID,
        paint: {
          "circle-radius": 6,
          "circle-color": "#ffffff",
          "circle-stroke-width": 3,
          "circle-stroke-color": "#346f9f",
        },
      },
      {
        id: SELECTED_STOP_LAYER_ID,
        type: "circle",
        source: STOP_SOURCE_ID,
        filter: ["==", ["get", "selected"], true],
        paint: {
          "circle-radius": 10,
          "circle-color": "#ffffff",
          "circle-opacity": 0.25,
          "circle-stroke-width": 4,
          "circle-stroke-color": "#b8322c",
        },
      },
      {
        id: DRAFT_LAYER_ID,
        type: "circle",
        source: DRAFT_SOURCE_ID,
        paint: {
          "circle-radius": 8,
          "circle-color": "#b8322c",
          "circle-stroke-width": 3,
          "circle-stroke-color": "#ffffff",
        },
      },
    ],
  };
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

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("ja-JP", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Tokyo",
  }).format(new Date(value));
}

function parseCoordinate(value: string): number | null {
  if (value.trim() === "") {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function StopEditor({ displayName }: Props) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const coordinateEditableRef = useRef(true);

  const [isMapLoaded, setIsMapLoaded] = useState(false);
  const [baseMapType, setBaseMapType] =
    useState<BaseMapType>("pale");

  const [stops, setStops] = useState<StopSummary[]>([]);
  const [query, setQuery] = useState("");
  const [isStopsLoading, setIsStopsLoading] = useState(true);

  const [name, setName] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [editingStop, setEditingStop] =
    useState<StopSummary | null>(null);

  const [isDetailLoading, setIsDetailLoading] =
    useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [archivingStopId, setArchivingStopId] =
    useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const coordinatesLocked =
    editingStop !== null && editingStop.useCount > 0;

  const parsedLatitude = useMemo(
    () => parseCoordinate(latitude),
    [latitude],
  );
  const parsedLongitude = useMemo(
    () => parseCoordinate(longitude),
    [longitude],
  );

  const hasValidCoordinates =
    parsedLatitude !== null &&
    parsedLatitude >= -90 &&
    parsedLatitude <= 90 &&
    parsedLongitude !== null &&
    parsedLongitude >= -180 &&
    parsedLongitude <= 180;

  useEffect(() => {
    coordinateEditableRef.current = !coordinatesLocked;
  }, [coordinatesLocked]);

  const loadStops = useCallback(async () => {
    setIsStopsLoading(true);

    try {
      const params = new URLSearchParams();
      const normalizedQuery = query.trim();

      if (normalizedQuery) {
        params.set("q", normalizedQuery);
      }

      const suffix = params.size > 0 ? `?${params}` : "";
      const response = await fetch(`/api/admin/stops${suffix}`, {
        cache: "no-store",
      });
      const body = (await response.json()) as
        | { stops: StopSummary[] }
        | { error?: string };

      if (!response.ok || !("stops" in body)) {
        throw new Error(
          errorMessage(body, "停留所一覧を取得できませんでした"),
        );
      }

      setStops(body.stops);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "停留所一覧を取得できませんでした",
      );
    } finally {
      setIsStopsLoading(false);
    }
  }, [query]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadStops();
    }, 250);

    return () => window.clearTimeout(timeoutId);
  }, [loadStops]);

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

    const handleClick = (event: MapMouseEvent) => {
      if (!coordinateEditableRef.current) {
        return;
      }

      setLatitude(event.lngLat.lat.toFixed(7));
      setLongitude(event.lngLat.lng.toFixed(7));
      setNotice(null);
      setError(null);
    };

    map.on("click", handleClick);
    map.once("load", () => setIsMapLoaded(true));
    mapRef.current = map;

    return () => {
      map.off("click", handleClick);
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

    const stopSource = map.getSource(STOP_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    const draftSource = map.getSource(DRAFT_SOURCE_ID) as
      | GeoJSONSource
      | undefined;

    stopSource?.setData({
      type: "FeatureCollection",
      features: stops.map((stop) => ({
        type: "Feature" as const,
        id: stop.id,
        properties: {
          name: stop.name,
          selected: stop.id === editingStop?.id,
          useCount: stop.useCount,
        },
        geometry: {
          type: "Point" as const,
          coordinates: [stop.longitude, stop.latitude],
        },
      })),
    });

    draftSource?.setData({
      type: "FeatureCollection",
      features:
        parsedLatitude !== null && parsedLongitude !== null
          ? [
              {
                type: "Feature" as const,
                properties: {},
                geometry: {
                  type: "Point" as const,
                  coordinates: [parsedLongitude, parsedLatitude],
                },
              },
            ]
          : [],
    });
  }, [
    editingStop?.id,
    hasValidCoordinates,
    isMapLoaded,
    parsedLatitude,
    parsedLongitude,
    stops,
  ]);

  function resetEditor(options: { preserveNotice?: boolean } = {}) {
    setName("");
    setLatitude("");
    setLongitude("");
    setEditingStop(null);
    setError(null);

    if (!options.preserveNotice) {
      setNotice(null);
    }
  }

  async function startEdit(stop: StopSummary): Promise<void> {
    setIsDetailLoading(true);
    setNotice(null);
    setError(null);

    try {
      const response = await fetch(
        `/api/admin/stops/${encodeURIComponent(stop.id)}`,
        { cache: "no-store" },
      );
      const body = (await response.json()) as
        | { stop: StopSummary }
        | { error?: string };

      if (!response.ok || !("stop" in body)) {
        throw new Error(
          errorMessage(body, "停留所を取得できませんでした"),
        );
      }

      const detail = body.stop;
      setEditingStop(detail);
      setName(detail.name);
      setLatitude(detail.latitude.toFixed(7));
      setLongitude(detail.longitude.toFixed(7));

      const map = mapRef.current;
      map?.easeTo({
        center: [detail.longitude, detail.latitude],
        zoom: Math.max(map.getZoom(), 16),
        duration: 450,
      });

      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "停留所を取得できませんでした",
      );
    } finally {
      setIsDetailLoading(false);
    }
  }

  function fitStops(): void {
    const map = mapRef.current;

    if (!map || stops.length === 0) {
      return;
    }

    let minLng = stops[0].longitude;
    let maxLng = stops[0].longitude;
    let minLat = stops[0].latitude;
    let maxLat = stops[0].latitude;

    for (const stop of stops) {
      minLng = Math.min(minLng, stop.longitude);
      maxLng = Math.max(maxLng, stop.longitude);
      minLat = Math.min(minLat, stop.latitude);
      maxLat = Math.max(maxLat, stop.latitude);
    }

    if (stops.length === 1) {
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

  async function saveStop(): Promise<void> {
    setNotice(null);
    setError(null);

    const normalizedName = name.trim();

    if (!normalizedName) {
      setError("停留所名を入力してください");
      return;
    }

    if (!hasValidCoordinates) {
      setError("有効な緯度と経度を指定してください");
      return;
    }

    setIsSaving(true);

    try {
      const currentEditingStop = editingStop;
      const isEditing = currentEditingStop !== null;
      const response = await fetch(
        currentEditingStop
          ? `/api/admin/stops/${encodeURIComponent(currentEditingStop.id)}`
          : "/api/admin/stops",
        {
          method: currentEditingStop ? "PATCH" : "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(
            coordinatesLocked
              ? { name: normalizedName }
              : {
                  name: normalizedName,
                  latitude: parsedLatitude,
                  longitude: parsedLongitude,
                },
          ),
        },
      );
      const body = (await response.json()) as {
        error?: string;
        stop?: StopSummary;
      };

      if (!response.ok) {
        throw new Error(
          errorMessage(
            body,
            isEditing
              ? "停留所を更新できませんでした"
              : "停留所を登録できませんでした",
          ),
        );
      }

      setNotice(
        `停留所「${normalizedName}」を${
          isEditing ? "更新" : "登録"
        }しました`,
      );
      resetEditor({ preserveNotice: true });
      await loadStops();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "停留所を保存できませんでした",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function archiveStop(stop: StopSummary): Promise<void> {
    if (stop.useCount > 0) {
      setError(
        "使用中の停留所はアーカイブできません。参照している経路点を先に整理してください。",
      );
      return;
    }

    const confirmed = window.confirm(
      `停留所「${stop.name}」をアーカイブしますか？`,
    );

    if (!confirmed) {
      return;
    }

    setArchivingStopId(stop.id);
    setNotice(null);
    setError(null);

    try {
      const response = await fetch(
        `/api/admin/stops/${encodeURIComponent(stop.id)}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ isActive: false }),
        },
      );
      const body = (await response.json()) as {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(
          errorMessage(body, "停留所をアーカイブできませんでした"),
        );
      }

      if (editingStop?.id === stop.id) {
        resetEditor({ preserveNotice: true });
      }

      setNotice(`停留所「${stop.name}」をアーカイブしました`);
      await loadStops();
    } catch (archiveError) {
      setError(
        archiveError instanceof Error
          ? archiveError.message
          : "停留所をアーカイブできませんでした",
      );
    } finally {
      setArchivingStopId(null);
    }
  }

  const canSave =
    !isSaving &&
    !isDetailLoading &&
    name.trim() !== "" &&
    hasValidCoordinates;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>ADMIN</p>
          <h1>停留所マスター</h1>
          <p className={styles.subtitle}>
            地図上で停留所の位置を指定し、名称と座標を管理します。
          </p>
        </div>

        <div className={styles.headerActions}>
          <span className={styles.userName}>{displayName}</span>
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
        <aside className={styles.editorPanel}>
          <section className={styles.panelSection}>
            <div className={styles.sectionHeading}>
              <div>
                <p className={styles.sectionNumber}>01</p>
                <h2>{editingStop ? "停留所を編集" : "停留所を登録"}</h2>
              </div>

              <div className={styles.editorStatus}>
                {editingStop && (
                  <span className={styles.editingBadge}>編集中</span>
                )}
                <button
                  type="button"
                  className={styles.textButton}
                  onClick={() => resetEditor()}
                >
                  {editingStop ? "編集を中止" : "入力をクリア"}
                </button>
              </div>
            </div>

            <label className={styles.field}>
              <span>停留所名</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={200}
                placeholder="例：駅前"
              />
            </label>

            <div className={styles.coordinateGrid}>
              <label className={styles.field}>
                <span>緯度</span>
                <input
                  type="number"
                  min={-90}
                  max={90}
                  step="0.0000001"
                  value={latitude}
                  disabled={coordinatesLocked}
                  onChange={(event) =>
                    setLatitude(event.target.value)
                  }
                  placeholder="35.0000000"
                />
              </label>

              <label className={styles.field}>
                <span>経度</span>
                <input
                  type="number"
                  min={-180}
                  max={180}
                  step="0.0000001"
                  value={longitude}
                  disabled={coordinatesLocked}
                  onChange={(event) =>
                    setLongitude(event.target.value)
                  }
                  placeholder="135.0000000"
                />
              </label>
            </div>

            <p className={styles.coordinateHelp}>
              {coordinatesLocked
                ? "この停留所は経路で使用中のため、座標は変更できません。名称だけ変更できます。"
                : "地図をクリックすると、緯度と経度を7桁精度で入力できます。"}
            </p>

            {editingStop && (
              <div className={styles.usageSummary}>
                <strong>使用状況</strong>
                <span>
                  完成経路 {editingStop.routePointCount}点・経路断片 {editingStop.routeSegmentPointCount}点
                </span>
              </div>
            )}

            <button
              type="button"
              className={styles.primaryButton}
              disabled={!canSave}
              onClick={() => void saveStop()}
            >
              {isSaving
                ? editingStop
                  ? "更新しています…"
                  : "登録しています…"
                : editingStop
                  ? "停留所を更新"
                  : "停留所を登録"}
            </button>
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
                onClick={() => setBaseMapType("standard")}
              >
                標準地図
              </button>
            </div>

            <button
              type="button"
              className={styles.secondaryButton}
              disabled={stops.length === 0}
              onClick={fitStops}
            >
              全停留所を表示
            </button>
          </div>

          <div ref={mapContainerRef} className={styles.map} />

          <div className={styles.mapStatus}>
            {coordinatesLocked ? (
              <span className={styles.lockedStatus}>
                使用中停留所：座標編集をロックしています
              </span>
            ) : hasValidCoordinates ? (
              <span className={styles.validStatus}>
                緯度 {parsedLatitude?.toFixed(7)}・経度 {parsedLongitude?.toFixed(7)}
              </span>
            ) : (
              <span>地図をクリックして停留所位置を指定してください</span>
            )}
          </div>
        </section>
      </section>

      <section className={styles.listSection}>
        <div className={styles.listHeader}>
          <div>
            <p className={styles.sectionNumber}>02</p>
            <h2>登録済み停留所</h2>
          </div>

          <div className={styles.listControls}>
            <span className={styles.countBadge}>{stops.length}</span>
            <input
              className={styles.searchInput}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="停留所名で検索"
            />
          </div>
        </div>

        <p className={styles.listNote}>
          経路で使用中の停留所は名称のみ編集できます。座標変更とアーカイブは、参照している経路点を整理してから実行してください。
        </p>

        <div className={styles.tableWrap}>
          <table>
            <thead>
              <tr>
                <th>停留所名</th>
                <th>緯度</th>
                <th>経度</th>
                <th>完成経路</th>
                <th>経路断片</th>
                <th>更新日時</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {isStopsLoading ? (
                <tr>
                  <td colSpan={7}>読み込み中…</td>
                </tr>
              ) : stops.length === 0 ? (
                <tr>
                  <td colSpan={7}>該当する停留所がありません</td>
                </tr>
              ) : (
                stops.map((stop) => (
                  <tr key={stop.id}>
                    <td>
                      <strong>{stop.name}</strong>
                      {stop.useCount > 0 && (
                        <span className={styles.inUseBadge}>使用中</span>
                      )}
                    </td>
                    <td>{stop.latitude.toFixed(7)}</td>
                    <td>{stop.longitude.toFixed(7)}</td>
                    <td>{stop.routePointCount}</td>
                    <td>{stop.routeSegmentPointCount}</td>
                    <td>{formatDate(stop.updatedAt)}</td>
                    <td>
                      <div className={styles.tableActions}>
                        <button
                          type="button"
                          className={styles.smallButton}
                          disabled={isDetailLoading}
                          onClick={() => void startEdit(stop)}
                        >
                          編集
                        </button>
                        <button
                          type="button"
                          className={styles.dangerButton}
                          disabled={
                            stop.useCount > 0 ||
                            archivingStopId !== null
                          }
                          title={
                            stop.useCount > 0
                              ? "使用中の停留所はアーカイブできません"
                              : undefined
                          }
                          onClick={() => void archiveStop(stop)}
                        >
                          {archivingStopId === stop.id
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
