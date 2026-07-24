import { redirect } from "next/navigation";
import { getCurrentSession } from "../../lib/auth/session";
import LoginForm from "./login-form";

export default async function LoginPage() {
  const session = await getCurrentSession();

  if (session) {
    redirect(
      session.user.mustChangePassword
        ? "/change-password"
        : "/",
    );
  }

  return (
    <main>
      <h1>ZT Bus Location</h1>
      <h2>ログイン</h2>
      <LoginForm />
    </main>
  );
}