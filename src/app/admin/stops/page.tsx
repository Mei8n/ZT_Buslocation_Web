import { redirect } from "next/navigation";

import { StopEditor } from "../../../components/admin/stop-editor";
import { requireCurrentSession } from "../../../lib/auth/session";

export default async function StopAdminPage() {
  const session = await requireCurrentSession();

  if (session.user.mustChangePassword) {
    redirect("/change-password");
  }

  if (session.user.role !== "ADMIN") {
    redirect("/");
  }

  return <StopEditor displayName={session.user.displayName} />;
}
