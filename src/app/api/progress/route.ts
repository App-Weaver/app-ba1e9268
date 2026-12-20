import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth/server";
import { getSql } from "@/lib/db";
import { parseProgressMutation, type ProgressCollection } from "@/lib/progress";
import { ensureProgressSchema, readProgress, saveProgress } from "@/lib/progress-store";

const collections: readonly ProgressCollection[] = ["checkpoints", "recoveries", "completions", "fields"];
const maxBodyBytes = 1024 * 1024;

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function progressOwner(request: Request): Promise<{ owner: string; linkedFrom?: string } | NextResponse> {
  let session;
  try {
    session = await getServerSession({ strictFirebaseLinkLookup: true });
  } catch {
    return reply({ error: "Could not resolve progress account." }, 503);
  }
  if (!session) return reply({ error: "Unauthorized" }, 401);
  const isFirebase = session.session.id.startsWith("firebase:");
  if (request.headers.has("authorization") && !isFirebase) return reply({ error: "Unauthorized" }, 401);
  const firebaseId = isFirebase ? session.user.linkedUserIds?.[1] : undefined;
  return {
    owner: `${isFirebase && !firebaseId ? "firebase" : "neon"}:${session.user.id}`,
    ...(firebaseId ? { linkedFrom: `firebase:${firebaseId}` } : {}),
  };
}

export async function GET(request: Request) {
  const account = await progressOwner(request);
  if (account instanceof NextResponse) return account;

  const params = new URL(request.url).searchParams;
  const collection = collections.find((value) => value === (params.get("collection") ?? "checkpoints"));
  const cursor = params.get("cursor") ?? "0";
  if (!collection || !/^\d{1,19}$/.test(cursor) || BigInt(cursor) > BigInt("9223372036854775807")) {
    return reply({ error: "Invalid progress collection or cursor." }, 400);
  }

  try {
    const sql = getSql();
    if (!sql) return reply({ error: "Progress database not configured." }, 503);
    await ensureProgressSchema(sql);
    const page = await readProgress(sql, account.owner, collection, cursor);
    const items = collection === "fields" && params.get("includeHubDaily") !== "1"
      ? page.items.filter(({ value }) => value?.scope !== "hubDaily")
      : page.items;
    return reply({ ...page, items, ...account });
  } catch {
    return reply({ error: "Could not load progress." }, 500);
  }
}

export async function POST(request: Request) {
  const account = await progressOwner(request);
  if (account instanceof NextResponse) return account;
  const { owner } = account;
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return reply({ error: "Expected application/json." }, 415);
  }

  let body: unknown;
  try {
    const reader = request.body?.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let text = "";
    let bytes = 0;
    if (reader) {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > maxBodyBytes) {
          await reader.cancel();
          return reply({ error: "Progress payload exceeds 1 MiB." }, 413);
        }
        text += decoder.decode(chunk.value, { stream: true });
      }
    }
    body = JSON.parse(text + decoder.decode());
  } catch {
    return reply({ error: "Invalid progress payload." }, 400);
  }
  if (body && typeof body === "object" && "expectedOwner" in body) {
    if (typeof body.expectedOwner !== "string") {
      return reply({ error: "Invalid expected owner." }, 400);
    }
    if (body.expectedOwner !== owner) return reply({ outcome: "owner_mismatch", owner }, 409);
  }
  const mutation = parseProgressMutation(body);
  if (!mutation) return reply({ error: "Invalid progress payload." }, 400);

  try {
    const sql = getSql();
    if (!sql) return reply({ error: "Progress database not configured." }, 503);
    await ensureProgressSchema(sql);
    const result = await saveProgress(sql, owner, mutation);
    return reply(result, result.outcome === "conflict" ? 409 : 200);
  } catch {
    return reply({ error: "Could not save progress." }, 500);
  }
}
