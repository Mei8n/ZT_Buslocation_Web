import Link from "next/link";
import { redirect } from "next/navigation";

import { requireCurrentSession } from "../../lib/auth/session";

import styles from "./page.module.css";

const adminMenus = [
  {
    href: "/admin/route-segments",
    number: "01",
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
    number: "02",
    title: "完成経路管理",
    description:
      "登録済みの経路断片を順方向または逆方向で接続し、便や運用で使用する完成経路を作成します。",
    features: [
      "経路断片の接続",
      "接続状態の検証",
      "完成経路の登録",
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
            <h2>経路マスター</h2>
            <p>
              まず経路断片を登録し、その断片を接続して
              完成経路を作成します。
            </p>
          </div>

          <ol className={styles.flow}>
            <li>
              <span>1</span>
              経路断片を作成
            </li>
            <li aria-hidden="true" className={styles.arrow}>
              →
            </li>
            <li>
              <span>2</span>
              完成経路を作成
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
              停留所、便・時刻表、運行日、車両、運用、
              投稿承認などの管理機能も、実装後にこの画面へ
              順次追加します。
            </p>
          </div>
        </section>
      </section>
    </main>
  );
}
