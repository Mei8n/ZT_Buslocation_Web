import { redirect } from "next/navigation";
import { requireCurrentSession } from "../lib/auth/session";

export default async function HomePage() {
  const session = await requireCurrentSession();

  if (session.user.mustChangePassword) {
    redirect("/change-password");
  }

  return (
    <main>
      <h1>ZT Bus Location</h1>

      <p>
        ログイン中：{session.user.displayName}
      </p>

      <p>
        権限：{session.user.role}
      </p>

      <p>認証済みマップ画面の準備が完了しました。</p>

      <form action="/api/auth/logout" method="post">
        <button type="submit">ログアウト</button>
      </form>
    </main>
  );
}