import { redirect } from "next/navigation";

import { ServiceCalendarEditor } from "../../../components/admin/service-calendar-editor";
import { requireCurrentSession } from "../../../lib/auth/session";

export default async function ServiceCalendarAdminPage() {
  const session = await requireCurrentSession();

  if (session.user.mustChangePassword) {
    redirect("/change-password");
  }

  if (session.user.role !== "ADMIN") {
    redirect("/");
  }

  return (
    <ServiceCalendarEditor
      displayName={session.user.displayName}
    />
  );
}
