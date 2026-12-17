/**
 * EN: Size labels of design V3. Stored as "6US/38EUR/S" (US/EU/letter); shown as the letter with "6 US · 38 EU" below,
 *     and sorted along the scale (00, 0, 2…22, then waist sizes (26W), letters, one size).
 * PT: Tamanhos do design V3. Guardados como "6US/38EUR/S"; mostrados como a letra com "6 US · 38 EU" por baixo, e
 *     ordenados pela escala (00, 0, 2…22, depois cintura (26W), letras, tamanho único).
 */

export interface SizeParts {
  letter: string; // "S", "Único", "26W", "38 EU"
  detail: string | null; // "6 US · 38 EU" or null
}

/**
 * EN: Women's shoe sizes (US → EU, cm), from the Eterna size guide (Informações → Tamanhos); half sizes as usual.
 * PT: Tamanhos de sapatos de senhora (US → EU, cm), da tabela da Eterna (Informações → Tamanhos); meios números habituais.
 */
export const SHOES: Record<string, [eu: number, cm: number]> = {
  "5": [35, 22],
  "5.5": [35.5, 22.5],
  "6": [36, 23],
  "6.5": [37, 23.5],
  "7": [37.5, 24],
  "7.5": [38, 24.5],
  "8": [38.5, 25],
  "8.5": [39, 25.5],
  "9": [40, 26],
  "9.5": [41, 26.5],
  "10": [42, 27],
  "10.5": [42.5, 27.5],
  "11": [43, 28],
};

/**
 * EN: Letter-only sizes (e.g. "XL"), from the Eterna size guide (Informações → Tamanhos); XXS from the catalogue scale.
 * PT: Tamanhos só com letra (ex. "XL"), da tabela da Eterna (Informações → Tamanhos); XXS da escala do catálogo.
 */
const LETTER_SIZES: Record<string, string> = {
  XXS: "00–0 US · 30–32 EU",
  XS: "2 US · 32–34 EU",
  S: "4–6 US · 36–38 EU",
  M: "8–10 US · 40–42 EU",
  L: "12–14 US · 44–46 EU",
  XL: "16–18 US · 48–50 EU",
  XXL: "20–22 US · 52–54 EU",
  XXXL: "24 US · 56 EU",
};

/**
 * EN: Trouser sizes "26W" = waist in inches (W = waist), not plus sizes: waist in cm and the usual EU size.
 * PT: Tamanhos de calças "26W" = cintura em polegadas (W = waist), não plus size: cintura em cm e o tamanho EU habitual.
 */
export const WAIST: Record<string, [cm: number, eu: number]> = {
  "24W": [61, 32],
  "25W": [64, 33],
  "26W": [66, 34],
  "27W": [69, 35],
  "28W": [71, 36],
  "29W": [74, 37],
  "30W": [76, 38],
  "31W": [79, 39],
  "32W": [81, 40],
  "33W": [84, 41],
  "34W": [86, 42],
  "36W": [91, 44],
  "38W": [97, 46],
  "40W": [102, 48],
};

/**
 * EN: Body measurements per size (cm), for the size guide page (Informações → Tamanhos). XS–XL are Eterna's own table
 *     (old eterna.co.mz); XXL (20–22 US) and XXXL (24 US) continue it with the same steps (owner 2026-11-30: "a tabela
 *     certa"; the old text had XXL as 20 US only and no hips).
 * PT: Medidas do corpo por tamanho (cm), para a página do guia (Informações → Tamanhos). XS–XL são da tabela da Eterna
 *     (eterna.co.mz antigo); XXL (20–22 US) e XXXL (24 US) continuam-na com os mesmos passos (dona 30-11-2026).
 */
export const SIZE_CHART: { letter: string; us: string; eu: string; bust: string; waist: string; hips: string }[] = [
  { letter: "XS", us: "2", eu: "32–34", bust: "85–87", waist: "68–70", hips: "91–93" },
  { letter: "S", us: "4–6", eu: "36–38", bust: "88–91", waist: "71–75", hips: "94–98" },
  { letter: "M", us: "8–10", eu: "40–42", bust: "92–99", waist: "76–82", hips: "99–105" },
  { letter: "L", us: "12–14", eu: "44–46", bust: "100–106", waist: "83–90", hips: "106–113" },
  { letter: "XL", us: "16–18", eu: "48–50", bust: "107–114", waist: "91–97", hips: "114–119" },
  { letter: "XXL", us: "20–22", eu: "52–54", bust: "115–122", waist: "98–105", hips: "120–127" },
  { letter: "XXXL", us: "24", eu: "56", bust: "123–130", waist: "106–113", hips: "128–135" },
];

/**
 * EN: The size finder's steps (eterna.co.mz "Tabela completa", one row per US size): the largest body measurement (cm)
 *     each size fits. EU follows the site's sizes (US + 32: 8 US = 40 EU).
 * PT: Os passos do «Não sei o meu tamanho» (tabela completa do eterna.co.mz, uma linha por tamanho US): a maior medida
 *     do corpo (cm) que cada tamanho veste. O EU segue os tamanhos do site (US + 32: 8 US = 40 EU).
 */
