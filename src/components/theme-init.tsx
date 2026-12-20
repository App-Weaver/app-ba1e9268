"use client";

import { useEffect } from "react";
import { applyTheme } from "@/lib/theme";
import { readProgressField } from "@/lib/browser-progress";
import { useProgressVersion } from "./ProgressSync";

export function ThemeInit() {
  const version = useProgressVersion();
  useEffect(() => {
    applyTheme(readProgressField("preference", "theme") ?? "parchment");
  }, [version]);

  return null;
}
