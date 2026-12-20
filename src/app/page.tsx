import { LetterpressGame } from "@/components/LetterpressGame";
import { getServerSession } from "@/lib/auth/server";

export default async function Home({ searchParams }: PageProps<"/">) {
  const [params, session] = await Promise.all([searchParams, getServerSession()]);
  const seedParam = typeof params.seed === "string" ? params.seed : null;
  const archiveParam = typeof params.archive === "string" ? params.archive : null;
  const variantParam = typeof params.variant === "string" ? params.variant : null;

  return (
    <LetterpressGame
      initialSeed={seedParam}
      initialArchiveDate={archiveParam}
      initialArchiveVariant={variantParam}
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
