import { NextResponse } from "next/server";
import { runAppAi } from "@/lib/app-ai";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    kind?: unknown;
    seed?: unknown;
    lockedTiles?: unknown;
    slidesRemaining?: unknown;
    score?: unknown;
    intersections?: unknown;
    stampedWords?: unknown;
    openValidWordsCount?: unknown;
  } | null;

  if (!body || (body.kind !== "critique" && body.kind !== "hint")) {
    return NextResponse.json({ ok: false, message: "Invalid AI request." }, { status: 400 });
  }

  const locked = typeof body.lockedTiles === "number" ? Math.round(body.lockedTiles) : 0;
  const slidesLeft = typeof body.slidesRemaining === "number" ? Math.round(body.slidesRemaining) : 0;
  const score = typeof body.score === "number" ? Math.round(body.score) : 0;
  const intersections = typeof body.intersections === "number" ? Math.round(body.intersections) : 0;
  const openCount =
    typeof body.openValidWordsCount === "number" ? Math.round(body.openValidWordsCount) : 0;
  const words = Array.isArray(body.stampedWords)
    ? body.stampedWords
        .filter((w): w is string => typeof w === "string" && /^[A-Z]{3,5}$/.test(w))
        .slice(0, 15)
    : [];

  const safeSeed =
    typeof body.seed === "string"
      ? body.seed.replace(/[^A-Za-z0-9._:-]/g, "").slice(0, 40)
      : "press";

  if (body.kind === "critique") {
    const input = [
      `Puzzle seed: ${safeSeed}`,
      `Tiles locked: ${locked}/25`,
      `Slides remaining: ${slidesLeft}`,
      `Score: ${score}`,
      `Brass intersections: ${intersections}`,
      `Stamped words: ${words.length > 0 ? words.join(", ") : "None"}`,
    ].join("\n");

    const result = await runAppAi({
      operation: "summarize",
      input,
      instructions:
        "Write a crisp 1-2 sentence vintage letterpress printshop review of this puzzle run. Praise efficiency or brass intersections, or suggest one concrete tactical focus for next run. Plain text only.",
      maxOutputTokens: 100,
      idempotencyKey: `critique:${safeSeed}:${locked}:${score}`,
    });

    if (!result.ok) {
      return NextResponse.json({ ok: false, code: result.code, message: result.message }, { status: result.status });
    }
    return NextResponse.json({ ok: true, output: result.output });
  }

  const hintInput = [
    `Tiles locked so far: ${locked}/25`,
    `Slides remaining: ${slidesLeft}`,
    `Currently aligned valid words on board: ${openCount}`,
    `Brass intersections so far: ${intersections}`,
    `Words already stamped: ${words.length > 0 ? words.join(", ") : "None"}`,
  ].join("\n");

  const result = await runAppAi({
    operation: "extract",
    input: hintInput,
    instructions:
      "Give one short tactical tip (max 25 words) for a 5x5 Skip-Wrap word-sliding puzzle player deciding whether to stamp now or keep lanes open. Plain text only.",
    maxOutputTokens: 64,
    idempotencyKey: `hint:${safeSeed}:${locked}:${slidesLeft}:${openCount}`,
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, code: result.code, message: result.message }, { status: result.status });
  }
  return NextResponse.json({ ok: true, output: result.output });
}
