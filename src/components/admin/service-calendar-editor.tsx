"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import styles from "./service-calendar-editor.module.css";

type ServiceDayType =
  | "WEEKDAY"
  | "SATURDAY"
  | "HOLIDAY"
  | "NO_SERVICE";

type WeeklyTypes = {
  mondayType: ServiceDayType;
  tuesdayType: ServiceDayType;
  wednesdayType: ServiceDayType;
  thursdayType: ServiceDayType;
  fridayType: ServiceDayType;
  saturdayType: ServiceDayType;
  sundayType: ServiceDayType;
};

type CalendarException = {
  localId: string;
  date: string;
  serviceDayType: ServiceDayType;
  note: string;
};

type CalendarSummary = {
  id: string;
  name: string;
  description: string | null;
  validFrom: string;
  validTo: string;
  weeklyTypes: WeeklyTypes;
  exceptionCount: number;
  todayType: ServiceDayType | null;
  updatedAt: string;
};

type CalendarDetail = {
  id: string;
  name: string;
  description: string | null;
  validFrom: string;
  validTo: string;
  weeklyTypes: WeeklyTypes;
  isActive: boolean;
  exceptions: Array<{
    id: string;
    date: string;
    serviceDayType: ServiceDayType;
    note: string | null;
  }>;
};

type Resolution = {
  date: string;
  serviceDayType: ServiceDayType;
  source: "EXCEPTION" | "WEEKLY_RULE";
  exceptionNote: string | null;
  serviceCalendar: {
    id: string;
    name: string;
    validFrom: string;
    validTo: string;
  };
};

type Props = {
  displayName: string;
};

const TYPE_OPTIONS: Array<{
  value: ServiceDayType;
  label: string;
}> = [
  { value: "WEEKDAY", label: "平日" },
  { value: "SATURDAY", label: "土曜" },
  { value: "HOLIDAY", label: "日祝" },
  { value: "NO_SERVICE", label: "運休" },
];

const WEEKDAYS: Array<{
  key: keyof WeeklyTypes;
  label: string;
}> = [
  { key: "mondayType", label: "月曜日" },
  { key: "tuesdayType", label: "火曜日" },
  { key: "wednesdayType", label: "水曜日" },
  { key: "thursdayType", label: "木曜日" },
  { key: "fridayType", label: "金曜日" },
  { key: "saturdayType", label: "土曜日" },
  { key: "sundayType", label: "日曜日" },
];

const CALENDAR_WEEKDAYS = [
  "日",
  "月",
  "火",
  "水",
  "木",
  "金",
  "土",
];

function defaultWeeklyTypes(): WeeklyTypes {
  return {
    mondayType: "WEEKDAY",
    tuesdayType: "WEEKDAY",
    wednesdayType: "WEEKDAY",
    thursdayType: "WEEKDAY",
    fridayType: "WEEKDAY",
    saturdayType: "SATURDAY",
    sundayType: "HOLIDAY",
  };
}

function currentTokyoDateString(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );

  return `${values.year}-${values.month}-${values.day}`;
}

function endOfYear(dateText: string): string {
  return `${dateText.slice(0, 4)}-12-31`;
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

function typeLabel(value: ServiceDayType | null): string {
  return (
    TYPE_OPTIONS.find((option) => option.value === value)
      ?.label ?? "対象外"
  );
}

function typeClass(value: ServiceDayType): string {
  switch (value) {
    case "WEEKDAY":
      return styles.weekdayType;
    case "SATURDAY":
      return styles.saturdayType;
    case "HOLIDAY":
      return styles.holidayType;
    case "NO_SERVICE":
      return styles.noServiceType;
  }
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("ja-JP", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Tokyo",
  }).format(new Date(value));
}

function weekdayKey(date: Date): keyof WeeklyTypes {
  const keys: Array<keyof WeeklyTypes> = [
    "sundayType",
    "mondayType",
    "tuesdayType",
    "wednesdayType",
    "thursdayType",
    "fridayType",
    "saturdayType",
  ];

  return keys[date.getUTCDay()];
}

