import { describe, expect, it } from "vitest";
import { isValidDictionaryWord, WORDS_3, WORDS_4, WORDS_5 } from "@/data/dictionary";
import { findValidWords } from "@/engine/validator";
import type { Grid } from "@/engine/types";

function gridFromRows(rows: string[]): Grid {
  return rows.map((row, r) =>
    row.split("").map((letter, c) => ({
      id: `${r}-${c}`,
      letter,
      locked: false,
      lockedAxes: [],
      intersections: 0,
    })),
  );
}

describe("Expanded 3-5 letter dictionary for Impossible mode", () => {
  it("contains a comprehensive 3-5 letter vocabulary", () => {
    expect(WORDS_3.length).toBeGreaterThanOrEqual(1200);
    expect(WORDS_4.length).toBeGreaterThanOrEqual(5000);
    expect(WORDS_5.length).toBeGreaterThanOrEqual(12000);
  });

  it("recognizes common 3-5 letter words and plural forms", () => {
    const pluralsAndExpanded = [
      // 3-letter words & plurals
      "APE", "ELK", "EMU", "EWE", "GNU", "IMP", "KEG", "KOI", "OAF", "ORB", "PAW", "URN", "WOK", "YAK", "ZAP",
      "ADS", "AXE", "IDS",
      // 4-letter plurals & words
      "ACES", "APES", "ARKS", "AXES", "BAYS", "BUDS", "CABS", "DAMS", "EELS", "ELKS", "EMUS", "FIGS",
      "FURS", "GEMS", "HENS", "HOGS", "IMPS", "JAMS", "KEGS", "LIDS", "MUGS", "OATS", "ORBS", "OWLS",
      "OXEN", "PAWS", "PEGS", "PUPS", "RUGS", "URNS", "VANS", "WOKS", "YAKS", "ZAPS", "ZOOS",
      // 5-letter plurals & words
      "ACRES", "AXLES", "BIKES", "BOXES", "BUSES", "CAKES", "CAMPS", "CAVES", "CRABS", "ELVES",
      "FAXES", "FOXES", "FROGS", "GEESE", "KITES", "LAMPS", "LIMES", "PEARS", "PLUMS", "TACOS",
      "TAXES", "TEETH", "TENTS", "TILES", "TREES", "VENTS", "WAXES", "WINES", "WIVES",
    ];

    for (const word of pluralsAndExpanded) {
      expect(isValidDictionaryWord(word), `Expected "${word}" to be valid`).toBe(true);
    }

    expect(isValidDictionaryWord("QXZ")).toBe(false);
    expect(isValidDictionaryWord("ZZZZ")).toBe(false);
    expect(isValidDictionaryWord("XYZZZ")).toBe(false);
    expect(isValidDictionaryWord("PLANET")).toBe(false);
  });

  it("accepts plural 3-5 letter words in Impossible mode findValidWords", () => {
    const grid = gridFromRows([
      "BOXES",
      "QZQXQ",
      "OWLSZ",
      "QZQXQ",
      "TACOS",
    ]);

    const found = findValidWords(grid, "impossible").map((w) => w.word);
    expect(found).toContain("BOXES");
    expect(found).toContain("OWLS");
    expect(found).toContain("TACOS");
  });
});
