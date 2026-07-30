import Link from "next/link";
import { redirect } from "next/navigation";

import { GsiMap } from "../components/map/gsi-map";
import { requireCurrentSession } from "../lib/auth/session";

import styles from "./page.module.css";

export default async function HomePage() {
  const session = await requireCurrentSession();

  if (session.user.mustChangePassword) {
    redirect("/change-password");
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={styles.titleArea}>
          <h1 className={styles.title}>
            ZT Bus Location
          </h1>

          <p className={styles.subtitle}>
            バス推定位置表示
          </p>
        </div>

        <div className={styles.accountArea}>
          {session.user.role === "ADMIN" && (
            <Link
              href="/admin"
              className={styles.adminButton}
            >
              管理画面
            </Link>
          )}

          <div className={styles.userInformation}>
            <span>{session.user.displayName}</span>

            <span className={styles.roleBadge}>
              {session.user.role}
            </span>
          </div>

          <form action="/api/auth/logout" method="post">
            <button
              type="submit"
              className={styles.logoutButton}
            >
              ログアウト
            </button>
          </form>
        </div>
      </header>

      <section
        className={styles.mapArea}
        aria-label="バス位置地図"
      >
        <GsiMap />
      </section>
    </main>
  );
}