"use client";

import Link from "next/link";
import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import styles from "./trip-editor.module.css";

type ServiceDayType = "WEEKDAY" | "SATURDAY" | "HOLIDAY";
type StopTimeMode =
  | "TIMEPOINT"
  | "INTERPOLATED"
  | "PASS"
  | "SKIPPED";

type RouteOption = {
  id: string;
  name: string;
  version: number;
  stopCount: number;
};

type CalendarOption = {
  id: string;
  name: string;
  validFrom: string;
  validTo: string;
};

type RouteStop = {
  routePointId: string;
  routeSequence: number;
  stopId: string;
  stopName: string;
};

type EditorStopTime = RouteStop & {
  mode: StopTimeMode;
  arrival: string;
  departure: string;
  previewArrival: string | null;
  previewDeparture: string | null;
  cumulativeDistanceMeters: number | null;
};

type TripSummary = {
  id: string;
  name: string;
  code: string;
  serviceDayType: ServiceDayType;
  route: {
    id: string;
    name: string;
    version: number;
  };
  serviceCalendar: {
    id: string;
    name: string;
  };
  stopCount: number;
  firstStop: {
    name: string;
    departureSeconds: number | null;
  } | null;
  lastStop: {
    name: string;
    arrivalSeconds: number | null;
  } | null;
};

type TripDetail = {
  id: string;
  name: string;
  code: string;
  routeId: string;
  serviceCalendarId: string;
  serviceDayType: ServiceDayType;
  stopTimes: Array<{
    routePointId: string;
    sequence: number;
    stopId: string;
    stopName: string;
    mode: StopTimeMode;
    arrivalTime: string | null;
    departureTime: string | null;
    cumulativeDistanceMeters: number;
  }>;
};

type ApiError = {
  error?: string;
};

const DAY_TYPE_LABELS: Record<ServiceDayType, string> = {
  WEEKDAY: "平日",
  SATURDAY: "土曜",
  HOLIDAY: "日祝",
};

const MODE_LABELS: Record<StopTimeMode, string> = {
  TIMEPOINT: "時刻指定",
  INTERPOLATED: "自動補間",
  PASS: "通過",
  SKIPPED: "運行対象外",
};

function errorMessage(body: ApiError, fallback: string): string {
  return typeof body.error === "string" && body.error
    ? body.error
    : fallback;
}

function formatSeconds(value: number | null): string {
  if (value === null) {
    return "--:--";
  }

  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const seconds = value % 60;
  const base = `${String(hours).padStart(2, "0")}:${String(
    minutes,
  ).padStart(2, "0")}`;

  return seconds === 0
    ? base
    : `${base}:${String(seconds).padStart(2, "0")}`;
}

function createDefaultStopTimes(
  routeStops: RouteStop[],
): EditorStopTime[] {
  return routeStops.map((stop, index) => ({
    ...stop,
    mode:
      index === 0 || index === routeStops.length - 1
        ? "TIMEPOINT"
        : "INTERPOLATED",
    arrival: "",
    departure: "",
    previewArrival: null,
    previewDeparture: null,
    cumulativeDistanceMeters: null,
  }));
}

