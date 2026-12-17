import { SettingsView } from "@/components/SettingsView";
import { getServerSession } from "@/lib/auth/server";

export default async function SettingsPage() {
  const session = await getServerSession();
  const user = session?.user
    ? { name: session.user.name ?? "", email: session.user.email ?? "" }
    : null;
  return <SettingsView user={user} />;
}
