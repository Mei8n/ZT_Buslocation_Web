"use client";

// @refresh reset

import { useEffect, useRef, useState } from "react";
import {
  Map as MapLibreMap,
  NavigationControl,
  type GeoJSONSource,
  type LngLatBoundsLike,
  type StyleSpecification,
} from "maplibre-gl";

import styles from "./gsi-map.module.css";

type BaseMapType = "standard" | "pale";

type RouteLineFeatureCollection = {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    id: string;
    properties: {
      routeId: string;
      name: string;
      version: number;
      color: string;
      pointCount: number;
    };
    geometry: {
      type: "LineString";
      coordinates: Array<[number, number]>;
    };
  }>;
};

type StopPointFeatureCollection = {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    id: string;
    properties: {
      stopId: string;
      name: string;
      isEndpoint: boolean;
    };
    geometry: {
      type: "Point";
      coordinates: [number, number];
    };
  }>;
};

type RouteMapResponse = {
  routeLines: RouteLineFeatureCollection;
  stopPoints: StopPointFeatureCollection;

  bounds: [
    [number, number],
    [number, number],
  ] | null;

  summary: {
    routeCount: number;
    stopCount: number;
  };
};

const STANDARD_SOURCE_ID =
  "gsi-standard-source";

const PALE_SOURCE_ID =
  "gsi-pale-source";

const STANDARD_LAYER_ID =
  "gsi-standard-layer";

const PALE_LAYER_ID =
  "gsi-pale-layer";

const ROUTE_SOURCE_ID =
  "bus-route-source";

const STOP_SOURCE_ID =
  "bus-stop-source";

const ROUTE_OUTLINE_LAYER_ID =
  "bus-route-outline-layer";

const ROUTE_LINE_LAYER_ID =
  "bus-route-line-layer";

const STOP_LAYER_ID =
  "bus-stop-layer";

const ENDPOINT_LAYER_ID =
  "bus-route-endpoint-layer";

const ROUTE_LAYER_IDS = [
  ROUTE_OUTLINE_LAYER_ID,
  ROUTE_LINE_LAYER_ID,
  STOP_LAYER_ID,
  ENDPOINT_LAYER_ID,
] as const;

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

      /*
       * 最初から空のGeoJSONソースを登録する。
       * API取得後はsetData()だけ実行する。
       */
      [ROUTE_SOURCE_ID]: {
        type: "geojson",
        data: createEmptyFeatureCollection(),
      },

      [STOP_SOURCE_ID]: {
        type: "geojson",
        data: createEmptyFeatureCollection(),
      },
    },

    layers: [
      {
        id: STANDARD_LAYER_ID,
        type: "raster",
        source: STANDARD_SOURCE_ID,
        minzoom: 5,
        maxzoom: 19,

        layout: {
          visibility: "none",
        },

        paint: {
          "raster-opacity": 1,
        },
      },

      {
        id: PALE_LAYER_ID,
        type: "raster",
        source: PALE_SOURCE_ID,
        minzoom: 5,
        maxzoom: 19,

        layout: {
          visibility: "visible",
        },

        paint: {
          "raster-opacity": 0.76,
          "raster-brightness-min": 0.08,
          "raster-brightness-max": 1,
          "raster-contrast": -0.08,
          "raster-saturation": -0.12,
        },
      },

      /*
       * 経路線の白い縁取り
       */
      {
        id: ROUTE_OUTLINE_LAYER_ID,
        type: "line",
        source: ROUTE_SOURCE_ID,

        layout: {
          visibility: "visible",
          "line-cap": "round",
          "line-join": "round",
        },

        paint: {
          "line-color": "#ffffff",
          "line-width": 9,
          "line-opacity": 1,
        },
      },

      /*
       * 経路本体
       */
      {
        id: ROUTE_LINE_LAYER_ID,
        type: "line",
        source: ROUTE_SOURCE_ID,

        layout: {
          visibility: "visible",
          "line-cap": "round",
          "line-join": "round",
        },

        paint: {
          "line-color": [
            "coalesce",
            ["get", "color"],
            "#d33f3f",
          ],
          "line-width": 6,
          "line-opacity": 1,
        },
      },

      /*
       * 全停留所
       */
      {
        id: STOP_LAYER_ID,
        type: "circle",
        source: STOP_SOURCE_ID,

        layout: {
          visibility: "visible",
        },

        paint: {
          "circle-radius": 6,
          "circle-color": "#ffffff",
          "circle-opacity": 1,
          "circle-stroke-width": 3,
          "circle-stroke-color": "#235a8a",
          "circle-stroke-opacity": 1,
        },
      },

      /*
       * 始点・終点
       */
      {
        id: ENDPOINT_LAYER_ID,
        type: "circle",
        source: STOP_SOURCE_ID,

        filter: [
          "==",
          ["get", "isEndpoint"],
          true,
        ],

        layout: {
          visibility: "visible",
        },

        paint: {
          "circle-radius": 8,
          "circle-color": "#ffffff",
          "circle-opacity": 1,
          "circle-stroke-width": 4,
          "circle-stroke-color": "#b42f2f",
          "circle-stroke-opacity": 1,
        },
      },
    ],
  };
}

