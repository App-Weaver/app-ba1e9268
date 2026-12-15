import { LetterpressGame } from "@/components/LetterpressGame";
import { getServerSession } from "@/lib/auth/server";

export default async function Home({ searchParams }: PageProps<"/">) {
  const [params, session] = await Promise.all([searchParams, getServerSession()]);
  const seedParam = typeof params.seed === "string" ? params.seed : null;

  return (
    <LetterpressGame
      initialSeed={seedParam}
      user={
        session
          ? {
              name: session.user.name,
              email: session.user.email,
            }
          : null
      }
    />
  );
}
