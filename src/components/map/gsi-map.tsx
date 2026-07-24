"use client";

import { useEffect, useRef, useState } from "react";
import {
  Map as MapLibreMap,
  NavigationControl,
  type StyleSpecification,
} from "maplibre-gl";

import styles from "./gsi-map.module.css";

type BaseMapType = "standard" | "pale";

const STANDARD_SOURCE_ID = "gsi-standard-source";
const PALE_SOURCE_ID = "gsi-pale-source";

const STANDARD_LAYER_ID = "gsi-standard-layer";
const PALE_LAYER_ID = "gsi-pale-layer";

const GSI_ATTRIBUTION =
  '<a href="https://maps.gsi.go.jp/development/ichiran.html" ' +
  'target="_blank" rel="noopener noreferrer">地理院タイル</a>';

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
    ],
  };
}

export function GsiMap() {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);

  const [baseMapType, setBaseMapType] = useState<BaseMapType>("pale");

  const [isMapLoaded, setIsMapLoaded] = useState(false);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) {
      return;
    }

    const map = new MapLibreMap({
      container: mapContainerRef.current,
      style: createMapStyle(),

      // 但馬地域の暫定的な初期表示位置
      center: [134.82, 35.54],
      zoom: 9,

      minZoom: 5,
      maxZoom: 19,

      // 今回は通常の2D地図として使用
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

    map.once("load", () => {
      setIsMapLoaded(true);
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
          aria-pressed={baseMapType === "standard"}
          disabled={!isMapLoaded}
          onClick={() => setBaseMapType("standard")}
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
          aria-pressed={baseMapType === "pale"}
          disabled={!isMapLoaded}
          onClick={() => setBaseMapType("pale")}
        >
          淡色地図
        </button>
      </div>
    </div>
  );
}
