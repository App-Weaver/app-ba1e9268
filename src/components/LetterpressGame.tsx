"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  applySlide,
  computeGolfMedal,
  countLockedTiles,
  createGameState,
  finishProofSheet,
  stampWord,
  undoMove,
} from "@/engine/engine";
import { generateBoard, getLocalDateSeed } from "@/engine/generator";
import type { Axis, Coord, GameState, NudgeHint, ValidWord } from "@/engine/types";
import { findBestNudge, validateSelection } from "@/engine/validator";
import { useAudioHaptics } from "@/hooks/useAudioHaptics";
import { useBoardGesture } from "@/hooks/useBoardGesture";
import { loadSavedGame, saveGameProgress, usePersistence } from "@/hooks/usePersistence";
import { getCurrentTier } from "@/lib/mastery";
import { Board } from "./Board";
import { Header } from "./Header";
import type { BurstEvent } from "./ParticleBurst";
import { ProofSheetModal } from "./ProofSheetModal";
import { StampBar } from "./StampBar";
import { VisualTutorialModal } from "./VisualTutorialModal";

const TUTORIAL_SEEN_KEY = "letterpress_lock_tutorial_seen_v1";

interface LetterpressGameProps {
  initialSeed?: string | null;
  user: { name: string; email: string } | null;
}

function buildInitialGame(seed: string, mode: "daily" | "practice"): GameState {
  const board = generateBoard(seed);
  return createGameState(board, mode);
}