export function TripEditor({
  displayName,
}: {
  displayName: string;
}) {
  const [routes, setRoutes] = useState<RouteOption[]>([]);
  const [calendars, setCalendars] = useState<CalendarOption[]>([]);
  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [routeId, setRouteId] = useState("");
  const [calendarId, setCalendarId] = useState("");
  const [serviceDayType, setServiceDayType] =
    useState<ServiceDayType>("WEEKDAY");
  const [stopTimes, setStopTimes] = useState<EditorStopTime[]>([]);
  const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [dayTypeFilter, setDayTypeFilter] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoadingOptions, setIsLoadingOptions] = useState(true);
  const [isLoadingTrips, setIsLoadingTrips] = useState(true);
  const [isLoadingRoute, setIsLoadingRoute] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [busyTripId, setBusyTripId] = useState<string | null>(null);

  const selectedRoute = useMemo(
    () => routes.find((route) => route.id === routeId) ?? null,
    [routeId, routes],
  );

  const loadOptions = useCallback(async () => {
    setIsLoadingOptions(true);

    try {
      const response = await fetch("/api/admin/trips/options", {
        cache: "no-store",
      });
      const body = (await response.json()) as ApiError & {
        routes?: RouteOption[];
        serviceCalendars?: CalendarOption[];
      };

      if (!response.ok) {
        throw new Error(
          errorMessage(body, "選択肢を読み込めませんでした"),
        );
      }

      setRoutes(body.routes ?? []);
      setCalendars(body.serviceCalendars ?? []);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "選択肢を読み込めませんでした",
      );
    } finally {
      setIsLoadingOptions(false);
    }
  }, []);

  const loadTrips = useCallback(
    async (nextQuery: string, nextDayType: string) => {
      setIsLoadingTrips(true);

      try {
        const params = new URLSearchParams();

        if (nextQuery.trim()) {
          params.set("q", nextQuery.trim());
        }

        if (nextDayType) {
          params.set("serviceDayType", nextDayType);
        }

        const suffix = params.size > 0 ? `?${params}` : "";
        const response = await fetch(`/api/admin/trips${suffix}`, {
          cache: "no-store",
        });
        const body = (await response.json()) as ApiError & {
          trips?: TripSummary[];
        };

        if (!response.ok) {
          throw new Error(
            errorMessage(body, "便一覧を読み込めませんでした"),
          );
        }

        setTrips(body.trips ?? []);
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "便一覧を読み込めませんでした",
        );
      } finally {
        setIsLoadingTrips(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadOptions();
    void loadTrips("", "");
  }, [loadOptions, loadTrips]);

  async function fetchRouteStops(
    nextRouteId: string,
  ): Promise<RouteStop[]> {
    const response = await fetch(
      `/api/admin/routes/${nextRouteId}`,
      { cache: "no-store" },
    );
    const body = (await response.json()) as ApiError & {
      route?: {
        points: Array<{
          id: string;
          sequence: number;
          pointKind: "STOP" | "WAYPOINT" | "SHAPE";
          stopId: string | null;
          stop: {
            id: string;
            name: string;
          } | null;
        }>;
      };
    };

    if (!response.ok || !body.route) {
      throw new Error(
        errorMessage(body, "完成経路を読み込めませんでした"),
      );
    }

    return body.route.points
      .filter(
        (point) =>
          point.pointKind === "STOP" &&
          point.stopId !== null &&
          point.stop !== null,
      )
      .map((point) => ({
        routePointId: point.id,
        routeSequence: point.sequence,
        stopId: point.stopId as string,
        stopName: point.stop!.name,
      }));
  }

  async function handleRouteChange(nextRouteId: string) {
    setRouteId(nextRouteId);
    setStopTimes([]);
    setError(null);
    setNotice(null);

    if (!nextRouteId) {
      return;
    }

    setIsLoadingRoute(true);

    try {
      const routeStops = await fetchRouteStops(nextRouteId);
      setStopTimes(createDefaultStopTimes(routeStops));
    } catch (routeError) {
      setError(
        routeError instanceof Error
          ? routeError.message
          : "完成経路を読み込めませんでした",
      );
      setRouteId("");
    } finally {
      setIsLoadingRoute(false);
    }
  }

  function updateStopTime(
    routePointIdValue: string,
    update: Partial<EditorStopTime>,
  ) {
    setStopTimes((current) =>
      current.map((item) => ({
        ...item,
        ...(item.routePointId === routePointIdValue
          ? update
          : {}),
        previewArrival: null,
        previewDeparture: null,
        cumulativeDistanceMeters: null,
      })),
    );
    setNotice(null);
  }

  function buildStopTimePayload() {
    return stopTimes.map((item) => ({
      routePointId: item.routePointId,
      mode: item.mode,
      arrivalSeconds:
        item.mode === "TIMEPOINT" ? item.arrival : null,
      departureSeconds:
        item.mode === "TIMEPOINT" ? item.departure : null,
    }));
  }

  async function previewSchedule(): Promise<boolean> {
    if (!routeId) {
      setError("完成経路を選択してください");
      return false;
    }

    setIsPreviewing(true);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch("/api/admin/trips/preview", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          routeId,
          stopTimes: buildStopTimePayload(),
        }),
      });
      const body = (await response.json()) as ApiError & {
        preview?: {
          stopTimes: Array<{
            routePointId: string;
            arrivalTime: string | null;
            departureTime: string | null;
            cumulativeDistanceMeters: number;
          }>;
        };
      };

      if (!response.ok || !body.preview) {
        throw new Error(
          errorMessage(body, "時刻を補間できませんでした"),
        );
      }

      const previewMap = new Map(
        body.preview.stopTimes.map((item) => [
          item.routePointId,
          item,
        ]),
      );

      setStopTimes((current) =>
        current.map((item) => {
          const preview = previewMap.get(item.routePointId);

          return preview
            ? {
                ...item,
                previewArrival: preview.arrivalTime,
                previewDeparture: preview.departureTime,
                cumulativeDistanceMeters:
                  preview.cumulativeDistanceMeters,
              }
            : item;
        }),
      );
      setNotice("停留所間の経路距離に基づいて時刻を補間しました");
      return true;
    } catch (previewError) {
      setError(
        previewError instanceof Error
          ? previewError.message
          : "時刻を補間できませんでした",
      );
      return false;
    } finally {
      setIsPreviewing(false);
    }
  }

  function clearEditor() {
    setEditingTripId(null);
    setName("");
    setCode("");
    setRouteId("");
    setCalendarId("");
    setServiceDayType("WEEKDAY");
    setStopTimes([]);
    setNotice(null);
    setError(null);
  }

  async function saveTrip(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (!name.trim() || !code.trim()) {
      setError("便名と便コードを入力してください");
      return;
    }

    if (!calendarId || !routeId) {
      setError("運行日カレンダーと完成経路を選択してください");
      return;
    }

    const previewSucceeded = await previewSchedule();

    if (!previewSucceeded) {
      return;
    }

    setIsSaving(true);

    try {
      const isEditing = editingTripId !== null;
      const response = await fetch(
        isEditing
          ? `/api/admin/trips/${editingTripId}`
          : "/api/admin/trips",
        {
          method: isEditing ? "PATCH" : "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name: name.trim(),
            code: code.trim(),
            routeId,
            serviceCalendarId: calendarId,
            serviceDayType,
            stopTimes: buildStopTimePayload(),
          }),
        },
      );
      const body = (await response.json()) as ApiError;

      if (!response.ok) {
        throw new Error(
          errorMessage(body, "便を保存できませんでした"),
        );
      }

      const savedName = name.trim();
      clearEditor();
      setNotice(
        `便「${savedName}」を${isEditing ? "更新" : "登録"}しました`,
      );
      await loadTrips(query, dayTypeFilter);
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "便を保存できませんでした",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function startEditing(tripIdValue: string) {
    setBusyTripId(tripIdValue);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch(
        `/api/admin/trips/${tripIdValue}`,
        { cache: "no-store" },
      );
      const body = (await response.json()) as ApiError & {
        trip?: TripDetail;
      };

      if (!response.ok || !body.trip) {
        throw new Error(
          errorMessage(body, "便を読み込めませんでした"),
        );
      }

      const trip = body.trip;
      const routeStops = await fetchRouteStops(trip.routeId);
      const detailMap = new Map(
        trip.stopTimes.map((item) => [
          item.routePointId,
          item,
        ]),
      );

      setEditingTripId(trip.id);
      setName(trip.name);
      setCode(trip.code);
      setRouteId(trip.routeId);
      setCalendarId(trip.serviceCalendarId);
      setServiceDayType(trip.serviceDayType);
      setStopTimes(
        routeStops.map((routeStop) => {
          const detail = detailMap.get(routeStop.routePointId);

          if (!detail) {
            throw new Error(
              "保存済みの停留所時刻と完成経路が一致しません",
            );
          }

          return {
            ...routeStop,
            mode: detail.mode,
            arrival:
              detail.mode === "TIMEPOINT"
                ? detail.arrivalTime ?? ""
                : "",
            departure:
              detail.mode === "TIMEPOINT"
                ? detail.departureTime ?? ""
                : "",
            previewArrival: detail.arrivalTime,
            previewDeparture: detail.departureTime,
            cumulativeDistanceMeters:
              detail.cumulativeDistanceMeters,
          };
        }),
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (editError) {
      setError(
        editError instanceof Error
          ? editError.message
          : "便を読み込めませんでした",
      );
    } finally {
      setBusyTripId(null);
    }
  }

  async function archiveTrip(trip: TripSummary) {
    if (
      !window.confirm(
        `便「${trip.name}」をアーカイブしますか？`,
      )
    ) {
      return;
    }

    setBusyTripId(trip.id);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch(
        `/api/admin/trips/${trip.id}`,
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
      const body = (await response.json()) as ApiError;

      if (!response.ok) {
        throw new Error(
          errorMessage(body, "便をアーカイブできませんでした"),
        );
      }

      if (editingTripId === trip.id) {
        clearEditor();
      }

      setNotice(`便「${trip.name}」をアーカイブしました`);
      await loadTrips(query, dayTypeFilter);
    } catch (archiveError) {
      setError(
        archiveError instanceof Error
          ? archiveError.message
          : "便をアーカイブできませんでした",
      );
    } finally {
      setBusyTripId(null);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>ADMIN</p>
          <h1>便・停留所時刻管理</h1>
          <p className={styles.subtitle}>
            完成経路上の停留所へ時刻を設定し、未入力区間を経路距離で補間します。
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
          className={error ? styles.errorNotice : styles.successNotice}
          role="status"
        >
          {error ?? notice}
        </div>
      )}

      <div className={styles.content}>
        <form className={styles.editor} onSubmit={saveTrip}>
          <section className={styles.panel}>
            <div className={styles.panelHeading}>
              <div>
                <p className={styles.sectionNumber}>01</p>
                <h2>便の基本情報</h2>
              </div>
              {editingTripId && (
                <button
                  type="button"
                  className={styles.textButton}
                  onClick={clearEditor}
                >
                  編集を中止
                </button>
              )}
            </div>

            <div className={styles.formGrid}>
              <label className={styles.field}>
                <span>便名</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={200}
                  placeholder="例：駅前 08:00発"
                />
              </label>
              <label className={styles.field}>
                <span>便コード</span>
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  maxLength={80}
                  placeholder="例：WD-0800-01"
                />
              </label>
              <label className={styles.field}>
                <span>運行日カレンダー</span>
                <select
                  value={calendarId}
                  onChange={(event) => setCalendarId(event.target.value)}
                  disabled={isLoadingOptions}
                >
                  <option value="">選択してください</option>
                  {calendars.map((calendar) => (
                    <option key={calendar.id} value={calendar.id}>
                      {calendar.name}（{calendar.validFrom}〜{calendar.validTo}）
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.field}>
                <span>運行区分</span>
                <select
                  value={serviceDayType}
                  onChange={(event) =>
                    setServiceDayType(event.target.value as ServiceDayType)
                  }
                >
                  {Object.entries(DAY_TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={`${styles.field} ${styles.fullField}`}>
                <span>完成経路</span>
                <select
                  value={routeId}
                  onChange={(event) => void handleRouteChange(event.target.value)}
                  disabled={isLoadingOptions || isLoadingRoute}
                >
                  <option value="">選択してください</option>
                  {routes.map((route) => (
                    <option key={route.id} value={route.id}>
                      {route.name} v{route.version}（停留所{route.stopCount}件）
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeading}>
              <div>
                <p className={styles.sectionNumber}>02</p>
                <h2>停留所時刻</h2>
                <p>
                  主要停留所を「時刻指定」にし、その間を自動補間します。時刻は47:59:59まで入力できます。
                </p>
              </div>
              <button
                type="button"
                className={styles.previewButton}
                onClick={() => void previewSchedule()}
                disabled={
                  isPreviewing ||
                  isSaving ||
                  stopTimes.length < 2
                }
              >
                {isPreviewing ? "計算中" : "補間を計算"}
              </button>
            </div>

            {isLoadingRoute ? (
              <p className={styles.emptyState}>完成経路を読み込んでいます。</p>
            ) : stopTimes.length === 0 ? (
              <p className={styles.emptyState}>完成経路を選択してください。</p>
            ) : (
              <div className={styles.stopTableWrap}>
                <table className={styles.stopTable}>
                  <thead>
                    <tr>
                      <th>順序</th>
                      <th>停留所</th>
                      <th>扱い</th>
                      <th>到着</th>
                      <th>発車</th>
                      <th>経路距離</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stopTimes.map((item, index) => {
                      const endpoint =
                        index === 0 || index === stopTimes.length - 1;
                      const showsInput = item.mode === "TIMEPOINT";

                      return (
                        <tr key={item.routePointId}>
                          <td className={styles.sequenceCell}>{index + 1}</td>
                          <td>
                            <strong>{item.stopName}</strong>
                            <span className={styles.stopMeta}>
                              経路点 {item.routeSequence + 1}
                            </span>
                          </td>
                          <td>
                            <select
                              value={item.mode}
                              disabled={endpoint}
                              onChange={(event) =>
                                updateStopTime(item.routePointId, {
                                  mode: event.target.value as StopTimeMode,
                                  arrival: "",
                                  departure: "",
                                })
                              }
                              aria-label={`${item.stopName}の扱い`}
                            >
                              {Object.entries(MODE_LABELS).map(([value, label]) => (
                                <option key={value} value={value}>
                                  {label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            {showsInput ? (
                              <input
                                className={styles.timeInput}
                                value={item.arrival}
                                onChange={(event) =>
                                  updateStopTime(item.routePointId, {
                                    arrival: event.target.value,
                                  })
                                }
                                placeholder="08:00"
                                inputMode="numeric"
                              />
                            ) : (
                              <span className={styles.computedTime}>
                                {item.mode === "SKIPPED"
                                  ? "—"
                                  : item.previewArrival ?? "未計算"}
                              </span>
                            )}
                          </td>
                          <td>
                            {showsInput ? (
                              <input
                                className={styles.timeInput}
                                value={item.departure}
                                onChange={(event) =>
                                  updateStopTime(item.routePointId, {
                                    departure: event.target.value,
                                  })
                                }
                                placeholder="08:00"
                                inputMode="numeric"
                              />
                            ) : (
                              <span className={styles.computedTime}>
                                {item.mode === "SKIPPED"
                                  ? "—"
                                  : item.previewDeparture ?? "未計算"}
                              </span>
                            )}
                          </td>
                          <td className={styles.distanceCell}>
                            {item.cumulativeDistanceMeters === null
                              ? "—"
                              : `${(
                                  item.cumulativeDistanceMeters / 1000
                                ).toFixed(2)} km`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className={styles.saveBar}>
              <div>
                <strong>
                  {editingTripId ? "便を更新" : "便を新規登録"}
                </strong>
                <span>
                  {selectedRoute
                    ? `${selectedRoute.name} v${selectedRoute.version}`
                    : "完成経路未選択"}
                </span>
              </div>
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={
                  isSaving ||
                  isPreviewing ||
                  isLoadingRoute ||
                  stopTimes.length < 2
                }
              >
                {isSaving
                  ? "保存中"
                  : editingTripId
                    ? "便を更新"
                    : "便を登録"}
              </button>
            </div>
          </section>
        </form>

        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div>
              <p className={styles.sectionNumber}>03</p>
              <h2>登録済みの便</h2>
            </div>
          </div>

          <form
            className={styles.searchBar}
            onSubmit={(event) => {
              event.preventDefault();
              void loadTrips(query, dayTypeFilter);
            }}
          >
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="便名・便コード・経路名で検索"
            />
            <select
              value={dayTypeFilter}
              onChange={(event) => setDayTypeFilter(event.target.value)}
            >
              <option value="">全運行区分</option>
              {Object.entries(DAY_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <button type="submit">検索</button>
          </form>

          {isLoadingTrips ? (
            <p className={styles.emptyState}>便一覧を読み込んでいます。</p>
          ) : trips.length === 0 ? (
            <p className={styles.emptyState}>条件に一致する便はありません。</p>
          ) : (
            <div className={styles.tripGrid}>
              {trips.map((trip) => (
                <article key={trip.id} className={styles.tripCard}>
                  <div className={styles.tripCardHeader}>
                    <div>
                      <span className={styles.dayBadge}>
                        {DAY_TYPE_LABELS[trip.serviceDayType]}
                      </span>
                      <h3>{trip.name}</h3>
                      <code>{trip.code}</code>
                    </div>
                    <span>{trip.stopCount}停留所</span>
                  </div>
                  <dl>
                    <div>
                      <dt>完成経路</dt>
                      <dd>
                        {trip.route.name} v{trip.route.version}
                      </dd>
                    </div>
                    <div>
                      <dt>運行日</dt>
                      <dd>{trip.serviceCalendar.name}</dd>
                    </div>
                    <div>
                      <dt>区間</dt>
                      <dd>
                        {trip.firstStop?.name ?? "—"}
                        <span> → </span>
                        {trip.lastStop?.name ?? "—"}
                      </dd>
                    </div>
                    <div>
                      <dt>時刻</dt>
                      <dd>
                        {formatSeconds(
                          trip.firstStop?.departureSeconds ?? null,
                        )}
                        <span> → </span>
                        {formatSeconds(
                          trip.lastStop?.arrivalSeconds ?? null,
                        )}
                      </dd>
                    </div>
                  </dl>
                  <div className={styles.cardActions}>
                    <button
                      type="button"
                      onClick={() => void startEditing(trip.id)}
                      disabled={busyTripId !== null}
                    >
                      {busyTripId === trip.id ? "読込中" : "編集"}
                    </button>
                    <button
                      type="button"
                      className={styles.dangerButton}
                      onClick={() => void archiveTrip(trip)}
                      disabled={busyTripId !== null}
                    >
                      アーカイブ
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
