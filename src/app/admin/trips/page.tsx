import { redirect } from "next/navigation";

import { TripEditor } from "../../../components/admin/trip-editor";
import { requireCurrentSession } from "../../../lib/auth/session";

export default async function TripAdminPage() {
  const session = await requireCurrentSession();

  if (session.user.mustChangePassword) {
    redirect("/change-password");
  }

  if (session.user.role !== "ADMIN") {
    redirect("/");
  }

  return <TripEditor displayName={session.user.displayName} />;
}