export function LetterpressGame({ initialSeed, user }: LetterpressGameProps) {
  const resolvedSeed = initialSeed?.trim() || getLocalDateSeed();
  const initialMode: "daily" | "practice" = initialSeed?.trim() ? "practice" : "daily";

  const [state, setState] = useState<GameState>(() =>
    buildInitialGame(resolvedSeed, initialMode),
  );
  const [selectedCoords, setSelectedCoords] = useState<Coord[]>([]);
  const [showProofSheet, setShowProofSheet] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [feedbackText, setFeedbackText] = useState<string | null>(null);
  const [nudgeHint, setNudgeHint] = useState<NudgeHint | null>(null);
  const [aiTip, setAiTip] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [shakeLevel, setShakeLevel] = useState<"none" | "sm" | "lg">("none");
  const [recentlyStampedKeys, setRecentlyStampedKeys] = useState<Set<string>>(() => new Set());
  const [bursts, setBursts] = useState<BurstEvent[]>([]);

  const burstIdRef = useRef(0);
  const practiceCounterRef = useRef(1);
  const feedbackTimerRef = useRef<number | null>(null);

  const audio = useAudioHaptics();
  const { metaStats, recordCompletedRun } = usePersistence(Boolean(user));

  // Hydrate saved daily progress from localStorage after mount (skipped for test-* seeds)
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const saved = loadSavedGame(resolvedSeed, initialMode);
      if (saved) {
        setState(saved);
        if (saved.status === "full_press" || saved.status === "proof_sheet") {
          setShowProofSheet(true);
        }
      }
      // Show visual tutorial once for brand-new players (never block deterministic test-* seeds)
      if (!resolvedSeed.startsWith("test-")) {
        try {
          if (window.localStorage.getItem(TUTORIAL_SEEN_KEY) !== "1") {
            setShowTutorial(true);
          }
        } catch {
          // Ignore storage errors
        }
      }
    });
    return () => {
      active = false;
    };
  }, [resolvedSeed, initialMode]);

  const handleCloseTutorial = useCallback(() => {
    setShowTutorial(false);
    try {
      window.localStorage.setItem(TUTORIAL_SEEN_KEY, "1");
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Persist in-progress / completed board state and trigger meta-loop sync on completion
  useEffect(() => {
    saveGameProgress(state);
    if (state.status === "full_press" || state.status === "proof_sheet") {
      recordCompletedRun(state);
    }
  }, [state, recordCompletedRun]);

  const showTempFeedback = useCallback((msg: string) => {
    setFeedbackText(msg);
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedbackText(null);
    }, 2600);
  }, []);

  const selectedValidation = useMemo(() => {
    if (selectedCoords.length === 0) return null;
    return validateSelection(state.grid, selectedCoords);
  }, [state.grid, selectedCoords]);

  const selectedWord: ValidWord | null =
    selectedValidation && selectedValidation.valid ? selectedValidation.word : null;

  const selectedLetters = useMemo(
    () => selectedCoords.map(({ r, c }) => state.grid[r][c].letter).join(""),
    [state.grid, selectedCoords],
  );

  const triggerStampJuice = useCallback(
    (coords: readonly Coord[], multiplier: number, isFullPress: boolean) => {
      // Brief 35ms hit-stop feel before shake & particle burst
      const keys = new Set(coords.map((pt) => `${pt.r},${pt.c}`));
      setRecentlyStampedKeys(keys);

      const centerR = coords.reduce((s, p) => s + p.r, 0) / coords.length;
      const centerC = coords.reduce((s, p) => s + p.c, 0) / coords.length;
      const id = ++burstIdRef.current;

      window.setTimeout(() => {
        setShakeLevel(isFullPress || multiplier >= 2 ? "lg" : "sm");
        setBursts((prev) => [
          ...prev,
          {
            id,
            xPct: ((centerC + 0.5) / 5) * 100,
            yPct: ((centerR + 0.5) / 5) * 100,
            brass: multiplier >= 2 || isFullPress,
          },
        ]);
      }, 35);

      window.setTimeout(() => {
        setShakeLevel("none");
      }, 280);

      window.setTimeout(() => {
        setRecentlyStampedKeys(new Set());
        setBursts((prev) => prev.filter((b) => b.id !== id));
      }, 520);
    },
    [],
  );

  const handleCommitSlide = useCallback(
    (axis: Axis, index: number, delta: number) => {
      setSelectedCoords([]);
      setNudgeHint(null);
      setAiTip(null);
      setState((prev) => {
        const res = applySlide(prev, axis, index, delta);
        if (!res.moved) return prev;
        if (res.state.status === "proof_sheet") {
          setShowProofSheet(true);
        }
        return res.state;
      });
    },
    [],
  );

  const handleTapTile = useCallback(
    (r: number, c: number) => {
      if (state.status !== "playing" && state.status !== "final_stamp") return;

      // Find all valid words containing (r, c)
      const matchingWords = state.validWords.filter((vw) =>
        vw.coords.some((pt) => pt.r === r && pt.c === c),
      );

      if (matchingWords.length > 0) {
        // Cycle through overlapping valid words on repeated taps
        const currentKey = selectedCoords.map((pt) => `${pt.r},${pt.c}`).join("|");
        const currentIdx = matchingWords.findIndex(
          (vw) => vw.coords.map((pt) => `${pt.r},${pt.c}`).join("|") === currentKey,
        );
        const nextWord = matchingWords[(currentIdx + 1) % matchingWords.length];
        setSelectedCoords([...nextWord.coords]);
        audio.playDetentTick();
        return;
      }

      // Manual tile-by-tile selection fallback (so players can test any straight path)
      setSelectedCoords((prev) => {
        const alreadyIdx = prev.findIndex((pt) => pt.r === r && pt.c === c);
        if (alreadyIdx !== -1) {
          return prev.slice(0, alreadyIdx);
        }
        if (prev.length >= 5) return [{ r, c }];
        return [...prev, { r, c }];
      });
      audio.playDetentTick();
    },
    [state.status, state.validWords, selectedCoords, audio],
  );

  const handleStamp = useCallback(() => {
    if (selectedCoords.length === 0) return;
    const res = stampWord(state, selectedCoords);
    if (!res.stamped || !res.record) {
      audio.playReject();
      showTempFeedback(res.reason ?? "Select a valid 3–5 letter word.");
      return;
    }

    setState(res.state);
    setSelectedCoords([]);
    setNudgeHint(null);
    setAiTip(null);

    const isFullPress = res.state.status === "full_press";
    triggerStampJuice(res.record.coords, res.record.multiplier, isFullPress);

    if (isFullPress) {
      audio.playFullPress();
      window.setTimeout(() => setShowProofSheet(true), 240);
    } else {
      audio.playStampThud(res.record.multiplier, res.state.stampedWords.length);
      if (res.state.status === "proof_sheet") {
        window.setTimeout(() => setShowProofSheet(true), 240);
      }
    }
  }, [selectedCoords, state, audio, showTempFeedback, triggerStampJuice]);

  const handleUndo = useCallback(() => {
    setSelectedCoords([]);
    setNudgeHint(null);
    setAiTip(null);
    setShowProofSheet(false);
    setState((prev) => undoMove(prev));
    audio.playDetentTick();
  }, [audio]);

  const handleCycleWord = useCallback(() => {
    if (state.validWords.length === 0) return;
    const currentKey = selectedCoords.map((pt) => `${pt.r},${pt.c}`).join("|");
    const currentIdx = state.validWords.findIndex(
      (vw) => vw.coords.map((pt) => `${pt.r},${pt.c}`).join("|") === currentKey,
    );
    const next = state.validWords[(currentIdx + 1) % state.validWords.length];
    setSelectedCoords([...next.coords]);
    audio.playDetentTick();
  }, [state.validWords, selectedCoords, audio]);

  const handleFinishProofSheet = useCallback(() => {
    setSelectedCoords([]);
    setState((prev) => finishProofSheet(prev));
    setShowProofSheet(true);
  }, []);

  const handleNudge = useCallback(() => {
    if (state.status !== "playing" && state.status !== "final_stamp") return;
    setAiTip(null);

    // If a valid word is already aligned and not yet selected, select it first;
    // tapping Nudge again (or when no word is aligned) highlights the best slide lane!
    if (state.validWords.length > 0 && selectedCoords.length === 0) {
      const top = state.validWords[0];
      setNudgeHint(null);
      setSelectedCoords([...top.coords]);
      showTempFeedback(`Ready to stamp: ${top.word} (+${top.totalPoints} pts) — tap Nudge again for a slide hint`);
      audio.playDetentTick();
      return;
    }

    const best = findBestNudge(state.grid);
    if (!best) {
      showTempFeedback("Try sliding an open row or column to reshuffle letters.");
      return;
    }

    setSelectedCoords([]);
    setNudgeHint(best);
    const laneName = best.axis === "row" ? `Row ${best.index + 1}` : `Col ${best.index + 1}`;
    const dir =
      best.axis === "row"
        ? best.delta > 0
          ? "right →"
          : "left ←"
        : best.delta > 0
          ? "down ↓"
          : "up ↑";
    const steps = Math.abs(best.delta);
    showTempFeedback(
      `Nudge: Slide ${laneName} ${dir} ${steps === 1 ? "1 tile" : `${steps} tiles`} for ${best.word}`,
    );
    audio.playDetentTick();
  }, [state, selectedCoords.length, audio, showTempFeedback]);

  const startPracticeBoard = useCallback(() => {
    const stamp = `${getLocalDateSeed()}-p${Date.now().toString(36).slice(-4)}${practiceCounterRef.current++}`;
    setSelectedCoords([]);
    setNudgeHint(null);
    setAiTip(null);
    setFeedbackText(null);
    setShowProofSheet(false);
    setState(buildInitialGame(stamp, "practice"));
  }, []);

  const handleSwitchMode = useCallback(
    (targetMode: "daily" | "practice") => {
      if (targetMode === "practice") {
        startPracticeBoard();
        return;
      }
      const dailySeed = getLocalDateSeed();
      setSelectedCoords([]);
      setAiTip(null);
      setFeedbackText(null);
      setShowProofSheet(false);
      const saved = loadSavedGame(dailySeed, "daily");
      setState(saved ?? buildInitialGame(dailySeed, "daily"));
    },
    [startPracticeBoard],
  );

  const handleRequestAiTip = useCallback(async () => {
    setAiLoading(true);
    setFeedbackText(null);
    try {
      const res = await fetch("/api/ai/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "hint",
          seed: state.seed,
          lockedTiles: countLockedTiles(state.grid),
          slidesRemaining: state.slidesRemaining,
          score: state.score,
          intersections: state.totalIntersections,
          stampedWords: state.stampedWords.map((w) => w.word),
          openValidWordsCount: state.validWords.length,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok: true; output: string }
        | { ok: false; message: string }
        | null;
      if (data?.ok) {
        setAiTip(data.output);
      } else {
        setAiTip(data?.message ?? "AI tips are unavailable right now.");
      }
    } catch {
      setAiTip("Could not reach the AI compositor advisor.");
    } finally {
      setAiLoading(false);
    }
  }, [state]);

  const {
    boardRef,
    dragState,
    handleTilePointerDown,
    handleTilePointerMove,
    handleTilePointerUp,
    handleTilePointerCancel,
  } = useBoardGesture({
    grid: state.grid,
    canSlide: state.status === "playing",
    onCommitSlide: handleCommitSlide,
    onTapTile: handleTapTile,
    onDetentTick: audio.playDetentTick,
  });

  const lockedCount = countLockedTiles(state.grid);
  const currentTier = getCurrentTier(metaStats);
  const liveMedal = computeGolfMedal(state.slidesUsed, state.parSlides);
  const liveMedalLabel =
    liveMedal === "gold" ? "Gold" : liveMedal === "silver" ? "Silver" : "Bronze";
  const liveMedalClass =
    liveMedal === "gold"
      ? "bg-[#d49a3a]/20 text-[#7d5111]"
      : liveMedal === "silver"
        ? "bg-[#8a8f98]/20 text-[#424750]"
        : "bg-[#b06b3b]/20 text-[#6e3d1c]";

  return (
    <main className="mx-auto flex h-dvh w-full max-w-md flex-col justify-between overflow-hidden overscroll-none px-3.5 py-2.5 sm:py-4">
      <Header
        mode={state.mode}
        seed={state.seed}
        muted={audio.muted}
        onToggleMute={audio.toggleMute}
        onOpenTutorial={() => setShowTutorial(true)}
        onSwitchMode={handleSwitchMode}
        user={user}
      />

      {/* Compact HUD Strip */}
      <section
        aria-label="Puzzle status"
        className="my-1.5 grid grid-cols-3 gap-2 rounded-xl border border-[#dfd3c2] bg-[#faf5ec] px-3 py-2 shadow-2xs"
      >
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-semibold tracking-wider text-[#7c6d5f] uppercase">
              Slides
            </span>
            <span
              data-testid="golf-medal"
              className={`rounded px-1.5 py-0.2 text-[9px] font-bold uppercase ${liveMedalClass}`}
            >
              {liveMedalLabel}
            </span>
          </div>
          <span className="font-mono text-lg leading-tight font-bold text-[#231e1a]">
            <span data-testid="slides-used">{state.slidesUsed}</span>
            <span className="ml-1 text-[11px] font-normal text-[#8b7b6c]">
              / Par {state.parSlides}
            </span>
          </span>
        </div>

        <div className="flex flex-col items-center">
          <span className="text-[10px] font-semibold tracking-wider text-[#7c6d5f] uppercase">
            Locked
          </span>
          <span className="font-mono text-lg leading-tight font-bold text-[#231e1a]">
            {lockedCount}
            <span className="text-xs font-normal text-[#8b7b6c]">/25</span>
          </span>
        </div>

        <div className="flex flex-col items-end">
          <span className="text-[10px] font-semibold tracking-wider text-[#7c6d5f] uppercase">
            {currentTier.title}
          </span>
          <span className="font-mono text-lg leading-tight font-bold text-[#231e1a]">
            {state.score}
            <span className="ml-0.5 text-[10px] font-semibold text-[#8b7b6c]">pts</span>
          </span>
        </div>
      </section>

      {/* Center 5x5 Cast-Iron Letterpress Frame */}
      <div className="flex flex-1 items-center justify-center py-1">
        <Board
          boardRef={boardRef}
          grid={state.grid}
          validWords={state.validWords}
          selectedCoords={selectedCoords}
          recentlyStampedKeys={recentlyStampedKeys}
          dragState={dragState}
          nudgeHint={nudgeHint}
          shakeLevel={shakeLevel}
          bursts={bursts}
          onTilePointerDown={handleTilePointerDown}
          onTilePointerMove={handleTilePointerMove}
          onTilePointerUp={handleTilePointerUp}
          onTilePointerCancel={handleTilePointerCancel}
        />
      </div>

      {/* Lower Thumb-Zone Stamp Bar & Action Controls */}
      <StampBar
        status={state.status}
        slidesUsed={state.slidesUsed}
        parSlides={state.parSlides}
        selectedWord={selectedWord}
        selectedLetters={selectedLetters}
        validWordsCount={state.validWords.length}
        canUndo={state.history.length > 0}
        feedbackText={feedbackText}
        aiTip={aiTip}
        aiLoading={aiLoading}
        onStamp={handleStamp}
        onClearSelection={() => setSelectedCoords([])}
        onUndo={handleUndo}
        onCycleWord={handleCycleWord}
        onFinishProofSheet={handleFinishProofSheet}
        onNudge={handleNudge}
        onRequestAiTip={() => void handleRequestAiTip()}
        onNewPractice={startPracticeBoard}
        onOpenProofSheet={() => setShowProofSheet(true)}
      />

      {showProofSheet && (state.status === "full_press" || state.status === "proof_sheet") && (
        <ProofSheetModal
          state={state}
          metaStats={metaStats}
          onClose={() => setShowProofSheet(false)}
          onPlayAgain={startPracticeBoard}
        />
      )}

      {showTutorial && <VisualTutorialModal onClose={handleCloseTutorial} />}
    </main>
  );
}
