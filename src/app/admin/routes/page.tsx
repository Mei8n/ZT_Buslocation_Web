import { redirect } from "next/navigation";

import { RouteEditor } from "../../../components/admin/route-editor";
import { requireCurrentSession } from "../../../lib/auth/session";

export default async function RouteAdminPage() {
  const session = await requireCurrentSession();

  if (session.user.mustChangePassword) {
    redirect("/change-password");
  }

  if (session.user.role !== "ADMIN") {
    redirect("/");
  }

  return (
    <RouteEditor
      displayName={session.user.displayName}
    />
  );
}