export function ServiceCalendarEditor({ displayName }: Props) {
  const today = useMemo(() => currentTokyoDateString(), []);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [validFrom, setValidFrom] = useState(today);
  const [validTo, setValidTo] = useState(endOfYear(today));
  const [weeklyTypes, setWeeklyTypes] =
    useState<WeeklyTypes>(defaultWeeklyTypes);
  const [exceptions, setExceptions] =
    useState<CalendarException[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [monthCursor, setMonthCursor] = useState(today.slice(0, 7));

  const [exceptionDate, setExceptionDate] = useState(today);
  const [exceptionType, setExceptionType] =
    useState<ServiceDayType>("HOLIDAY");
  const [exceptionNote, setExceptionNote] = useState("");

  const [calendars, setCalendars] = useState<CalendarSummary[]>([]);
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [archiveId, setArchiveId] = useState<string | null>(null);

  const [resolveDate, setResolveDate] = useState(today);
  const [resolution, setResolution] = useState<Resolution | null>(null);
  const [isResolving, setIsResolving] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadCalendars = useCallback(async () => {
    setIsLoading(true);

    try {
      const params = new URLSearchParams();
      const normalizedQuery = query.trim();

      if (normalizedQuery) {
        params.set("q", normalizedQuery);
      }

      const suffix = params.size > 0 ? `?${params}` : "";
      const response = await fetch(
        `/api/admin/service-calendars${suffix}`,
        { cache: "no-store" },
      );
      const body = (await response.json()) as
        | { serviceCalendars: CalendarSummary[] }
        | { error?: string };

      if (
        !response.ok ||
        !("serviceCalendars" in body)
      ) {
        throw new Error(
          errorMessage(
            body,
            "運行日カレンダー一覧を取得できませんでした",
          ),
        );
      }

      setCalendars(body.serviceCalendars);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "運行日カレンダー一覧を取得できませんでした",
      );
    } finally {
      setIsLoading(false);
    }
  }, [query]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadCalendars();
    }, 250);

    return () => window.clearTimeout(timeoutId);
  }, [loadCalendars]);

  const monthCells = useMemo(() => {
    const [yearText, monthText] = monthCursor.split("-");
    const year = Number(yearText);
    const month = Number(monthText);

    if (!year || !month) {
      return [];
    }

    const first = new Date(Date.UTC(year, month - 1, 1));
    const dayCount = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const cells: Array<{
      date: string;
      day: number;
      type: ServiceDayType | null;
      isException: boolean;
      isToday: boolean;
    } | null> = Array.from(
      { length: first.getUTCDay() },
      () => null,
    );

    for (let day = 1; day <= dayCount; day += 1) {
      const date = new Date(Date.UTC(year, month - 1, day));
      const dateText = date.toISOString().slice(0, 10);
      const exception = exceptions.find(
        (item) => item.date === dateText,
      );
      const inRange =
        dateText >= validFrom && dateText <= validTo;
      const type = inRange
        ? exception?.serviceDayType ??
          weeklyTypes[weekdayKey(date)]
        : null;

      cells.push({
        date: dateText,
        day,
        type,
        isException: exception !== undefined,
        isToday: dateText === today,
      });
    }

    return cells;
  }, [exceptions, monthCursor, today, validFrom, validTo, weeklyTypes]);

  function clearEditor(): void {
    setName("");
    setDescription("");
    setValidFrom(today);
    setValidTo(endOfYear(today));
    setWeeklyTypes(defaultWeeklyTypes());
    setExceptions([]);
    setEditingId(null);
    setMonthCursor(today.slice(0, 7));
    setExceptionDate(today);
    setExceptionType("HOLIDAY");
    setExceptionNote("");
    setNotice(null);
    setError(null);
  }

  function changeMonth(direction: -1 | 1): void {
    const [yearText, monthText] = monthCursor.split("-");
    const next = new Date(
      Date.UTC(Number(yearText), Number(monthText) - 1 + direction, 1),
    );
    setMonthCursor(next.toISOString().slice(0, 7));
  }

  function addException(): void {
    setError(null);
    setNotice(null);

    if (!exceptionDate) {
      setError("例外日を指定してください");
      return;
    }

    if (exceptionDate < validFrom || exceptionDate > validTo) {
      setError("例外日は有効期間内に指定してください");
      return;
    }

    if (exceptions.some((item) => item.date === exceptionDate)) {
      setError(`${exceptionDate}の例外は既に登録されています`);
      return;
    }

    setExceptions((current) =>
      [
        ...current,
        {
          localId: newLocalId(),
          date: exceptionDate,
          serviceDayType: exceptionType,
          note: exceptionNote.trim(),
        },
      ].sort((left, right) => left.date.localeCompare(right.date)),
    );
    setMonthCursor(exceptionDate.slice(0, 7));
    setExceptionNote("");
  }

  async function editCalendar(id: string): Promise<void> {
    setLoadingId(id);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch(
        `/api/admin/service-calendars/${encodeURIComponent(id)}`,
        { cache: "no-store" },
      );
      const body = (await response.json()) as
        | { serviceCalendar: CalendarDetail }
        | { error?: string };

      if (
        !response.ok ||
        !("serviceCalendar" in body)
      ) {
        throw new Error(
          errorMessage(
            body,
            "運行日カレンダーを取得できませんでした",
          ),
        );
      }

      const detail = body.serviceCalendar;
      setEditingId(detail.id);
      setName(detail.name);
      setDescription(detail.description ?? "");
      setValidFrom(detail.validFrom);
      setValidTo(detail.validTo);
      setWeeklyTypes(detail.weeklyTypes);
      setExceptions(
        detail.exceptions.map((item) => ({
          localId: item.id,
          date: item.date,
          serviceDayType: item.serviceDayType,
          note: item.note ?? "",
        })),
      );
      setMonthCursor(detail.validFrom.slice(0, 7));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "運行日カレンダーを取得できませんでした",
      );
    } finally {
      setLoadingId(null);
    }
  }

  async function saveCalendar(): Promise<void> {
    setError(null);
    setNotice(null);

    const normalizedName = name.trim();

    if (!normalizedName) {
      setError("カレンダー名を入力してください");
      return;
    }

    if (!validFrom || !validTo || validFrom > validTo) {
      setError("有効期間を正しく指定してください");
      return;
    }

    setIsSaving(true);

    try {
      const isEditing = editingId !== null;
      const response = await fetch(
        isEditing
          ? `/api/admin/service-calendars/${encodeURIComponent(editingId)}`
          : "/api/admin/service-calendars",
        {
          method: isEditing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: normalizedName,
            description: description.trim(),
            validFrom,
            validTo,
            weeklyTypes,
            exceptions: exceptions.map((item) => ({
              date: item.date,
              serviceDayType: item.serviceDayType,
              note: item.note,
            })),
          }),
        },
      );
      const body = (await response.json()) as {
        error?: string;
        serviceCalendar?: { id: string; name: string };
      };

      if (!response.ok) {
        throw new Error(
          errorMessage(
            body,
            "運行日カレンダーを保存できませんでした",
          ),
        );
      }

      setNotice(
        `運行日カレンダー「${normalizedName}」を` +
          `${isEditing ? "更新" : "登録"}しました`,
      );
      setName("");
      setDescription("");
      setValidFrom(today);
      setValidTo(endOfYear(today));
      setWeeklyTypes(defaultWeeklyTypes());
      setExceptions([]);
      setEditingId(null);
      setMonthCursor(today.slice(0, 7));
      await loadCalendars();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "運行日カレンダーを保存できませんでした",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function archiveCalendar(
    calendar: CalendarSummary,
  ): Promise<void> {
    if (
      !window.confirm(
        `運行日カレンダー「${calendar.name}」を` +
          "アーカイブしますか？",
      )
    ) {
      return;
    }

    setArchiveId(calendar.id);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch(
        `/api/admin/service-calendars/${encodeURIComponent(calendar.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: false }),
        },
      );
      const body = (await response.json()) as { error?: string };

      if (!response.ok) {
        throw new Error(
          errorMessage(
            body,
            "運行日カレンダーをアーカイブできませんでした",
          ),
        );
      }

      if (editingId === calendar.id) {
        clearEditor();
      }

      setNotice(
        `運行日カレンダー「${calendar.name}」を` +
          "アーカイブしました",
      );
      await loadCalendars();
    } catch (archiveError) {
      setError(
        archiveError instanceof Error
          ? archiveError.message
          : "運行日カレンダーをアーカイブできませんでした",
      );
    } finally {
      setArchiveId(null);
    }
  }

  async function resolveServiceDate(): Promise<void> {
    setIsResolving(true);
    setResolution(null);
    setError(null);

    try {
      const params = new URLSearchParams({ date: resolveDate });
      const response = await fetch(
        `/api/admin/service-calendars/resolve?${params}`,
        { cache: "no-store" },
      );
      const body = (await response.json()) as
        | { resolution: Resolution }
        | { error?: string };

      if (!response.ok || !("resolution" in body)) {
        throw new Error(
          errorMessage(body, "運行区分を判定できませんでした"),
        );
      }

      setResolution(body.resolution);
    } catch (resolveError) {
      setError(
        resolveError instanceof Error
          ? resolveError.message
          : "運行区分を判定できませんでした",
      );
    } finally {
      setIsResolving(false);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>ADMIN</p>
          <h1>運行日カレンダー</h1>
          <p className={styles.subtitle}>
            曜日別の基本ダイヤと日付別例外を管理します。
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
        <aside className={styles.formPanel}>
          <section className={styles.panelSection}>
            <div className={styles.sectionHeading}>
              <div>
                <p className={styles.sectionNumber}>01</p>
                <h2>基本情報</h2>
              </div>
              <div className={styles.editorStatus}>
                {editingId && (
                  <span className={styles.editingBadge}>編集中</span>
                )}
                <button
                  type="button"
                  className={styles.textButton}
                  onClick={clearEditor}
                >
                  {editingId ? "編集を中止" : "入力をクリア"}
                </button>
              </div>
            </div>

            <label className={styles.field}>
              <span>カレンダー名</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={200}
                placeholder="例：2026年度通常ダイヤ"
              />
            </label>

            <label className={styles.field}>
              <span>説明</span>
              <textarea
                value={description}
                onChange={(event) =>
                  setDescription(event.target.value)
                }
                maxLength={2000}
                rows={3}
                placeholder="適用範囲や注意事項"
              />
            </label>

            <div className={styles.dateFields}>
              <label className={styles.field}>
                <span>開始日</span>
                <input
                  type="date"
                  value={validFrom}
                  onChange={(event) =>
                    setValidFrom(event.target.value)
                  }
                />
              </label>
              <label className={styles.field}>
                <span>終了日</span>
                <input
                  type="date"
                  value={validTo}
                  onChange={(event) =>
                    setValidTo(event.target.value)
                  }
                />
              </label>
            </div>
          </section>

          <section className={styles.panelSection}>
            <div className={styles.sectionHeading}>
              <div>
                <p className={styles.sectionNumber}>02</p>
                <h2>曜日別の基本規則</h2>
              </div>
            </div>

            <div className={styles.weeklyRules}>
              {WEEKDAYS.map((weekday) => (
                <label key={weekday.key}>
                  <span>{weekday.label}</span>
                  <select
                    value={weeklyTypes[weekday.key]}
                    onChange={(event) =>
                      setWeeklyTypes((current) => ({
                        ...current,
                        [weekday.key]:
                          event.target.value as ServiceDayType,
                      }))
                    }
                  >
                    {TYPE_OPTIONS.map((option) => (
                      <option
                        key={option.value}
                        value={option.value}
                      >
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </section>
        </aside>

        <section className={styles.calendarPanel}>
          <div className={styles.calendarToolbar}>
            <button
              type="button"
              onClick={() => changeMonth(-1)}
              aria-label="前月"
            >
              ←
            </button>
            <input
              type="month"
              value={monthCursor}
              onChange={(event) =>
                setMonthCursor(event.target.value)
              }
            />
            <button
              type="button"
              onClick={() => changeMonth(1)}
              aria-label="翌月"
            >
              →
            </button>
          </div>

          <div className={styles.monthGrid}>
            {CALENDAR_WEEKDAYS.map((label, index) => (
              <div
                key={label}
                className={`${styles.weekdayHeader} ${
                  index === 0 ? styles.sundayHeader : ""
                } ${index === 6 ? styles.saturdayHeader : ""}`}
              >
                {label}
              </div>
            ))}

            {monthCells.map((cell, index) =>
              cell ? (
                <button
                  type="button"
                  key={cell.date}
                  className={`${styles.dayCell} ${
                    cell.type ? typeClass(cell.type) : styles.outsideType
                  } ${cell.isToday ? styles.todayCell : ""}`}
                  onClick={() => {
                    setExceptionDate(cell.date);
                    setMonthCursor(cell.date.slice(0, 7));
                  }}
                  title={
                    cell.type
                      ? `${cell.date} ${typeLabel(cell.type)}`
                      : `${cell.date} 有効期間外`
                  }
                >
                  <span className={styles.dayNumber}>{cell.day}</span>
                  <span className={styles.dayTypeLabel}>
                    {cell.type ? typeLabel(cell.type) : "期間外"}
                  </span>
                  {cell.isException && (
                    <span className={styles.exceptionMark}>例外</span>
                  )}
                </button>
              ) : (
                <div
                  key={`blank-${index}`}
                  className={styles.blankCell}
                  aria-hidden="true"
                />
              ),
            )}
          </div>

          <div className={styles.legend}>
            {TYPE_OPTIONS.map((option) => (
              <span key={option.value}>
                <i className={typeClass(option.value)} />
                {option.label}
              </span>
            ))}
            <span><b>例外</b> 日付別上書き</span>
          </div>
        </section>

        <aside className={styles.exceptionPanel}>
          <section className={styles.panelSection}>
            <div className={styles.sectionHeading}>
              <div>
                <p className={styles.sectionNumber}>03</p>
                <h2>日付別例外</h2>
              </div>
              <span className={styles.countBadge}>
                {exceptions.length}
              </span>
            </div>

            <p className={styles.helpText}>
              祝日、振替休日、年末年始、臨時ダイヤは
              ここで曜日規則を上書きします。
            </p>

            <label className={styles.field}>
              <span>日付</span>
              <input
                type="date"
                value={exceptionDate}
                onChange={(event) =>
                  setExceptionDate(event.target.value)
                }
              />
            </label>

            <label className={styles.field}>
              <span>適用区分</span>
              <select
                value={exceptionType}
                onChange={(event) =>
                  setExceptionType(
                    event.target.value as ServiceDayType,
                  )
                }
              >
                {TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.field}>
              <span>メモ</span>
              <input
                value={exceptionNote}
                onChange={(event) =>
                  setExceptionNote(event.target.value)
                }
                maxLength={300}
                placeholder="例：海の日、年末特別ダイヤ"
              />
            </label>

            <button
              type="button"
              className={styles.addButton}
              onClick={addException}
            >
              例外日を追加
            </button>

            <div className={styles.exceptionList}>
              {exceptions.length === 0 ? (
                <p className={styles.emptyState}>
                  日付別例外はありません
                </p>
              ) : (
                exceptions.map((item) => (
                  <article key={item.localId}>
                    <div>
                      <strong>{item.date}</strong>
                      <span className={typeClass(item.serviceDayType)}>
                        {typeLabel(item.serviceDayType)}
                      </span>
                      {item.note && <p>{item.note}</p>}
                    </div>
                    <button
                      type="button"
                      aria-label={`${item.date}を削除`}
                      onClick={() =>
                        setExceptions((current) =>
                          current.filter(
                            (candidate) =>
                              candidate.localId !== item.localId,
                          ),
                        )
                      }
                    >
                      ×
                    </button>
                  </article>
                ))
              )}
            </div>

            <button
              type="button"
              className={styles.primaryButton}
              disabled={isSaving}
              onClick={() => void saveCalendar()}
            >
              {isSaving
                ? "保存しています…"
                : editingId
                  ? "運行日カレンダーを更新"
                  : "運行日カレンダーを登録"}
            </button>
          </section>
        </aside>
      </section>

      <section className={styles.resolverSection}>
        <div>
          <p className={styles.sectionNumber}>04</p>
          <h2>実運用日判定</h2>
          <p>
            保存済みの有効なカレンダーから、指定日に使う
            ダイヤ区分をサーバー側で判定します。
          </p>
        </div>

        <div className={styles.resolverControls}>
          <input
            type="date"
            value={resolveDate}
            onChange={(event) => setResolveDate(event.target.value)}
          />
          <button
            type="button"
            onClick={() => void resolveServiceDate()}
            disabled={isResolving}
          >
            {isResolving ? "判定中…" : "運行区分を判定"}
          </button>
        </div>

        {resolution && (
          <div className={styles.resolutionResult}>
            <span className={typeClass(resolution.serviceDayType)}>
              {typeLabel(resolution.serviceDayType)}
            </span>
            <div>
              <strong>{resolution.serviceCalendar.name}</strong>
              <p>
                {resolution.source === "EXCEPTION"
                  ? "日付別例外を適用"
                  : "曜日別基本規則を適用"}
                {resolution.exceptionNote
                  ? `・${resolution.exceptionNote}`
                  : ""}
              </p>
            </div>
          </div>
        )}
      </section>

      <section className={styles.listSection}>
        <div className={styles.listHeader}>
          <div>
            <p className={styles.sectionNumber}>05</p>
            <h2>登録済みカレンダー</h2>
          </div>
          <input
            className={styles.searchInput}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="カレンダー名で検索"
          />
        </div>

        <div className={styles.tableWrap}>
          <table>
            <thead>
              <tr>
                <th>名称</th>
                <th>有効期間</th>
                <th>月〜金</th>
                <th>土曜</th>
                <th>日曜</th>
                <th>例外</th>
                <th>本日</th>
                <th>更新日時</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={9}>読み込み中…</td></tr>
              ) : calendars.length === 0 ? (
                <tr>
                  <td colSpan={9}>
                    該当する運行日カレンダーがありません
                  </td>
                </tr>
              ) : (
                calendars.map((calendar) => (
                  <tr key={calendar.id}>
                    <td><strong>{calendar.name}</strong></td>
                    <td>
                      {calendar.validFrom}<br />〜 {calendar.validTo}
                    </td>
                    <td>{typeLabel(calendar.weeklyTypes.mondayType)}</td>
                    <td>{typeLabel(calendar.weeklyTypes.saturdayType)}</td>
                    <td>{typeLabel(calendar.weeklyTypes.sundayType)}</td>
                    <td>{calendar.exceptionCount}件</td>
                    <td>
                      {calendar.todayType ? (
                        <span className={typeClass(calendar.todayType)}>
                          {typeLabel(calendar.todayType)}
                        </span>
                      ) : "期間外"}
                    </td>
                    <td>{formatDateTime(calendar.updatedAt)}</td>
                    <td>
                      <div className={styles.tableActions}>
                        <button
                          type="button"
                          disabled={loadingId !== null}
                          onClick={() =>
                            void editCalendar(calendar.id)
                          }
                        >
                          {loadingId === calendar.id
                            ? "読込中"
                            : "編集"}
                        </button>
                        <button
                          type="button"
                          className={styles.archiveButton}
                          disabled={archiveId !== null}
                          onClick={() =>
                            void archiveCalendar(calendar)
                          }
                        >
                          {archiveId === calendar.id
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
