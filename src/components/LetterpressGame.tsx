"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight, Pause, Play, Printer, Shuffle, Sun } from "lucide-react";
import {
  applySlide,
  computeGolfMedal,
  countLockedTiles,
  createGameState,
  finishProofSheet,
  recordNudgeUsed,
  revealClue,
  stampWord,
  undoMove,
} from "@/engine/engine";
import { generateBoard, getLocalDateSeed } from "@/engine/generator";
import { skipWrapGrid } from "@/engine/skipWrap";
import {
  NUDGE_SCORE_PENALTY,
  type Axis,
  type Coord,
  type GameState,
  type GameVariant,
  type NudgeHint,
  type SolutionClue,
  type ValidWord,
} from "@/engine/types";
import { findAlignedSolutionWord, findBestNudge, validateSelection } from "@/engine/validator";
import { useAudioHaptics } from "@/hooks/useAudioHaptics";
import { useBoardGesture } from "@/hooks/useBoardGesture";
import {
  getRunKey,
  loadRecoverableGames,
  loadActivePracticeSeed,
  loadSavedGame,
  readLocalRecoveredRuns,
  saveGameProgress,
  usePersistence,
} from "@/hooks/usePersistence";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import { createHubBridge, isEmbeddedInHub, type HubBridge } from "@/lib/hub-bridge";
import {
  buildDailyReportsFromLocalMeta,
  buildRunProgressReport,
} from "@/lib/hub-progress";
import { getCurrentTier } from "@/lib/mastery";
import { readProgressField, saveProgressField } from "@/lib/browser-progress";
import { useProgressVersion } from "./ProgressSync";
import { Board, type ReplaySlideAnimation } from "./Board";
import { DailyArchiveModal } from "./DailyArchiveModal";
import { Header } from "./Header";
import { InlineCluesPanel } from "./InlineCluesPanel";
import { InstallPromptModal } from "./InstallPromptModal";
import type { BurstEvent } from "./ParticleBurst";
import { ProofSheetModal } from "./ProofSheetModal";
import { ScoringModal } from "./ScoringModal";
import { SolutionCluesModal } from "./SolutionCluesModal";
import { StampBar } from "./StampBar";
import { VisualTutorialModal } from "./VisualTutorialModal";

interface StampScoreFloater {
  readonly id: number;
  readonly label: string;
  readonly points: number;
  readonly tone: "word" | "cross" | "combo" | "par" | "penalty";
}

const INSTALL_PROMPT_SEEN_KEY = "letterpress_lock_install_prompt_seen_v1";

interface LetterpressGameProps {
  initialSeed?: string | null;
  initialArchiveDate?: string | null;
  initialArchiveVariant?: string | null;
  user: { name: string; email: string } | null;
}

function isValidDateSeed(value: string | null | undefined): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

function buildInitialGame(
  seed: string,
  mode: "daily" | "practice",
  variant: GameVariant = "standard",
): GameState {
  const board = generateBoard(seed, { difficulty: "journeyman", variant });
  return createGameState(board, mode, variant);
}

