import { redirect } from "next/navigation";
import { requireCurrentSession } from "../../lib/auth/session";
import ChangePasswordForm from "./change-password-form";

export default async function ChangePasswordPage() {
  const session = await requireCurrentSession();

  if (!session.user.mustChangePassword) {
    redirect("/");
  }

  return (
    <main>
      <h1>初回パスワード変更</h1>
      <p>
        セキュリティのため、仮パスワードを変更してください。
      </p>
      <ChangePasswordForm />
    </main>
  );
}