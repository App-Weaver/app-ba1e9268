"use client";

import { useEffect } from "react";
import { applyTheme, loadSavedTheme } from "@/lib/theme";

export function ThemeInit() {
  useEffect(() => {
    applyTheme(loadSavedTheme());
  }, []);

  return null;
}
