import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/hub-transfer/route";

const mocks = vi.hoisted(() => ({ getSql: vi.fn(), sql: vi.fn() }));
vi.mock("@/lib/db", () => ({ getSql: mocks.getSql }));

const url = "https://letterpress.example/api/hub-transfer";
const dateAt = (offset: number) => new Date(Date.UTC(2026, 9, 1 + offset)).toISOString().slice(0, 10);
const report = (date: string, puzzleId?: string) => ({ date, puzzleId, status: "solved", updatedAt: `${date}T12:00:00.000Z` });
const post = (reports: unknown[]) => POST(new NextRequest(url, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reports }),
}));

afterEach(() => vi.resetAllMocks());

describe("/api/hub-transfer", () => {
  it("round-trips all reports for the latest 60 distinct valid dates", async () => {
    let stored: unknown;
    mocks.getSql.mockReturnValue(mocks.sql);
    mocks.sql.mockImplementation(async (strings: TemplateStringsArray, ...args: string[]) => {
      const query = strings.join("");
      if (query.includes("INSERT INTO hub_transfer_codes")) {
        stored = JSON.parse(args[1]);
        return [{ code: args[0] }];
      }
      if (query.includes("RETURNING reports_json")) return [{ reports_json: stored }];
      return [];
    });

    const dates = Array.from({ length: 61 }, (_, i) => dateAt(i));
    const response = await post([
      ...dates.map((date) => report(date, " standard ")),
      ...dates.map((date) => report(date, "impossible")),
      report(dateAt(60)),
      report(dateAt(60), " x".repeat(64)),
      { ...report(dateAt(61)), status: "invalid" },
    ]);
    expect(response.status).toBe(200);
    const { code, count } = await response.json();
    expect(count).toBe(122);
    const claimed = await GET(new NextRequest(`${url}?code=${code}`));
    expect(claimed.status).toBe(200);
    const { reports } = await claimed.json();
    const retained = dates.slice(1);
    expect(reports).toEqual([
      ...retained.map((date) => report(date, "standard")),
      ...retained.map((date) => report(date, "impossible")),
      report(dateAt(60)),
      report(dateAt(60), " x".repeat(64).trim().slice(0, 64)),
    ]);
  });

  it("returns empty_reports without writing when all input is invalid", async () => {
    mocks.getSql.mockReturnValue(mocks.sql);
    const response = await post([null, report("bad-date")]);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ ok: false, reason: "empty_reports" });
    expect(mocks.sql).not.toHaveBeenCalled();
  });

  it("reports database errors when creating a transfer", async () => {
    mocks.getSql.mockReturnValue(mocks.sql);
    mocks.sql.mockRejectedValue(new Error("write failed"));
    const response = await post([report(dateAt(60), "impossible")]);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ ok: false, reason: "db_error" });
  });
});
