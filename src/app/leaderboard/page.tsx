import { LeaderboardView } from "@/components/LeaderboardView";
import { getServerSession } from "@/lib/auth/server";

export default async function LeaderboardPage() {
  const session = await getServerSession();
  return <LeaderboardView defaultPlayerName={session?.user.name ?? ""} />;
}