export const SIZE_STEPS: { letter: string; us: number; bust: number; waist: number; hips: number }[] = [
  { letter: "XXS", us: 0, bust: 80, waist: 61, hips: 90 },
  { letter: "XS", us: 2, bust: 83, waist: 64, hips: 93 },
  { letter: "S", us: 4, bust: 86, waist: 67, hips: 96 },
  { letter: "S", us: 6, bust: 89, waist: 70, hips: 99 },
  { letter: "M", us: 8, bust: 92, waist: 73, hips: 102 },
  { letter: "M", us: 10, bust: 95, waist: 76, hips: 105 },
  { letter: "L", us: 12, bust: 99, waist: 80, hips: 109 },
  { letter: "L", us: 14, bust: 104, waist: 85, hips: 114 },
  { letter: "XL", us: 16, bust: 109, waist: 90, hips: 119 },
  { letter: "XL", us: 18, bust: 114, waist: 95, hips: 124 },
  { letter: "XXL", us: 20, bust: 119, waist: 100, hips: 129 },
  { letter: "XXL", us: 22, bust: 124, waist: 105, hips: 134 },
  { letter: "XXXL", us: 24, bust: 130, waist: 113, hips: 142 },
];

export type Measure = "bust" | "waist" | "hips";
export type FoundSize = {
  step: (typeof SIZE_STEPS)[number];
  eu: number;
  /** EN: Each measurement's own size. PT: O tamanho de cada medida. */
  by: Partial<Record<Measure, (typeof SIZE_STEPS)[number]>>;
  /** EN: A measurement fell between two letters (rounded up). PT: Uma medida ficou entre duas letras (arredondou para cima). */
  between: { from: string; to: string } | null;
  /** EN: Larger than the largest size. PT: Maior do que o maior tamanho. */
  over: boolean;
};

/**
 * EN: The size for these measurements: each one takes the smallest size that fits it, and the largest of them wins, so
 *     between two sizes the larger is always suggested (owner 2026-12-17).
 * PT: O tamanho para estas medidas: cada uma fica com o menor tamanho que a veste e ganha o maior deles, por isso entre
 *     dois tamanhos sugere-se sempre o maior (dona 17-12-2026).
 */
export function findSize(measures: Partial<Record<Measure, number>>): FoundSize | null {
  const by: FoundSize["by"] = {};
  let best = -1;
  let over = false;
  let between: FoundSize["between"] = null;
  for (const m of ["bust", "waist", "hips"] as Measure[]) {
    const x = measures[m];
    if (x == null || !Number.isFinite(x)) continue;
    let i = SIZE_STEPS.findIndex((s) => x <= s[m]);
    if (i < 0) {
      i = SIZE_STEPS.length - 1;
      over = true;
    }
    by[m] = SIZE_STEPS[i];
    const below = SIZE_STEPS[i - 1];
    if (below && x > below[m] && x < SIZE_STEPS[i][m] && below.letter !== SIZE_STEPS[i].letter && i >= best) between = { from: below.letter, to: SIZE_STEPS[i].letter };
    best = Math.max(best, i);
  }
  if (best < 0) return null;
  const step = SIZE_STEPS[best];
  if (between && between.to !== step.letter) between = null;
  return { step, eu: step.us + 32, by, between, over };
}

/** EN: US number of a site size ("8US/40EUR/M" → 8). PT: Número US de um tamanho do site. */
export function usOf(size: string): number | null {
  const m = size.match(/^(\d+)US\//);
  return m ? Number(m[1]) : null;
}

export function sizeParts(size: string): SizeParts {
  const parts = size.split("/");
  if (parts.length === 3) {
    const us = parts[0].replace(/US$/, " US").replace(/^(\d+)P$/, "$1 P");
    return { letter: parts[2], detail: `${us} · ${parts[1].replace(/EUR$/, " EU")}` };
  }
  // EN: Shoes ("7.5" = US): the EU size large, US and cm below, like clothes (owner 2026-11-22).
  // PT: Sapatos ("7.5" = US): o tamanho europeu em grande, US e cm por baixo, como na roupa (dona 22-11-2026).
  const shoe = SHOES[size];
  if (shoe) return { letter: `${shoe[0]} EU`, detail: `${size} US · ${shoe[1]} cm` };
  const waist = WAIST[size.toUpperCase()];
  if (waist) return { letter: size.toUpperCase(), detail: `${waist[0]} cm · ${waist[1]} EU` };
  return { letter: size === "Tamanho único" ? "Único" : size, detail: LETTER_SIZES[size.toUpperCase()] ?? null };
}

const LETTERS = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"];

function sizeKey(size: string): number {
  const eu = size.match(/\/(\d+)EUR\//);
  if (eu) return Number(eu[1]);
  const w = size.match(/^(\d+)W$/);
  if (w) return 100 + Number(w[1]);
  const shoe = size.match(/^(\d+(?:\.\d)?)$/);
  if (shoe) return 150 + Number(shoe[1]);
  const letter = LETTERS.indexOf(size);
  if (letter >= 0) return 200 + letter;
  return size === "Único" ? 400 : 300;
}

/**
 * EN: Order of a size from the smallest to the largest across kinds: the letter first (XS…XXXL, "18US/50EUR/XL" counts
 *     as XL), then the number inside it; sizes without a letter after.
 * PT: Ordem de um tamanho do mais pequeno ao maior: primeiro a letra (XS…XXXL; "18US/50EUR/XL" conta como XL), depois o
 *     número; tamanhos sem letra no fim.
 */
export function sizeRank(size: string): number {
  const letter = LETTERS.indexOf(sizeParts(size).letter.toUpperCase());
  return (letter >= 0 ? letter : 9) * 1000 + sizeKey(size);
}

export function sortSizes(sizes: string[]): string[] {
  return [...sizes].sort((a, b) => sizeKey(a) - sizeKey(b));
}
