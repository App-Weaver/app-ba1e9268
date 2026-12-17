"use client";

import { Download, Smartphone, X } from "lucide-react";

interface InstallPromptModalProps {
  canInstall: boolean;
  solvedCount: number;
  onInstall: () => void;
  onDismiss: () => void;
}

export function InstallPromptModal({
  canInstall,
  solvedCount,
  onInstall,
  onDismiss,
}: InstallPromptModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Install Letterpress Lock"
      data-testid="install-prompt-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#181411]/70 p-4 backdrop-blur-xs"
    >
      <div className="animate-sheet-in w-full max-w-sm rounded-3xl border-2 border-[#d49a3a]/60 bg-[#faf5ec] p-5 text-[#231e1a] shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#9e3b24] text-[#f4ede2] shadow-xs">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[10px] font-bold tracking-[0.16em] text-[#9e3b24] uppercase">
                {solvedCount} Puzzles Solved
              </p>
              <h2 className="font-serif text-lg font-bold tracking-tight">
                Install Letterpress Lock?
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss install prompt"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6e6053] transition hover:bg-[#efe6d8] active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-[#5e5145]">
          Add Letterpress Lock to your home screen or desktop for full-screen standalone play and
          instant offline access to Daily and Practice puzzles.
        </p>

        {!canInstall && (
          <p className="mt-2.5 rounded-xl border border-[#dfd3c2] bg-[#f3eadc]/80 px-3 py-2 text-[11px] text-[#4a3e33]">
            On iPhone/iPad: tap <strong>Share</strong> then <strong>Add to Home Screen</strong>.
            On desktop Chrome/Edge: click the install icon in the address bar.
          </p>
        )}

        <div className="mt-4 flex gap-2">
          {canInstall ? (
            <button
              type="button"
              data-testid="install-prompt-confirm"
              onClick={onInstall}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#9e3b24] px-4 text-xs font-bold text-white shadow-sm transition hover:bg-[#87311d] active:scale-[0.98]"
            >
              <Download className="h-4 w-4" />
              <span>Install App</span>
            </button>
          ) : null}
          <button
            type="button"
            data-testid="install-prompt-dismiss"
            onClick={onDismiss}
            className={`flex min-h-[44px] items-center justify-center rounded-xl border border-[#d6c9b8] bg-white px-4 text-xs font-semibold text-[#231e1a] transition hover:bg-[#efe6d8] active:scale-[0.98] ${
              canInstall ? "flex-1" : "w-full"
            }`}
          >
            {canInstall ? "Not Now" : "Got It"}
          </button>
        </div>
      </div>
    </div>
  );
}
