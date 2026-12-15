"use client";

import type { CSSProperties } from "react";

export interface BurstEvent {
  readonly id: number;
  readonly xPct: number;
  readonly yPct: number;
  readonly brass: boolean;
}

const VECTORS = [
  { tx: "-28px", ty: "-26px" },
  { tx: "28px", ty: "-24px" },
  { tx: "-32px", ty: "12px" },
  { tx: "32px", ty: "14px" },
  { tx: "0px", ty: "-34px" },
  { tx: "-16px", ty: "28px" },
  { tx: "18px", ty: "26px" },
  { tx: "0px", ty: "32px" },
];

export function ParticleBurst({ bursts }: { bursts: readonly BurstEvent[] }) {
  if (bursts.length === 0) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
      {bursts.map((burst) => (
        <div
          key={burst.id}
          className="absolute"
          style={{ left: `${burst.xPct}%`, top: `${burst.yPct}%` }}
        >
          {VECTORS.map((v, idx) => (
            <span
              key={idx}
              className={`animate-particle absolute block h-2 w-2 rounded-full ${
                burst.brass
                  ? idx % 2 === 0
                    ? "bg-[#e3ab44]"
                    : "bg-[#9e3b24]"
                  : idx % 2 === 0
                    ? "bg-[#9e3b24]"
                    : "bg-[#3d352e]"
              }`}
              style={
                {
                  "--tx": v.tx,
                  "--ty": v.ty,
                } as CSSProperties
              }
            />
          ))}
        </div>
      ))}
    </div>
  );
}
