import { StatsView } from "@/components/StatsView";
import { getServerSession } from "@/lib/auth/server";

export default async function StatsPage() {
  const session = await getServerSession();
  return <StatsView isSignedIn={Boolean(session)} />;
}
