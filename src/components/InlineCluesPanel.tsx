"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BookText, Eye, EyeOff, Maximize2 } from "lucide-react";
import { getSolutionClues } from "@/engine/generator";
import type { GameState, SolutionClue } from "@/engine/types";

interface InlineCluesPanelProps {
  state: GameState;
  unlockedClueKeys: ReadonlySet<string>;
  onRequestRevealClue: (clue: SolutionClue) => void;
  onExpandModal: () => void;
}

type ClueFilter = "all" | "across" | "down";

export function InlineCluesPanel({
  state,
  unlockedClueKeys,
  onRequestRevealClue,
  onExpandModal,
}: InlineCluesPanelProps) {
  const isComplete = state.status === "full_press" || state.status === "proof_sheet";
  const [filter, setFilter] = useState<ClueFilter>("all");
  const [hiddenUnlockedKeys, setHiddenUnlockedKeys] = useState<Set<string>>(() => new Set());
  const containerRef = useRef<HTMLElement | null>(null);
  const [compactButtonMode, setCompactButtonMode] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const evaluateSpace = (height: number) => {
      if (height <= 0) return;
      const rootFontSize =
        Number.parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
      // Require enough vertical space for the Definitions header plus at least 2 clue rows
      const minHeightForInline = Math.max(125, Math.round(rootFontSize * 8));
      setCompactButtonMode(height < minHeightForInline);
    };

    evaluateSpace(el.getBoundingClientRect().height);

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        evaluateSpace(entry.contentRect.height);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const clues = useMemo(() => getSolutionClues(state.solutionGrid), [state.solutionGrid]);
  const acrossCount = useMemo(
    () => clues.filter((c) => c.direction === "across").length,
    [clues],
  );
  const downCount = useMemo(() => clues.filter((c) => c.direction === "down").length, [clues]);

  const visibleClues = useMemo(() => {
    if (filter === "across") return clues.filter((c) => c.direction === "across");
    if (filter === "down") return clues.filter((c) => c.direction === "down");
    return clues;
  }, [clues, filter]);

  function toggleReveal(clue: SolutionClue) {
    const key = `${clue.direction}-${clue.index}`;
    if (!unlockedClueKeys.has(key)) {
      onRequestRevealClue(clue);
      return;
    }
    setHiddenUnlockedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function formatProgressMask(clue: SolutionClue): string {
    const chars: string[] = [];
    for (let i = 0; i < 5; i++) {
      const tile =
        clue.direction === "across"
          ? state.grid[clue.index - 1]?.[i]
          : state.grid[i]?.[clue.index - 1];
      if (tile?.locked && tile.letter === clue.word[i]) {
        chars.push(tile.letter);
      } else {
        chars.push("_");
      }
    }
    return chars.join("");
  }

  if (clues.length === 0) return null;

  return (
    <section
      ref={containerRef}
      aria-label="Word definitions"
      data-testid="inline-clues-panel"
      className={`order-4 my-1 flex min-h-0 flex-1 flex-col overflow-hidden lg:order-none lg:my-0 ${
        compactButtonMode
          ? "justify-center"
          : "rounded-xl border border-[#dfd3c2] bg-[#faf5ec] shadow-2xs lg:rounded-2xl lg:shadow-xs"
      }`}
    >
      {compactButtonMode ? (
        <button
          type="button"
          data-testid="open-definitions-button"
          onClick={onExpandModal}
          className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl border border-[#d6c9b8] bg-[#faf5ec] px-3 py-1.5 text-xs font-bold text-[#231e1a] shadow-2xs transition hover:bg-[#efe6d8] active:scale-[0.98]"
        >
          <span className="flex items-center gap-1.5">
            <BookText className="h-3.5 w-3.5 text-[#9e3b24]" />
            <span>Definitions</span>
          </span>
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#6e6053]">
            <span>{clues.length} clues</span>
            <Maximize2 className="h-3 w-3" />
          </span>
        </button>
      ) : (
        <>
          {/* Compact Header & Direction Tabs */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-[#e8dece] px-2.5 py-1 lg:px-4 lg:py-2.5 2xl:px-5 2xl:py-3 3xl:px-6 3xl:py-3.5">
        <div className="flex items-center gap-1.5">
          <BookText className="h-3.5 w-3.5 text-[#9e3b24] lg:h-4 lg:w-4 2xl:h-4.5 2xl:w-4.5" />
          <span className="text-[11px] font-bold tracking-wider text-[#231e1a] uppercase lg:text-xs 2xl:text-sm">
            Definitions
          </span>
        </div>

        <div className="flex items-center gap-1">
          <div
            role="tablist"
            aria-label="Filter definitions"
            className="flex items-center rounded-lg bg-[#efe6d8] p-0.5 text-[10px] font-bold lg:text-[11px]"
          >
            {(
              [
                { id: "all", label: `All (${clues.length})` },
                { id: "across", label: `Across (${acrossCount})` },
                { id: "down", label: `Down (${downCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filter === tab.id}
                data-testid={`inline-clues-tab-${tab.id}`}
                onClick={() => setFilter(tab.id)}
                className={`rounded-md px-1.5 py-0.5 transition active:scale-95 lg:px-2 lg:py-1 ${
                  filter === tab.id
                    ? "bg-[#231e1a] text-[#f4ede2]"
                    : "text-[#6d5f52] hover:text-[#231e1a]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onExpandModal}
            aria-label="Expand definitions sheet"
            title="Expand definitions"
            className="flex h-6 w-6 items-center justify-center rounded-md text-[#6e6053] transition hover:bg-[#ece2d2] active:scale-95 lg:h-7 lg:w-7"
          >
            <Maximize2 className="h-3 w-3 lg:h-3.5 lg:w-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Definitions List */}
      <ul className="min-h-0 flex-1 divide-y divide-[#ede4d6] overflow-y-auto overscroll-contain px-2.5 pt-1 pb-2 lg:px-4 lg:py-2 2xl:px-5 2xl:py-2.5 3xl:px-6 3xl:py-3">
        {visibleClues.map((clue) => {
          const key = `${clue.direction}-${clue.index}`;
          const isUnlocked = unlockedClueKeys.has(key);
          const showWord = isComplete || (isUnlocked && !hiddenUnlockedKeys.has(key));
          const isAcross = clue.direction === "across";

          return (
            <li
              key={key}
              data-testid={`inline-clue-${key}`}
              className="flex items-center justify-between gap-2 py-1.5 text-xs lg:py-2 2xl:py-2.5 3xl:py-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 leading-snug lg:gap-x-2">
                  <span
                    className={`shrink-0 rounded px-1 py-0.2 font-mono text-[10px] font-bold lg:px-1.5 lg:text-[11px] 2xl:text-xs 3xl:text-sm ${
                      isAcross
                        ? "bg-[#9e3b24]/12 text-[#9e3b24]"
                        : "bg-[#b87b22]/15 text-[#7d5111]"
                    }`}
                  >
                    {clue.index}
                    {isAcross ? "A" : "D"}
                  </span>
                  <span className="shrink-0 font-mono text-[10px] font-bold tracking-widest text-[#5e5145] lg:text-xs 2xl:text-sm 3xl:text-base">
                    {showWord ? clue.word : formatProgressMask(clue)}
                  </span>
                  {isUnlocked && !isComplete && (
                    <span className="shrink-0 rounded bg-[#9e3b24]/10 px-1 py-0.2 font-mono text-[9px] font-bold text-[#9e3b24]">
                      0 pts
                    </span>
                  )}
                  <span className="text-[11px] text-[#3a3027] lg:text-[13px] 2xl:text-sm 3xl:text-base">{clue.definition}</span>
                </div>
              </div>

              {!isComplete && (
                <button
                  type="button"
                  data-testid={`inline-clue-peek-${key}`}
                  onClick={() => toggleReveal(clue)}
                  title={
                    showWord
                      ? "Hide answer"
                      : isUnlocked
                        ? "Show answer"
                        : "Reveal answer (0 pts for this word)"
                  }
                  aria-label={
                    showWord
                      ? `Hide ${key} answer`
                      : isUnlocked
                        ? `Show ${key} answer`
                        : `Reveal ${key} answer`
                  }
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[#e3d7c6] bg-white/80 text-[#6e6053] transition hover:bg-[#efe6d8] active:scale-95 lg:h-7 lg:w-7"
                >
                  {showWord ? <EyeOff className="h-3 w-3 lg:h-3.5 lg:w-3.5" /> : <Eye className="h-3 w-3 lg:h-3.5 lg:w-3.5" />}
                </button>
              )}
            </li>
          );
        })}
      </ul>
        </>
      )}
    </section>
  );
}
