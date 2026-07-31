import Link from "next/link";
import { redirect } from "next/navigation";

import { requireCurrentSession } from "../../lib/auth/session";

import styles from "./page.module.css";

const adminMenus = [
  {
    href: "/admin/stops",
    number: "01",
    title: "停留所管理",
    description:
      "停留所名と緯度・経度を地図上で登録し、経路マスターから参照する停留所情報を管理します。",
    features: [
      "停留所の新規登録",
      "名称・座標の編集",
      "使用状況に応じた保護",
    ],
  },
  {
    href: "/admin/route-segments",
    number: "02",
    title: "経路断片管理",
    description:
      "停留所、経由点、道路形状点を配置し、複数の経路で再利用できる経路断片を登録・編集します。",
    features: [
      "経路断片の新規登録",
      "未使用断片の編集",
      "アーカイブ",
    ],
  },
  {
    href: "/admin/routes",
    number: "03",
    title: "完成経路管理",
    description:
      "登録済みの経路断片を順方向または逆方向で接続し、便や運用で使用する完成経路を作成します。",
    features: [
      "経路断片の接続",
      "接続状態の検証",
      "完成経路の登録",
    ],
  },
  {
    href: "/admin/service-calendars",
    number: "04",
    title: "運行日カレンダー",
    description:
      "曜日ごとの基本ダイヤと、祝日・年末年始・臨時運行などの日付別例外を管理します。",
    features: [
      "平日・土曜・日祝の基本規則",
      "日付別ダイヤ区分の上書き",
      "指定日の運行区分判定",
    ],
  },
  {
    href: "/admin/trips",
    number: "05",
    title: "便・停留所時刻管理",
    description:
      "完成経路と運行日区分を選び、停留所ごとの時刻と経路距離による補間結果を管理します。",
    features: [
      "停留所ごとの到着・発車時刻",
      "経路距離による時刻補間",
      "通過・運行対象外の設定",
    ],
  },
] as const;

export default async function AdminPage() {
  const session = await requireCurrentSession();

  if (session.user.mustChangePassword) {
    redirect("/change-password");
  }

  if (session.user.role !== "ADMIN") {
    redirect("/");
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>ADMIN CONSOLE</p>
          <h1>管理画面</h1>
          <p className={styles.subtitle}>
            マスターデータと運行情報を管理します。
          </p>
        </div>

        <div className={styles.headerActions}>
          <div className={styles.userInformation}>
            <span>{session.user.displayName}</span>
            <span className={styles.roleBadge}>
              {session.user.role}
            </span>
          </div>

          <Link href="/" className={styles.mapButton}>
            地図へ戻る
          </Link>
        </div>
      </header>

      <section className={styles.content}>
        <section className={styles.introduction}>
          <div>
            <p className={styles.sectionLabel}>
              MASTER DATA
            </p>
            <h2>基礎マスターから便・時刻表まで</h2>
            <p>
              停留所と経路、運行日区分を整備し、停留所単位の
              時刻を持つ便を作成します。
            </p>
          </div>

          <ol className={styles.flow}>
            <li>
              <span>1</span>
              停留所を登録
            </li>
            <li aria-hidden="true" className={styles.arrow}>
              →
            </li>
            <li>
              <span>2</span>
              経路断片を作成
            </li>
            <li aria-hidden="true" className={styles.arrow}>
              →
            </li>
            <li>
              <span>3</span>
              完成経路を作成
            </li>
            <li aria-hidden="true" className={styles.arrow}>
              →
            </li>
            <li>
              <span>4</span>
              運行日を設定
            </li>
            <li aria-hidden="true" className={styles.arrow}>
              →
            </li>
            <li>
              <span>5</span>
              便・時刻表を作成
            </li>
          </ol>
        </section>

        <section
          className={styles.menuGrid}
          aria-label="管理機能"
        >
          {adminMenus.map((menu) => (
            <Link
              key={menu.href}
              href={menu.href}
              className={styles.menuCard}
            >
              <div className={styles.cardHeader}>
                <span className={styles.cardNumber}>
                  {menu.number}
                </span>
                <span className={styles.openLabel}>
                  開く
                </span>
              </div>

              <h2>{menu.title}</h2>
              <p>{menu.description}</p>

              <ul>
                {menu.features.map((feature) => (
                  <li key={feature}>{feature}</li>
                ))}
              </ul>
            </Link>
          ))}
        </section>

        <section className={styles.notice}>
          <div className={styles.noticeIcon}>i</div>
          <div>
            <h2>管理機能の追加方針</h2>
            <p>
              車両、運用、投稿承認などの管理機能も、実装後に
              この画面へ順次追加します。
            </p>
          </div>
        </section>
      </section>
    </main>
  );
}