function setRouteVisibility(
  map: MapLibreMap,
  visible: boolean,
): void {
  const visibility = visible
    ? "visible"
    : "none";

  for (const layerId of ROUTE_LAYER_IDS) {
    if (!map.getLayer(layerId)) {
      continue;
    }

    map.setLayoutProperty(
      layerId,
      "visibility",
      visibility,
    );
  }
}

function fitRouteBounds(
  map: MapLibreMap,
  bounds: RouteMapResponse["bounds"],
): void {
  if (!bounds) {
    return;
  }

  map.fitBounds(
    bounds as LngLatBoundsLike,
    {
      padding: {
        top: 90,
        right: 50,
        bottom: 50,
        left: 50,
      },

      maxZoom: 16,
      duration: 700,
    },
  );
}

export function GsiMap() {
  const mapContainerRef =
    useRef<HTMLDivElement | null>(null);

  const mapRef =
    useRef<MapLibreMap | null>(null);

  const hasInitiallyFittedRoutesRef =
    useRef(false);

  const [baseMapType, setBaseMapType] =
    useState<BaseMapType>("pale");

  const [isMapLoaded, setIsMapLoaded] =
    useState(false);

  const [isRouteVisible, setIsRouteVisible] =
    useState(true);

  const [isRouteLoading, setIsRouteLoading] =
    useState(true);

  const [routeError, setRouteError] =
    useState<string | null>(null);

  const [routeBounds, setRouteBounds] =
    useState<RouteMapResponse["bounds"]>(null);

  const [routeSummary, setRouteSummary] =
    useState({
      routeCount: 0,
      stopCount: 0,
    });

  /**
   * MapLibre本体を初期化する。
   */
  useEffect(() => {
    if (
      !mapContainerRef.current ||
      mapRef.current
    ) {
      return;
    }

    const map = new MapLibreMap({
      container: mapContainerRef.current,
      style: createMapStyle(),

      center: [134.82, 35.54],
      zoom: 9,

      minZoom: 5,
      maxZoom: 19,

      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
    });

    map.on("error", (event) => {
      console.error(
        "[MapLibre error]",
        event.error,
      );
    });

    map.addControl(
      new NavigationControl({
        showCompass: false,
        showZoom: true,
      }),
      "top-right",
    );

    map.once("load", () => {
      setIsMapLoaded(true);
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  /**
   * 背景地図を切り替える。
   */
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

  /**
   * 経路データをAPIから取得する。
   *
   * ソースとレイヤーはcreateMapStyle()で
   * 既に登録済みなので、ここではsetData()だけ行う。
   */
  useEffect(() => {
    const map = mapRef.current;

    if (!map || !isMapLoaded) {
      return;
    }

    let isActive = true;

    const abortController =
      new AbortController();

    setIsRouteLoading(true);
    setRouteError(null);

    async function loadRoutes(
      loadedMap: MapLibreMap,
    ): Promise<void> {
      try {
        const response = await fetch(
          "/api/map/routes",
          {
            cache: "no-store",
            signal: abortController.signal,
          },
        );

        const responseBody =
          (await response.json()) as
            | RouteMapResponse
            | {
                error?: string;
              };

        if (!response.ok) {
          const message =
            "error" in responseBody
              ? responseBody.error
              : null;

          throw new Error(
            message ||
              "経路情報を取得できませんでした",
          );
        }

        if (!isActive) {
          return;
        }

        const routeData =
          responseBody as RouteMapResponse;

        const routeSource =
          loadedMap.getSource(
            ROUTE_SOURCE_ID,
          );

        const stopSource =
          loadedMap.getSource(
            STOP_SOURCE_ID,
          );

        if (!routeSource) {
          throw new Error(
            "経路GeoJSONソースが登録されていません",
          );
        }

        if (!stopSource) {
          throw new Error(
            "停留所GeoJSONソースが登録されていません",
          );
        }

        (
          routeSource as GeoJSONSource
        ).setData(routeData.routeLines);

        (
          stopSource as GeoJSONSource
        ).setData(routeData.stopPoints);

        /*
         * 念のためレイヤーを前面へ移動する。
         */
        for (const layerId of ROUTE_LAYER_IDS) {
          if (loadedMap.getLayer(layerId)) {
            loadedMap.moveLayer(layerId);
          }
        }

        setRouteVisibility(
          loadedMap,
          isRouteVisible,
        );

        loadedMap.triggerRepaint();

        setRouteBounds(routeData.bounds);
        setRouteSummary(routeData.summary);
        setRouteError(null);

        /*
         * 描画後の状態をConsoleで確認できるようにする。
         */
        loadedMap.once("idle", () => {
          const renderedStopFeatures =
            loadedMap.queryRenderedFeatures({
              layers: [
                STOP_LAYER_ID,
                ENDPOINT_LAYER_ID,
              ],
            });

          console.info(
            "[Route map]",
            {
              routeSourceFeatures:
                routeData.routeLines
                  .features.length,

              stopSourceFeatures:
                routeData.stopPoints
                  .features.length,

              renderedStopFeatures:
                renderedStopFeatures.length,

              routeLayerVisibility:
                loadedMap.getLayoutProperty(
                  ROUTE_LINE_LAYER_ID,
                  "visibility",
                ),

              stopLayerVisibility:
                loadedMap.getLayoutProperty(
                  STOP_LAYER_ID,
                  "visibility",
                ),
            },
          );
        });

        if (
          routeData.bounds &&
          !hasInitiallyFittedRoutesRef.current
        ) {
          fitRouteBounds(
            loadedMap,
            routeData.bounds,
          );

          hasInitiallyFittedRoutesRef.current =
            true;
        }
      } catch (error) {
        if (
          error instanceof DOMException &&
          error.name === "AbortError"
        ) {
          return;
        }

        if (!isActive) {
          return;
        }

        setRouteError(
          error instanceof Error
            ? error.message
            : "経路情報を取得できませんでした",
        );
      } finally {
        if (isActive) {
          setIsRouteLoading(false);
        }
      }
    }

    void loadRoutes(map);

    return () => {
      isActive = false;
      abortController.abort();
    };
  }, [isMapLoaded, isRouteVisible]);

  /**
   * 表示切替だけの場合はAPIを再取得せず、
   * レイヤーのvisibilityだけを変更する。
   */
  useEffect(() => {
    const map = mapRef.current;

    if (!map || !isMapLoaded) {
      return;
    }

    setRouteVisibility(
      map,
      isRouteVisible,
    );
  }, [isMapLoaded, isRouteVisible]);

  function handleFitRoutes(): void {
    const map = mapRef.current;

    if (!map || !routeBounds) {
      return;
    }

    fitRouteBounds(
      map,
      routeBounds,
    );
  }

  return (
    <div className={styles.mapRoot}>
      <div
        ref={mapContainerRef}
        className={styles.mapContainer}
        aria-label="バス位置表示用地図"
      />

      <div
        className={styles.baseMapSwitcher}
        role="group"
        aria-label="背景地図"
      >
        <span className={styles.switcherLabel}>
          背景地図
        </span>

        <button
          type="button"
          className={
            baseMapType === "standard"
              ? styles.activeButton
              : styles.switcherButton
          }
          aria-pressed={
            baseMapType === "standard"
          }
          disabled={!isMapLoaded}
          onClick={() =>
            setBaseMapType("standard")
          }
        >
          地理院地図
        </button>

        <button
          type="button"
          className={
            baseMapType === "pale"
              ? styles.activeButton
              : styles.switcherButton
          }
          aria-pressed={
            baseMapType === "pale"
          }
          disabled={!isMapLoaded}
          onClick={() =>
            setBaseMapType("pale")
          }
        >
          淡色地図
        </button>
      </div>

      <div className={styles.routePanel}>
        <div
          className={styles.routeControlRow}
        >
          <label
            className={styles.routeToggle}
          >
            <input
              type="checkbox"
              checked={isRouteVisible}
              disabled={
                isRouteLoading ||
                routeError !== null
              }
              onChange={(event) => {
                setIsRouteVisible(
                  event.target.checked,
                );
              }}
            />

            <span>経路を表示</span>
          </label>

          <button
            type="button"
            className={
              styles.fitRouteButton
            }
            disabled={
              isRouteLoading ||
              routeError !== null ||
              routeBounds === null
            }
            onClick={handleFitRoutes}
          >
            経路全体
          </button>
        </div>

        <p
          className={
            routeError
              ? styles.routeError
              : styles.routeStatus
          }
        >
          {isRouteLoading
            ? "経路を読み込み中"
            : routeError
              ? routeError
              : `${routeSummary.routeCount}経路・` +
                `${routeSummary.stopCount}停留所`}
        </p>
      </div>
    </div>
  );
}