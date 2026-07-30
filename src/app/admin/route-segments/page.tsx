import { redirect } from "next/navigation";

import { RouteSegmentEditor } from "../../../components/admin/route-segment-editor";
import { requireCurrentSession } from "../../../lib/auth/session";

export default async function RouteSegmentAdminPage() {
  const session = await requireCurrentSession();

  if (session.user.mustChangePassword) {
    redirect("/change-password");
  }

  if (session.user.role !== "ADMIN") {
    redirect("/");
  }

  return (
    <RouteSegmentEditor
      displayName={session.user.displayName}
    />
  );
}