export function LetterpressGame({
  initialSeed,
  initialArchiveDate,
  initialArchiveVariant,
  user,
}: LetterpressGameProps) {
  const todaySeed = getLocalDateSeed();
  const archiveDate = isValidDateSeed(initialArchiveDate) ? initialArchiveDate.trim() : null;
  const initialVariant = archiveDate && initialArchiveVariant === "impossible" ? "impossible" : "standard";
  const resolvedSeed = archiveDate || initialSeed?.trim() || todaySeed;
  const initialMode: "daily" | "practice" = archiveDate
    ? "daily"
    : initialSeed?.trim()
      ? "practice"
      : "daily";

  const [state, setState] = useState<GameState>(() =>
    buildInitialGame(resolvedSeed, initialMode, initialVariant),
  );
  const [selectedCoords, setSelectedCoords] = useState<Coord[]>([]);
  const [showProofSheet, setShowProofSheet] = useState(false);
  const [showClues, setShowClues] = useState(false);
  const [showScoring, setShowScoring] = useState(false);
  const [showArchive, setShowArchive] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const autoTutorialRef = useRef(false);
  const [showInstallPrompt, setShowInstallPrompt] = useState(false);
  const [showNudgeConfirm, setShowNudgeConfirm] = useState(false);
  const [pendingRevealClue, setPendingRevealClue] = useState<SolutionClue | null>(null);
  const [replayActive, setReplayActive] = useState(false);
  const [replayStep, setReplayStep] = useState(0);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replayAnimation, setReplayAnimation] = useState<
    (ReplaySlideAnimation & { targetStep: number }) | null
  >(null);
  const [feedbackText, setFeedbackText] = useState<string | null>(null);
  const [nudgeHint, setNudgeHint] = useState<NudgeHint | null>(null);
  const [nudgeMessage, setNudgeMessage] = useState<string | null>(null);
  const [shakeLevel, setShakeLevel] = useState<"none" | "sm" | "lg">("none");
  const [recentlyStampedKeys, setRecentlyStampedKeys] = useState<Set<string>>(() => new Set());
  const [bursts, setBursts] = useState<BurstEvent[]>([]);
  const [scoreFloaterQueue, setScoreFloaterQueue] = useState<StampScoreFloater[]>([]);
  const activeScoreFloater = scoreFloaterQueue[0] ?? null;
  const queuedTailPoints = scoreFloaterQueue
    .slice(1)
    .reduce((sum, item) => sum + item.points, 0);
  const displayedScore = state.score - queuedTailPoints;

  const burstIdRef = useRef(0);
  const floaterIdRef = useRef(0);
  const practiceCounterRef = useRef(1);
  const feedbackTimerRef = useRef<number | null>(null);
  const replayCommitTimerRef = useRef<number | null>(null);
  const hasHydratedRef = useRef(false);
  const restoredRef = useRef<GameState | null>(null);
  const processedRef = useRef<GameState | null>(null);
  const lastCanonicalRef = useRef<GameState | null>(null);
  const fromRecoveryRef = useRef(false);
  const hubBridgeRef = useRef<HubBridge | null>(null);
  const notifiedBreakPointsRef = useRef<Set<string>>(new Set());
  const reportedInProgressKeysRef = useRef<Set<string>>(new Set());
  const reportedInitialMetaRef = useRef(false);

  useEffect(() => {
    const bridge = createHubBridge();
    hubBridgeRef.current = bridge;
    return () => {
      bridge.destroy();
      hubBridgeRef.current = null;
    };
  }, []);

  const audio = useAudioHaptics();
  const { canInstall, isStandalone, promptInstall } = usePwaInstall();
  const { modeStats, totalRunsAllModes, autoPostedRuns, recordCompletedRun } = usePersistence(
    Boolean(user),
  );
  const activeMetaStats = modeStats[state.variant];
  const saveCurrentBoard = useCallback(() => {
    if (restoredRef.current !== state) saveGameProgress(state, fromRecoveryRef.current);
  }, [state]);
  const progressVersion = useProgressVersion();
  const recoveries = useMemo(() => {
    void progressVersion;
    return loadRecoverableGames();
  }, [progressVersion]);

  useEffect(() => {
    if (reportedInitialMetaRef.current) return;
    const reports = buildDailyReportsFromLocalMeta(modeStats, { days: 14 });
    if (reports.length === 0) return;
    reportedInitialMetaRef.current = true;
    void hubBridgeRef.current?.reportProgress(reports);
  }, [modeStats]);

  // Advance floating +x score text one item at a time in sync with the 540ms fluid animation
  useEffect(() => {
    if (!activeScoreFloater) return;
    const timer = window.setTimeout(() => {
      setScoreFloaterQueue((prev) => prev.slice(1));
    }, 520);
    return () => window.clearTimeout(timer);
  }, [activeScoreFloater]);

  // Prompt to install the standalone PWA once the player has solved 5 puzzles
  useEffect(() => {
    if (isStandalone || isEmbeddedInHub() || showProofSheet || showTutorial) return;
    if (totalRunsAllModes < 5) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        if (window.localStorage.getItem(INSTALL_PROMPT_SEEN_KEY) !== "1") {
          setShowInstallPrompt(true);
        }
      } catch {
        // Ignore storage errors
      }
    });
    return () => {
      active = false;
    };
  }, [isStandalone, showProofSheet, showTutorial, totalRunsAllModes]);

  const handleDismissInstallPrompt = useCallback(() => {
    setShowInstallPrompt(false);
    try {
      window.localStorage.setItem(INSTALL_PROMPT_SEEN_KEY, "1");
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleConfirmInstallPrompt = useCallback(() => {
    handleDismissInstallPrompt();
    void promptInstall();
  }, [handleDismissInstallPrompt, promptInstall]);

  const [viewportHeight, setViewportHeight] = useState<number | null>(null);

  // Keep the game shell pinned to the true visible viewport in standalone PWAs
  // (fixes iOS/Android standalone WebKit bug where 100dvh overshoots after reload/refresh)
  useEffect(() => {
    const syncViewport = () => {
      const vvHeight = window.visualViewport?.height;
      const nextHeight =
        typeof vvHeight === "number" && vvHeight > 0
          ? Math.round(Math.min(window.innerHeight, vvHeight))
          : window.innerHeight;
      if (nextHeight > 0) {
        setViewportHeight(nextHeight);
      }
      if (window.scrollY !== 0) {
        window.scrollTo(0, 0);
      }
    };

    syncViewport();
    const rafId = window.requestAnimationFrame(syncViewport);
    const timerId = window.setTimeout(syncViewport, 120);
    window.addEventListener("resize", syncViewport);
    window.addEventListener("orientationchange", syncViewport);
    window.addEventListener("pageshow", syncViewport);
    window.visualViewport?.addEventListener("resize", syncViewport);
    window.visualViewport?.addEventListener("scroll", syncViewport);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      window.removeEventListener("resize", syncViewport);
      window.removeEventListener("orientationchange", syncViewport);
      window.removeEventListener("pageshow", syncViewport);
      window.visualViewport?.removeEventListener("resize", syncViewport);
      window.visualViewport?.removeEventListener("scroll", syncViewport);
    };
  }, []);

  // Hydrate saved daily progress from localStorage after mount (skipped for test-* seeds)
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const saved = loadSavedGame(resolvedSeed, initialMode, initialVariant);
      hasHydratedRef.current = true;
      const initial = saved ?? buildInitialGame(resolvedSeed, initialMode, initialVariant);
      fromRecoveryRef.current = false;
      restoredRef.current = initial;
      lastCanonicalRef.current = saved;
      if (saved) {
        if (saved.status === "full_press" || saved.status === "proof_sheet") {
          notifiedBreakPointsRef.current.add(getRunKey(saved));
        }
      }
      setState(initial);
      // Show visual tutorial once for brand-new players (never block deterministic test-* seeds)
      if (!resolvedSeed.startsWith("test-")) {
        if (!readProgressField("preference", "tutorialSeen")) {
          autoTutorialRef.current = true;
          setShowTutorial(true);
        }
      }
    });
    return () => {
      active = false;
    };
  }, [resolvedSeed, initialMode, initialVariant]);

  const handleCloseTutorial = useCallback(() => {
    setShowTutorial(false);
    saveProgressField({ scope: "preference", key: "tutorialSeen", value: true });
  }, []);

  // Persist in-progress / completed board state and trigger meta-loop sync on completion
  useEffect(() => {
    if (!hasHydratedRef.current || processedRef.current === state) return;
    processedRef.current = state;
    if (restoredRef.current === state) return;
    saveCurrentBoard();
    const dailyPuzzleKey = `${state.seed}:${state.variant}`;
    if (
      state.mode === "daily" &&
      state.status === "playing" &&
      (state.slidesUsed > 0 || state.stampedWords.length > 0) &&
      /^\d{4}-\d{2}-\d{2}$/.test(state.seed) &&
      !reportedInProgressKeysRef.current.has(dailyPuzzleKey) &&
      !modeStats[state.variant].completedDailySeeds.includes(state.seed)
    ) {
      reportedInProgressKeysRef.current.add(dailyPuzzleKey);
      void hubBridgeRef.current?.reportProgress({
        date: state.seed,
        puzzleId: state.variant,
        status: "in-progress",
        summaryNote: "In progress",
        updatedAt: new Date().toISOString(),
      });
    }
    if (state.status === "full_press" || state.status === "proof_sheet") {
      recordCompletedRun(state);
      const runKey = getRunKey(state);
      if (!notifiedBreakPointsRef.current.has(runKey)) {
        notifiedBreakPointsRef.current.add(runKey);
        const report = buildRunProgressReport(state, countLockedTiles(state.grid));
        if (report) {
          void hubBridgeRef.current?.reportProgress(report);
        }
        void hubBridgeRef.current?.notifyBreakPoint("round_complete").catch(() => {});
      }
    }
  }, [state, saveCurrentBoard, recordCompletedRun, modeStats]);

  useEffect(() => {
    if (!hasHydratedRef.current) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      if (autoTutorialRef.current && readProgressField("preference", "tutorialSeen")) {
        autoTutorialRef.current = false;
        setShowTutorial(false);
      }
      if (fromRecoveryRef.current) return;
      const saved = loadSavedGame(state.seed, state.mode, state.variant);
      if (!saved) return;
      const previous = lastCanonicalRef.current;
      if (JSON.stringify(saved) === JSON.stringify(state)) {
        lastCanonicalRef.current = saved;
        return;
      }
      if (JSON.stringify(saved) === JSON.stringify(previous)) return;
      lastCanonicalRef.current = saved;
      restoredRef.current = saved;
      setSelectedCoords([]);
      setShowProofSheet(false);
      setState(saved);
    });
    return () => { active = false; };
  }, [progressVersion, state]);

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
    return validateSelection(
      state.grid,
      selectedCoords,
      state.variant,
      state.solutionGrid,
      state.stampCombo,
      state.revealedClueKeys,
    );
  }, [
    state.grid,
    selectedCoords,
    state.variant,
    state.solutionGrid,
    state.stampCombo,
    state.revealedClueKeys,
  ]);

  const selectedWord: ValidWord | null =
    selectedValidation && selectedValidation.valid ? selectedValidation.word : null;

  // Mark crossed letters in the selected word with the post-stamp style in Stamp-button brown
  const selectedCrossKeys = useMemo(() => {
    const keys = new Set<string>();
    if (!selectedWord) return keys;
    const perpAxis = selectedWord.axis === "row" ? "col" : "row";
    for (const pt of selectedWord.coords) {
      const tile = state.grid[pt.r]?.[pt.c];
      if (tile?.locked && tile.lockedAxes.includes(perpAxis)) {
        keys.add(`${pt.r},${pt.c}`);
      }
    }
    return keys;
  }, [selectedWord, state.grid]);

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

    const isFullPress = res.state.status === "full_press";
    triggerStampJuice(res.record.coords, res.record.multiplier, isFullPress);

    // Queue floating +x score popups to animate one at a time out of the Stamp button
    const chips: Array<{ label: string; points: number; tone: StampScoreFloater["tone"] }> = [
      { label: res.record.word, points: res.record.basePoints, tone: "word" },
    ];
    if (res.record.crossStampBonus > 0) {
      chips.push({
        label: "Cross-Stamp",
        points: res.record.crossStampBonus,
        tone: "cross",
      });
    }
    if (res.record.comboBonus > 0) {
      chips.push({
        label: "Combo",
        points: res.record.comboBonus,
        tone: "combo",
      });
    }
    if (isFullPress && res.state.parBonus > 0) {
      chips.push({
        label: "Par Bonus",
        points: res.state.parBonus,
        tone: "par",
      });
    }
    const spawned: StampScoreFloater[] = chips.map((chip) => ({
      id: ++floaterIdRef.current,
      label: chip.label,
      points: chip.points,
      tone: chip.tone,
    }));
    setScoreFloaterQueue((prev) => [...prev, ...spawned]);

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
    if (state.status === "full_press" || state.status === "proof_sheet") return;
    setSelectedCoords([]);
    setNudgeHint(null);
    setShowProofSheet(false);
    setState((prev) => undoMove(prev));
    audio.playDetentTick();
  }, [audio, state.status]);

  const handleFinishProofSheet = useCallback(() => {
    setSelectedCoords([]);
    setState((prev) => finishProofSheet(prev));
    setShowProofSheet(true);
  }, []);

  const unlockedClueKeys = useMemo(
    () => new Set(state.revealedClueKeys ?? []),
    [state.revealedClueKeys],
  );

  const handleRequestRevealClue = useCallback(
    (clue: SolutionClue) => {
      if (state.variant !== "standard") return;
      if (state.status !== "playing" && state.status !== "final_stamp") return;
      setPendingRevealClue(clue);
    },
    [state.variant, state.status],
  );

  const handleConfirmRevealClue = useCallback(() => {
    if (!pendingRevealClue) return;
    const clueKey = `${pendingRevealClue.direction}-${pendingRevealClue.index}`;
    const label = `${pendingRevealClue.index}${pendingRevealClue.direction === "across" ? "A" : "D"}`;
    setState((prev) => revealClue(prev, clueKey));
    setPendingRevealClue(null);
    audio.playDetentTick();
    showTempFeedback(`Revealed ${label} (${pendingRevealClue.word}) — 0 pts when stamped.`);
  }, [pendingRevealClue, audio, showTempFeedback]);

  const handleNudge = useCallback(() => {
    if (state.variant !== "standard") return;
    if (state.status !== "playing" && state.status !== "final_stamp") return;
    setShowNudgeConfirm(true);
  }, [state.variant, state.status]);

  const handleDismissNudge = useCallback(() => {
    setNudgeMessage(null);
    setNudgeHint(null);
  }, []);

  const handleConfirmNudge = useCallback(() => {
    setShowNudgeConfirm(false);
    if (state.variant !== "standard") return;
    if (state.status !== "playing" && state.status !== "final_stamp") return;

    const applyNudgePenaltyAnimation = () => {
      setScoreFloaterQueue((prev) => [
        ...prev,
        {
          id: ++floaterIdRef.current,
          label: "Nudge",
          points: -NUDGE_SCORE_PENALTY,
          tone: "penalty",
        },
      ]);
    };

    // 1. First check if any defined solution word (shown in Definitions) is already aligned
    const alignedSolution = findAlignedSolutionWord(
      state.grid,
      state.solutionGrid,
      state.stampCombo,
    );
    if (alignedSolution && selectedCoords.length === 0) {
      setNudgeHint(null);
      setSelectedCoords([...alignedSolution.word.coords]);
      setState((prev) => recordNudgeUsed(prev));
      applyNudgePenaltyAnimation();
      setNudgeMessage(
        `Ready to stamp ${alignedSolution.clueLabel}: ${alignedSolution.word.word} (-${NUDGE_SCORE_PENALTY} pts nudge)`,
      );
      audio.playDetentTick();
      return;
    }

    // 2. Otherwise find the best slide toward the defined solution words
    const best = findBestNudge(state.grid, state.solutionGrid);
    if (!best) {
      setNudgeMessage("Try sliding an open row or column to align a clue word.");
      return;
    }

    setSelectedCoords([]);
    setNudgeHint(best);
    setState((prev) => recordNudgeUsed(prev));
    applyNudgePenaltyAnimation();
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
    const stepText = steps === 1 ? "1 tile" : `${steps} tiles`;

    if (best.clueLabel && best.completesClue) {
      setNudgeMessage(
        `Nudge (${best.clueLabel}): Slide ${laneName} ${dir} ${stepText} to form ${best.word}`,
      );
    } else if (best.clueLabel) {
      setNudgeMessage(
        `Nudge (${best.clueLabel}): Slide ${laneName} ${dir} ${stepText} closer to clue ${best.clueLabel}`,
      );
    } else {
      setNudgeMessage(`Nudge: Slide ${laneName} ${dir} ${stepText} for ${best.word}`);
    }
    audio.playDetentTick();
  }, [state, selectedCoords.length, audio]);

  const startPracticeBoard = useCallback(
    (targetVariant?: GameVariant, forceNew = false) => {
      const nextVariant = targetVariant ?? state.variant;
      saveCurrentBoard();
      fromRecoveryRef.current = false;
      setSelectedCoords([]);
      setNudgeHint(null);
      setNudgeMessage(null);
      setFeedbackText(null);
      setShowProofSheet(false);
      if (replayCommitTimerRef.current !== null) {
        window.clearTimeout(replayCommitTimerRef.current);
        replayCommitTimerRef.current = null;
      }
      setReplayAnimation(null);
      setReplayActive(false);
      setReplayPlaying(false);
      setReplayStep(0);

      if (!forceNew) {
        const activeSeed = loadActivePracticeSeed(nextVariant);
        if (activeSeed) {
          const saved = loadSavedGame(activeSeed, "practice", nextVariant);
          if (saved && saved.status !== "full_press" && saved.status !== "proof_sheet") {
            restoredRef.current = saved;
            setState(saved);
            return;
          }
        }
      }

      const stamp = `${getLocalDateSeed()}-${nextVariant[0]}${Date.now().toString(36).slice(-4)}${practiceCounterRef.current++}`;
      setState(buildInitialGame(stamp, "practice", nextVariant));
    },
    [saveCurrentBoard, state],
  );

  const REPLAY_PRE_SLIDE_MS = 750;
  const REPLAY_SLIDE_DURATION_MS = 600;

  const clearReplayAnimation = useCallback(() => {
    if (replayCommitTimerRef.current !== null) {
      window.clearTimeout(replayCommitTimerRef.current);
      replayCommitTimerRef.current = null;
    }
    setReplayAnimation(null);
  }, []);

  useEffect(() => {
    return () => {
      if (replayCommitTimerRef.current !== null) {
        window.clearTimeout(replayCommitTimerRef.current);
      }
    };
  }, []);

  const animateReplayStep = useCallback(
    (targetStep: number, move: { axis: Axis; index: number; delta: number }) => {
      const prefersReducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      if (replayCommitTimerRef.current !== null) {
        window.clearTimeout(replayCommitTimerRef.current);
        replayCommitTimerRef.current = null;
      }

      if (prefersReducedMotion) {
        setReplayAnimation(null);
        setReplayStep(targetStep);
        audio.playDetentTick();
        return;
      }

      setReplayAnimation({
        axis: move.axis,
        index: move.index,
        delta: move.delta,
        durationMs: REPLAY_SLIDE_DURATION_MS,
        targetStep,
      });

      replayCommitTimerRef.current = window.setTimeout(() => {
        replayCommitTimerRef.current = null;
        setReplayStep(targetStep);
        setReplayAnimation(null);
        audio.playDetentTick();
      }, REPLAY_SLIDE_DURATION_MS);
    },
    [audio],
  );

  const handleStartReplay = useCallback(() => {
    if (state.inverseMoves.length === 0) return;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    clearReplayAnimation();
    setShowProofSheet(false);
    setSelectedCoords([]);
    setNudgeHint(null);
    setNudgeMessage(null);
    setReplayStep(0);
    setReplayActive(true);
    setReplayPlaying(!prefersReducedMotion);
  }, [state.inverseMoves.length, clearReplayAnimation]);

  const handleCloseReplay = useCallback(() => {
    clearReplayAnimation();
    setReplayActive(false);
    setReplayPlaying(false);
    setShowProofSheet(true);
  }, [clearReplayAnimation]);

  useEffect(() => {
    if (!replayActive || !replayPlaying || replayAnimation !== null) return;
    if (replayStep >= state.inverseMoves.length) {
      queueMicrotask(() => setReplayPlaying(false));
      return;
    }
    const nextMove = state.inverseMoves[replayStep];
    const targetStep = Math.min(state.inverseMoves.length, replayStep + 1);
    const timer = window.setTimeout(() => {
      animateReplayStep(targetStep, nextMove);
    }, REPLAY_PRE_SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [
    replayActive,
    replayPlaying,
    replayAnimation,
    replayStep,
    state.inverseMoves,
    animateReplayStep,
  ]);

  const replayGrid = useMemo(() => {
    if (!replayActive) return state.grid;
    let g = state.initialGrid;
    const steps = Math.min(replayStep, state.inverseMoves.length);
    for (let i = 0; i < steps; i++) {
      const m = state.inverseMoves[i];
      g = skipWrapGrid(g, m.axis, m.index, m.delta).grid;
    }
    return g;
  }, [replayActive, replayStep, state.grid, state.initialGrid, state.inverseMoves]);

  const replayHighlight: NudgeHint | null = useMemo(() => {
    if (!replayActive) return null;
    if (replayAnimation) {
      return {
        axis: replayAnimation.axis,
        index: replayAnimation.index,
        delta: replayAnimation.delta,
        word: "",
      };
    }
    if (replayStep >= state.inverseMoves.length) return null;
    const nextMove = state.inverseMoves[replayStep];
    return {
      axis: nextMove.axis,
      index: nextMove.index,
      delta: nextMove.delta,
      word: "",
    };
  }, [replayActive, replayAnimation, replayStep, state.inverseMoves]);

  const loadDailyByDate = useCallback(
    (dateSeed: string, variantOverride?: GameVariant) => {
      const nextVariant = variantOverride ?? state.variant;
      saveCurrentBoard();
      fromRecoveryRef.current = false;
      setSelectedCoords([]);
      setNudgeHint(null);
      setNudgeMessage(null);
      setFeedbackText(null);
      setShowProofSheet(false);
      setShowArchive(false);
      clearReplayAnimation();
      setReplayActive(false);
      setReplayPlaying(false);
      setReplayStep(0);
      const saved = loadSavedGame(dateSeed, "daily", nextVariant);
      const next = saved ?? buildInitialGame(dateSeed, "daily", nextVariant);
      restoredRef.current = next;
      setState(next);
    },
    [clearReplayAnimation, saveCurrentBoard, state],
  );

  const handleSwitchVariant = useCallback(
    (targetVariant: GameVariant) => {
      if (targetVariant === state.variant) return;
      saveCurrentBoard();
      fromRecoveryRef.current = false;
      setSelectedCoords([]);
      setNudgeHint(null);
      setNudgeMessage(null);
      setFeedbackText(null);
      setShowProofSheet(false);
      setShowClues(false);
      clearReplayAnimation();
      setReplayActive(false);
      setReplayPlaying(false);
      setReplayStep(0);

      if (state.mode === "daily") {
        const saved = loadSavedGame(state.seed, "daily", targetVariant);
        const next = saved ?? buildInitialGame(state.seed, "daily", targetVariant);
        restoredRef.current = next;
        setState(next);
        return;
      }

      if (state.seed.startsWith("test-")) {
        setState(buildInitialGame(state.seed, "practice", targetVariant));
        return;
      }

      const activePracticeSeed = loadActivePracticeSeed(targetVariant);
      if (activePracticeSeed) {
        const saved = loadSavedGame(activePracticeSeed, "practice", targetVariant);
        if (saved) {
          restoredRef.current = saved;
          setState(saved);
          return;
        }
      }
      const stamp = `${getLocalDateSeed()}-${targetVariant[0]}${Date.now().toString(36).slice(-4)}${practiceCounterRef.current++}`;
      setState(buildInitialGame(stamp, "practice", targetVariant));
    },
    [clearReplayAnimation, saveCurrentBoard, state],
  );

  const handleSwitchMode = useCallback(
    (targetMode: "daily" | "practice" | "archive") => {
      if (targetMode === "archive") {
        setShowArchive(true);
        return;
      }
      if (targetMode === "practice") {
        const forceNew = state.mode === "practice";
        startPracticeBoard(state.variant, forceNew);
        return;
      }
      loadDailyByDate(getLocalDateSeed(), state.variant);
    },
    [startPracticeBoard, loadDailyByDate, state.mode, state.variant],
  );

  const {
    boardRef,
    dragState,
    handleTilePointerDown,
    handleTilePointerMove,
    handleTilePointerUp,
    handleTilePointerCancel,
  } = useBoardGesture({
    grid: state.grid,
    canSlide: state.status === "playing" && !replayActive,
    onCommitSlide: handleCommitSlide,
    onTapTile: handleTapTile,
    onDetentTick: audio.playDetentTick,
  });

  const lockedCount = countLockedTiles(state.grid);
  const currentTier = getCurrentTier(activeMetaStats);
  const liveMedal = computeGolfMedal(state.slidesUsed, state.parSlides);
  const liveMedalLabel =
    liveMedal === "gold" ? "Gold" : liveMedal === "silver" ? "Silver" : "Bronze";
  const liveMedalClass =
    liveMedal === "gold"
      ? "bg-[#d49a3a]/20 text-[#7d5111]"
      : liveMedal === "silver"
        ? "bg-[#8a8f98]/20 text-[#424750]"
        : "bg-[#b06b3b]/20 text-[#6e3d1c]";

  const isArchiveActive = state.mode === "daily" && state.seed !== todaySeed;

  // Desktop keyboard shortcuts (Enter = Stamp, Ctrl/Cmd+Z = Undo, Esc = Clear, H = Nudge)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showProofSheet || showArchive || showClues || showTutorial || replayActive) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      ) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        if (state.history.length > 0) {
          e.preventDefault();
          handleUndo();
        }
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "Enter" && selectedWord) {
        e.preventDefault();
        handleStamp();
      } else if (e.key === "Escape" && selectedCoords.length > 0) {
        e.preventDefault();
        setSelectedCoords([]);
      } else if (e.key.toLowerCase() === "h") {
        e.preventDefault();
        handleNudge();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    showProofSheet,
    showArchive,
    showClues,
    showTutorial,
    replayActive,
    state.history.length,
    selectedWord,
    selectedCoords.length,
    handleUndo,
    handleStamp,
    handleNudge,
  ]);

  return (
    <main
      style={viewportHeight !== null ? { height: `${viewportHeight}px` } : undefined}
      className="fixed inset-x-0 top-0 bottom-0 mx-auto flex w-full max-w-md flex-col gap-[6px] overflow-hidden overscroll-none px-3.5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pt-[max(0.75rem,env(safe-area-inset-top))] sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:max-w-5xl lg:justify-center lg:gap-4 lg:px-8 lg:py-5 xl:max-w-6xl 2xl:max-w-[1440px] 2xl:gap-6 2xl:px-12 2xl:py-8 3xl:max-w-[1840px] 3xl:gap-8 3xl:px-16 3xl:py-12"
    >
      <Header
        muted={audio.muted}
        onToggleMute={audio.toggleMute}
        onOpenTutorial={() => {
          autoTutorialRef.current = false;
          setShowTutorial(true);
        }}
      />
      {recoveries.length > 0 && (
        <details className="relative z-20 shrink-0 text-xs">
          <summary className="cursor-pointer">Recoverable boards ({recoveries.length})</summary>
          <ul className="absolute left-0 top-full max-h-48 max-w-full overflow-y-auto rounded border bg-background p-2">
            {recoveries.map((saved, index) => (
              <li key={index}>
                <button type="button" className="block px-2 py-1 underline" onClick={() => {
                  saveCurrentBoard();
                  clearReplayAnimation();
                  setReplayActive(false);
                  setShowProofSheet(false);
                  setSelectedCoords([]);
                  fromRecoveryRef.current = true;
                  restoredRef.current = saved;
                  setState(saved);
                }}>
                  {saved.variant} · {saved.mode} · {saved.seed} · {saved.slidesUsed} slides · {saved.score} points
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-[6px] lg:grid lg:max-h-[960px] lg:grid-cols-[minmax(0,1fr)_minmax(350px,420px)] lg:gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(390px,460px)] xl:gap-8 2xl:max-h-[1080px] 2xl:grid-cols-[minmax(0,1fr)_minmax(460px,560px)] 2xl:gap-10 3xl:max-h-[1320px] 3xl:grid-cols-[minmax(0,1fr)_minmax(560px,680px)] 3xl:gap-12">
        {/* Left Column on Desktop (flattens via display:contents on mobile) */}
        <div className="contents lg:flex lg:min-h-0 lg:flex-col lg:justify-between lg:gap-3 2xl:gap-4 3xl:gap-5">
          {/* Two-Tier Navigation: Daily/Practice/Archive + Standard/Impossible */}
          {!replayActive && (
            <div className="order-1 flex shrink-0 flex-col gap-1 lg:order-none lg:gap-1.5">
              <div
                role="tablist"
                aria-label="Puzzle mode switcher"
                className="grid grid-cols-3 gap-1 rounded-xl border border-[#dfd3c2] bg-[#efe6d8] p-0.5 lg:p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={state.mode === "daily" && !isArchiveActive}
                  data-testid="mode-daily"
                  onClick={() => handleSwitchMode("daily")}
                  className={`flex items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-bold transition active:scale-[0.98] lg:py-1.5 lg:text-xs ${
                    state.mode === "daily" && !isArchiveActive
                      ? "bg-[#231e1a] text-[#f4ede2] shadow-2xs"
                      : "text-[#5e5145] hover:bg-[#e5dac9]"
                  }`}
                >
                  <Sun className="h-3 w-3 lg:h-3.5 lg:w-3.5" />
                  <span>Daily</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={state.mode === "practice"}
                  data-testid="mode-practice"
                  onClick={() => handleSwitchMode("practice")}
                  className={`flex items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-bold transition active:scale-[0.98] lg:py-1.5 lg:text-xs ${
                    state.mode === "practice"
                      ? "bg-[#231e1a] text-[#f4ede2] shadow-2xs"
                      : "text-[#5e5145] hover:bg-[#e5dac9]"
                  }`}
                >
                  <Shuffle className="h-3 w-3 lg:h-3.5 lg:w-3.5" />
                  <span>Practice</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={isArchiveActive}
                  data-testid="mode-archive"
                  onClick={() => handleSwitchMode("archive")}
                  className={`flex items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-bold transition active:scale-[0.98] lg:py-1.5 lg:text-xs ${
                    isArchiveActive
                      ? "bg-[#9e3b24] text-white shadow-2xs"
                      : "text-[#5e5145] hover:bg-[#e5dac9]"
                  }`}
                >
                  <Calendar className="h-3 w-3 lg:h-3.5 lg:w-3.5" />
                  <span className="truncate">{isArchiveActive ? state.seed.slice(5) : "Archive"}</span>
                </button>
              </div>

              <div
                role="tablist"
                aria-label="Game ruleset mode"
                className="grid grid-cols-2 gap-1 rounded-xl border border-[#dfd3c2] bg-[#faf5ec] p-0.5 lg:p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={state.variant === "standard"}
                  data-testid="variant-standard"
                  onClick={() => handleSwitchVariant("standard")}
                  className={`rounded-lg py-1 text-[11px] font-bold transition active:scale-[0.98] lg:py-1.5 lg:text-xs ${
                    state.variant === "standard"
                      ? "bg-[#231e1a] text-[#f4ede2] shadow-2xs"
                      : "text-[#5e5145] hover:bg-[#efe6d8]"
                  }`}
                >
                  Standard
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={state.variant === "impossible"}
                  data-testid="variant-impossible"
                  onClick={() => handleSwitchVariant("impossible")}
                  className={`rounded-lg py-1 text-[11px] font-bold transition active:scale-[0.98] lg:py-1.5 lg:text-xs ${
                    state.variant === "impossible"
                      ? "bg-[#9e3b24] text-white shadow-2xs"
                      : "text-[#5e5145] hover:bg-[#efe6d8]"
                  }`}
                >
                  Impossible
                </button>
              </div>
            </div>
          )}

          {/* Sleek Single-Line Status Strip */}
          <section
            aria-label="Puzzle status"
            className="order-2 flex shrink-0 items-center justify-between rounded-lg bg-[#f3eadc]/80 px-2.5 py-1 text-xs lg:order-none lg:rounded-xl lg:border lg:border-[#e3d7c6] lg:px-4 lg:py-2 lg:text-sm 2xl:px-5 2xl:py-2.5 2xl:text-base 3xl:px-6 3xl:py-3 3xl:text-lg"
          >
            <div className="flex items-center gap-1.5">
              <span className="font-mono font-bold text-[#231e1a]">
                <span data-testid="slides-used">{state.slidesUsed}</span>
                <span className="font-normal text-[#7c6d5f]">/{state.parSlides}</span>
              </span>
              <span
                data-testid="golf-medal"
                className={`rounded px-1.5 py-0.2 text-[9px] font-bold uppercase lg:text-[10px] ${liveMedalClass}`}
              >
                {liveMedalLabel}
              </span>
            </div>

            <span className="font-mono font-bold text-[#231e1a]">
              {lockedCount}
              <span className="font-normal text-[#7c6d5f]">/25 locked</span>
            </span>

            <div className="flex items-center gap-2">
              <span className="hidden rounded-md bg-[#ebe2d5] px-2 py-0.5 text-[11px] font-semibold text-[#5e5145] lg:inline">
                {currentTier.title}
              </span>
              <span
                data-testid="score-total"
                className="relative inline-flex items-center font-mono font-bold tabular-nums text-[#231e1a]"
                title={currentTier.title}
              >
                <span className="sr-only">{displayedScore}</span>
                <span
                  aria-hidden="true"
                  data-testid="score-odometer"
                  className="inline-flex items-center leading-[1.15em]"
                >
                  {displayedScore < 0 && <span className="leading-[1.15em]">-</span>}
                  {String(Math.abs(displayedScore))
                    .split("")
                    .map((digit, idx, arr) => {
                      const numeric = Number(digit);
                      const place = arr.length - 1 - idx;
                      return (
                        <span
                          key={`place-${place}`}
                          className="inline-block h-[1.15em] overflow-hidden leading-[1.15em]"
                        >
                          <span
                            className="flex flex-col transition-transform duration-350 ease-[cubic-bezier(0.22,1,0.36,1)]"
                            style={{ transform: `translate3d(0, -${numeric * 10}%, 0)` }}
                          >
                            {["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                              <span key={d} className="block h-[1.15em] leading-[1.15em]">
                                {d}
                              </span>
                            ))}
                          </span>
                        </span>
                      );
                    })}
                </span>
                <span className="ml-0.5 text-[10px] font-semibold leading-[1.15em] text-[#7c6d5f] lg:text-xs">
                  pts
                </span>
                {activeScoreFloater && (
                  <span
                    key={activeScoreFloater.id}
                    aria-hidden="true"
                    data-testid="stamp-score-floater"
                    className="pointer-events-none absolute top-full right-0 z-40 mt-0.5 inline-flex h-[1.2em] overflow-hidden leading-[1.2em]"
                  >
                    <span
                      className={`animate-score-roll-in inline-block whitespace-nowrap font-mono font-bold leading-[1.2em] ${
                        activeScoreFloater.tone === "penalty"
                          ? "text-[#b91c1c]"
                          : activeScoreFloater.tone === "cross"
                            ? "text-[#d98a16]"
                            : activeScoreFloater.tone === "combo"
                              ? "text-[#b8371c]"
                              : activeScoreFloater.tone === "par"
                                ? "text-[#1f7a52]"
                                : "text-[#9e3b24]"
                      }`}
                    >
                      {activeScoreFloater.points < 0
                        ? `${activeScoreFloater.points}`
                        : `+${activeScoreFloater.points}`}
                    </span>
                  </span>
                )}
              </span>
            </div>
          </section>

          {/* Center 5x5 Cast-Iron Letterpress Frame */}
          <div className="order-3 flex shrink-0 items-center justify-center py-0.5 lg:order-none lg:min-h-0 lg:flex-1 lg:py-1">
            <Board
              boardRef={boardRef}
              grid={replayActive ? replayGrid : state.grid}
              validWords={replayActive ? [] : state.validWords}
              selectedCoords={replayActive ? [] : selectedCoords}
              selectedCrossKeys={replayActive ? undefined : selectedCrossKeys}
              recentlyStampedKeys={replayActive ? new Set() : recentlyStampedKeys}
              dragState={dragState}
              nudgeHint={replayActive ? replayHighlight : nudgeHint}
              replayAnimation={replayActive ? replayAnimation : null}
              isReplaying={replayActive}
              shakeLevel={shakeLevel}
              bursts={bursts}
              onTilePointerDown={handleTilePointerDown}
              onTilePointerMove={handleTilePointerMove}
              onTilePointerUp={handleTilePointerUp}
              onTilePointerCancel={handleTilePointerCancel}
            />
          </div>

          {/* Lower Thumb-Zone: Solution Replay Bar OR Stamp Bar */}
          {replayActive ? (
            <section
              data-testid="replay-controls"
              aria-label="Solution replay controls"
              className="animate-notice-in order-5 mt-auto flex w-full flex-col gap-2 rounded-2xl border border-[#d6c9b8] bg-[#faf5ec] p-3 shadow-xs lg:order-none lg:mt-0"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#9e3b24]">
                  Solution Replay ({replayStep}/{state.inverseMoves.length})
                </span>
                <span className="font-mono text-[11px] text-[#5e5145]">
                  {replayAnimation
                    ? (() => {
                        const lane =
                          replayAnimation.axis === "row"
                            ? `Row ${replayAnimation.index + 1}`
                            : `Col ${replayAnimation.index + 1}`;
                        const arrow =
                          replayAnimation.axis === "row"
                            ? replayAnimation.delta > 0
                              ? "→"
                              : "←"
                            : replayAnimation.delta > 0
                              ? "↓"
                              : "↑";
                        return `Sliding ${lane} ${arrow} ${Math.abs(replayAnimation.delta)}…`;
                      })()
                    : replayStep >= state.inverseMoves.length
                      ? `Aligned in ${state.inverseMoves.length} slides!`
                      : (() => {
                          const m = state.inverseMoves[replayStep];
                          const lane = m.axis === "row" ? `Row ${m.index + 1}` : `Col ${m.index + 1}`;
                          const arrow =
                            m.axis === "row" ? (m.delta > 0 ? "→" : "←") : m.delta > 0 ? "↓" : "↑";
                          return `Next: ${lane} ${arrow} ${Math.abs(m.delta)}`;
                        })()}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  data-testid="replay-prev-button"
                  onClick={() => {
                    setReplayPlaying(false);
                    if (replayAnimation) {
                      const settledStep = replayAnimation.targetStep;
                      clearReplayAnimation();
                      setReplayStep(settledStep);
                      return;
                    }
                    if (replayStep <= 0) return;
                    const prevMove = state.inverseMoves[replayStep - 1];
                    animateReplayStep(replayStep - 1, {
                      axis: prevMove.axis,
                      index: prevMove.index,
                      delta: -prevMove.delta,
                    });
                  }}
                  disabled={replayStep === 0 && !replayAnimation}
                  className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-[#d6c9b8] bg-white px-2 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Prev</span>
                </button>

                <button
                  type="button"
                  data-testid="replay-play-toggle"
                  onClick={() => {
                    if (replayStep >= state.inverseMoves.length) {
                      clearReplayAnimation();
                      setReplayStep(0);
                      setReplayPlaying(true);
                    } else {
                      setReplayPlaying((p) => !p);
                    }
                  }}
                  className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[#9e3b24] px-2 text-xs font-bold text-white transition hover:bg-[#87311d] active:scale-95"
                >
                  {replayPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span>{replayPlaying ? "Pause" : replayStep >= state.inverseMoves.length ? "Again" : "Play"}</span>
                </button>

                <button
                  type="button"
                  data-testid="replay-next-button"
                  onClick={() => {
                    setReplayPlaying(false);
                    if (replayAnimation) {
                      const settledStep = replayAnimation.targetStep;
                      clearReplayAnimation();
                      setReplayStep(settledStep);
                      return;
                    }
                    if (replayStep >= state.inverseMoves.length) return;
                    const nextMove = state.inverseMoves[replayStep];
                    animateReplayStep(replayStep + 1, nextMove);
                  }}
                  disabled={replayStep >= state.inverseMoves.length && !replayAnimation}
                  className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-[#d6c9b8] bg-white px-2 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-95 disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  data-testid="replay-close-button"
                  onClick={handleCloseReplay}
                  className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[#231e1a] px-2 text-xs font-bold text-[#f4ede2] transition hover:bg-[#352e28] active:scale-95"
                >
                  <Printer className="h-3.5 w-3.5 text-[#d49a3a]" />
                  <span>Proof</span>
                </button>
              </div>
            </section>
          ) : (
            <StampBar
              status={state.status}
              variant={state.variant}
              lockedCount={lockedCount}
              slidesUsed={state.slidesUsed}
              parSlides={state.parSlides}
              stampCombo={state.stampCombo}
              selectedWord={selectedWord}
              selectedLetters={selectedLetters}
              validWordsCount={state.validWords.length}
              canUndo={
                state.history.length > 0 &&
                state.status !== "full_press" &&
                state.status !== "proof_sheet"
              }
              nudgeMessage={nudgeMessage}
              feedbackText={feedbackText}
              onStamp={handleStamp}
              onClearSelection={() => setSelectedCoords([])}
              onUndo={handleUndo}
              onOpenScoring={() => setShowScoring(true)}
              onFinishProofSheet={handleFinishProofSheet}
              onNudge={handleNudge}
              onDismissNudge={handleDismissNudge}
              onNewPractice={() => startPracticeBoard(state.variant, true)}
              onOpenProofSheet={() => setShowProofSheet(true)}
            />
          )}
        </div>

        {/* Right Column on Desktop: Full-height Definitions (Standard) + Stamped Words & Shortcuts */}
        <aside
          aria-label="Puzzle definitions and press log"
          data-testid="desktop-side-panel"
          className="contents lg:flex lg:min-h-0 lg:flex-col lg:gap-3 2xl:gap-4 3xl:gap-5"
        >
          {state.variant === "standard" && (
            <InlineCluesPanel
              key={`${state.seed}:${state.variant}`}
              state={state}
              unlockedClueKeys={unlockedClueKeys}
              onRequestRevealClue={handleRequestRevealClue}
              onExpandModal={() => setShowClues(true)}
            />
          )}

          {state.variant === "impossible" && (
            <section
              aria-label="Stamped words"
              data-testid="impossible-stamped-words"
              className="order-4 my-1 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-[#dfd3c2] bg-[#faf5ec] shadow-2xs lg:hidden"
            >
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#e8dece] px-2.5 py-1.5">
                <span className="text-[11px] font-bold tracking-wider text-[#231e1a] uppercase">
                  Stamped Words ({state.stampedWords.length})
                </span>
                <span className="font-mono text-[10px] text-[#7c6d5f]">
                  {state.totalIntersections} cross-lock{state.totalIntersections === 1 ? "" : "s"}
                </span>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {state.stampedWords.length > 0 ? (
                  <ul className="divide-y divide-[#ede4d6]">
                    {[...state.stampedWords].reverse().map((sw, revIdx) => {
                      const orderNum = state.stampedWords.length - revIdx;
                      return (
                        <li
                          key={`${sw.word}-${orderNum}`}
                          data-testid="impossible-stamped-word-row"
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[10px] text-[#8a7a6b]">#{orderNum}</span>
                              <span className="font-mono font-bold tracking-wide text-[#231e1a]">
                                {sw.word}
                              </span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 font-mono text-[10px] text-[#6e6053]">
                              <span>Word +{sw.basePoints}</span>
                              {sw.crossStampBonus > 0 && (
                                <span className="font-semibold text-[#9a6310]">
                                  · Cross ({sw.perpendicularCrossCount}×) +{sw.crossStampBonus}
                                </span>
                              )}
                              {sw.comboBonus > 0 && (
                                <span className="font-semibold text-[#9e3b24]">
                                  · Combo ({sw.comboCount}×) +{sw.comboBonus}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="shrink-0 font-mono text-xs font-extrabold text-[#231e1a]">
                            +{sw.points}
                            <span className="ml-0.5 text-[10px] font-semibold text-[#7c6d5f]">pts</span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="px-2.5 py-2 text-xs leading-relaxed text-[#7c6d5f]">
                    Slide rows or columns to form 3–5 letter words, then tap glowing letters to stamp.
                  </p>
                )}
              </div>
            </section>
          )}

          <section
            aria-label="Stamped words and shortcuts"
            className={`hidden flex-col gap-2 rounded-2xl border border-[#dfd3c2] bg-[#faf5ec] p-3.5 shadow-xs lg:flex 2xl:gap-3 2xl:p-5 3xl:p-6 ${
              state.variant === "impossible" ? "min-h-0 flex-1" : "shrink-0"
            }`}
          >
            <div className="flex shrink-0 items-center justify-between text-[11px] font-bold tracking-wider text-[#6e6053] uppercase">
              <span>Stamped Words ({state.stampedWords.length})</span>
              <span className="font-mono text-[10px] font-normal text-[#8a7a6b]">
                {state.totalIntersections} cross-lock{state.totalIntersections === 1 ? "" : "s"}
              </span>
            </div>
            {state.stampedWords.length > 0 ? (
              state.variant === "impossible" ? (
                <ul className="min-h-0 flex-1 divide-y divide-[#ede4d6] overflow-y-auto rounded-xl border border-[#e8dece] bg-white/70">
                  {[...state.stampedWords].reverse().map((sw, revIdx) => {
                    const orderNum = state.stampedWords.length - revIdx;
                    return (
                      <li
                        key={`${sw.word}-${orderNum}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[10px] text-[#8a7a6b]">#{orderNum}</span>
                            <span className="font-mono font-bold tracking-wide text-[#231e1a]">
                              {sw.word}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 font-mono text-[10px] text-[#6e6053]">
                            <span>Word +{sw.basePoints}</span>
                            {sw.crossStampBonus > 0 && (
                              <span className="font-semibold text-[#9a6310]">
                                · Cross ({sw.perpendicularCrossCount}×) +{sw.crossStampBonus}
                              </span>
                            )}
                            {sw.comboBonus > 0 && (
                              <span className="font-semibold text-[#9e3b24]">
                                · Combo ({sw.comboCount}×) +{sw.comboBonus}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-xs font-extrabold text-[#231e1a]">
                          +{sw.points}
                          <span className="ml-0.5 text-[10px] font-semibold text-[#7c6d5f]">pts</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="flex max-h-20 flex-wrap gap-1.5 overflow-y-auto">
                  {state.stampedWords.map((sw, idx) => (
                    <span
                      key={`${sw.word}-${idx}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#e3d7c6] bg-white px-2 py-0.5 font-mono text-xs font-bold text-[#231e1a]"
                    >
                      <span>{sw.word}</span>
                      {sw.multiplier > 1 && (
                        <span className="rounded bg-[#d49a3a]/25 px-1 text-[10px] text-[#7d5111]">
                          {sw.multiplier}×
                        </span>
                      )}
                      <span className="text-[10px] font-normal text-[#7c6d5f]">+{sw.points}</span>
                    </span>
                  ))}
                </div>
              )
            ) : (
              <p className="text-xs text-[#7c6d5f]">
                Drag any unlocked row or column to Skip-Wrap tiles, then click glowing letters to stamp.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#ece2d2] pt-2 text-[11px] text-[#7c6d5f]">
              <span>
                <kbd className="rounded border border-[#d6c9b8] bg-white px-1 py-0.5 font-mono text-[10px] text-[#231e1a]">
                  Enter
                </kbd>{" "}
                Stamp
              </span>
              <span>
                <kbd className="rounded border border-[#d6c9b8] bg-white px-1 py-0.5 font-mono text-[10px] text-[#231e1a]">
                  Ctrl/⌘Z
                </kbd>{" "}
                Undo
              </span>
              <span>
                <kbd className="rounded border border-[#d6c9b8] bg-white px-1 py-0.5 font-mono text-[10px] text-[#231e1a]">
                  H
                </kbd>{" "}
                Nudge
              </span>
              <span>
                <kbd className="rounded border border-[#d6c9b8] bg-white px-1 py-0.5 font-mono text-[10px] text-[#231e1a]">
                  Esc
                </kbd>{" "}
                Clear
              </span>
            </div>
          </section>
        </aside>
      </div>

      {showProofSheet && (state.status === "full_press" || state.status === "proof_sheet") && (
        <ProofSheetModal
          state={state}
          metaStats={activeMetaStats}
          defaultPlayerName={user?.name}
          autoPostedAs={autoPostedRuns[getRunKey(state)] ?? null}
          onStartReplay={handleStartReplay}
          onOpenClues={() => {
            setShowProofSheet(false);
            setShowClues(true);
          }}
          onClose={() => setShowProofSheet(false)}
          onPlayAgain={() => startPracticeBoard(state.variant, true)}
        />
      )}

      {showArchive && (
        <DailyArchiveModal
          activeSeed={state.seed}
          completedDailySeeds={activeMetaStats.completedDailySeeds}
          recoveredDailySeeds={readLocalRecoveredRuns()
            .filter((run) => run.variant === undefined || run.variant === state.variant)
            .map((run) => run.seed)}
          dailyMedals={activeMetaStats.dailyMedals}
          onSelectDate={(dateSeed) => loadDailyByDate(dateSeed, state.variant)}
          onClose={() => setShowArchive(false)}
        />
      )}

      {showClues && state.variant === "standard" && (
        <SolutionCluesModal
          state={state}
          unlockedClueKeys={unlockedClueKeys}
          onRequestRevealClue={handleRequestRevealClue}
          onClose={() => setShowClues(false)}
        />
      )}

      {pendingRevealClue && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm reveal clue"
          data-testid="reveal-clue-modal"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1a1511]/70 p-4 backdrop-blur-[2px]"
          onClick={() => setPendingRevealClue(null)}
        >
          <div
            className="animate-sheet-in w-full max-w-xs rounded-2xl border-2 border-[#cbbca8] bg-[#faf5ec] p-5 text-[#231e1a] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-serif text-lg font-bold tracking-tight">
              Reveal {pendingRevealClue.index}
              {pendingRevealClue.direction === "across" ? "A" : "D"}?
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#4a3e33]">
              If you reveal this word, you won&apos;t be able to get any points from stamping it.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="reveal-clue-cancel"
                onClick={() => setPendingRevealClue(null)}
                className="flex min-h-[42px] items-center justify-center rounded-xl border border-[#d6c9b8] bg-white px-3 text-xs font-semibold text-[#4a3e33] transition hover:bg-[#efe6d8] active:scale-[0.98]"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="reveal-clue-confirm"
                onClick={handleConfirmRevealClue}
                className="flex min-h-[42px] items-center justify-center rounded-xl bg-[#9e3b24] px-3 text-xs font-bold text-white transition hover:bg-[#87311d] active:scale-[0.98]"
              >
                Reveal Word
              </button>
            </div>
          </div>
        </div>
      )}

      {showNudgeConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm nudge penalty"
          data-testid="nudge-confirm-modal"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1a1511]/70 p-4 backdrop-blur-[2px]"
          onClick={() => setShowNudgeConfirm(false)}
        >
          <div
            className="animate-sheet-in w-full max-w-xs rounded-2xl border-2 border-[#cbbca8] bg-[#faf5ec] p-5 text-[#231e1a] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-serif text-lg font-bold tracking-tight">Use a Nudge?</h2>
            <p className="mt-2 text-xs leading-relaxed text-[#4a3e33]">
              Using a nudge will subtract <strong>{NUDGE_SCORE_PENALTY} points</strong> from your
              final score.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="nudge-confirm-cancel"
                onClick={() => setShowNudgeConfirm(false)}
                className="flex min-h-[42px] items-center justify-center rounded-xl border border-[#d6c9b8] bg-white px-3 text-xs font-semibold text-[#4a3e33] transition hover:bg-[#efe6d8] active:scale-[0.98]"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="nudge-confirm-agree"
                onClick={handleConfirmNudge}
                className="flex min-h-[42px] items-center justify-center rounded-xl bg-[#9e3b24] px-3 text-xs font-bold text-white transition hover:bg-[#87311d] active:scale-[0.98]"
              >
                Agree (-{NUDGE_SCORE_PENALTY} pts)
              </button>
            </div>
          </div>
        </div>
      )}

      {showScoring && (
        <ScoringModal variant={state.variant} onClose={() => setShowScoring(false)} />
      )}

      {showTutorial && <VisualTutorialModal onClose={handleCloseTutorial} />}

      {showInstallPrompt && (
        <InstallPromptModal
          canInstall={canInstall}
          solvedCount={totalRunsAllModes}
          onInstall={handleConfirmInstallPrompt}
          onDismiss={handleDismissInstallPrompt}
        />
      )}
    </main>
  );
}
