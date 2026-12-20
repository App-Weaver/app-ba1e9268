"use client";

import { useState } from "react";
import { isEmbeddedInHub, type GameProgressReport } from "@/lib/hub-bridge";

interface HubTransferCardProps {
  reports: GameProgressReport[];
}

interface TransferResult {
  code: string;
  deepLink: string;
  count: number;
}

export function HubTransferCard({ reports }: HubTransferCardProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TransferResult | null>(null);
  const [copied, setCopied] = useState(false);

  if (isEmbeddedInHub() || reports.length === 0) {
    return null;
  }
  const dayCount = new Set(reports.map((report) => report.date)).size;

  async function handleGenerate() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/hub-transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reports }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        code?: string;
        deepLink?: string;
        count?: number;
      };
      if (!res.ok || !data.ok || !data.code || !data.deepLink) {
        setError("Could not generate transfer code. Please try again.");
        return;
      }
      setResult({
        code: data.code,
        deepLink: data.deepLink,
        count: data.count ?? reports.length,
      });
    } catch {
      setError("Network error while creating transfer code.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCopy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <section className="rounded-2xl border border-[#d6c9b8] bg-[#fffcf7] p-4 shadow-2xs">
      <h2 className="text-sm font-extrabold tracking-tight text-[#231e1a]">
        Transfer to The Margin
      </h2>
      <p className="mt-1 text-xs text-[#6f6053]">
        Move your browser history ({dayCount} {dayCount === 1 ? "day" : "days"}) into
        The Margin app without creating an account.
      </p>

      {result ? (
        <div className="mt-3 flex flex-col gap-2">
          <div className="flex items-center justify-between rounded-xl border border-[#d6c9b8] bg-[#f7f1e6] px-3 py-2">
            <span className="font-mono text-base font-extrabold tracking-[0.25em] text-[#231e1a]">
              {result.code}
            </span>
            <button
              type="button"
              onClick={() => void handleCopy(result.code)}
              className="rounded-lg border border-[#d6c9b8] bg-white px-2.5 py-1 text-xs font-bold text-[#231e1a]"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={result.deepLink}
              className="inline-flex items-center justify-center rounded-xl bg-[#9e3b24] px-3 py-1.5 text-xs font-bold text-white"
            >
              Open in The Margin
            </a>
            <span className="text-[11px] text-[#7c6d5f]">
              One-time code expires in 10 minutes.
            </span>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-1.5">
          {error && <p className="text-xs font-medium text-[#b91c1c]">{error}</p>}
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGenerate()}
            className="inline-flex w-fit items-center justify-center rounded-xl border border-[#d6c9b8] bg-[#f7f1e6] px-3 py-1.5 text-xs font-bold text-[#231e1a] transition hover:bg-[#efe6d8] disabled:opacity-50"
          >
            {loading ? "Generating code…" : "Generate 10-Min Transfer Code"}
          </button>
        </div>
      )}
    </section>
  );
}
