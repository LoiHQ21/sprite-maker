import { contactSheet, reconstructionPrompt, type AiStep } from "./ai-guide";
import { maskColors, maskPrompt, recoverMasks } from "./ai-masks";
import { recoverViews } from "./ai-views";
import { buildFacings, loadCut, replaceCut, replaceView, type SingleSetup } from "./single";
import type { Raster, Sources } from "./volume";

export function reviewViews(prepared: Sources, draft: SingleSetup) {
  const front = prepared[0]!;
  return buildFacings(front, loadCut(front, draft), prepared, draft);
}

export function maskKind(draft: SingleSetup, i: number) {
  return i === 0 ? draft.kind : draft.angles?.[i]?.cut?.kind;
}

// Hand-painted labels belong to a specific drawing. Protect both together.
export function lockedAngles(step: AiStep, prepared: Sources, draft: SingleSetup, pins: boolean[]) {
  return Array.from({ length: 8 }, (_, i) =>
    maskKind(draft, i) === "manual" || !!pins[i] || (step === "views" && (!i || !!prepared[i])));
}

export function guideFor(step: AiStep, views: Raster[], locked: boolean[], notes: string) {
  return {
    guide: contactSheet(views),
    prompt: step === "views" ? reconstructionPrompt(locked, notes) : maskPrompt(),
  };
}

// Both file steps use square PNGs. Catch swapped files before a semantic
// label map can be converted into what looks like a shaded drawing.
function looksLikeMask(sheet: Raster) {
  const swatches = maskColors.map(hex => Number.parseInt(hex.slice(1), 16));
  const found = new Set<number>();
  const stride = Math.max(1, Math.floor(sheet.width / 180));
  let matching = 0, solid = 0;
  for (let y = 0; y < sheet.height; y+=stride) for (let x = 0; x < sheet.width; x+=stride) {
    const p = (y * sheet.width + x) * 4;
    if (sheet.data[p+3] < 128) continue;
    const r = sheet.data[p], g = sheet.data[p+1], b = sheet.data[p+2];
    if (r>220 && g<35 && b>220) continue;
    solid++;
    for (const swatch of swatches) {
      if (Math.abs((swatch>>16)-r)<32 && Math.abs((swatch>>8&255)-g)<32 && Math.abs((swatch&255)-b)<32) {
        matching++;
        found.add(swatch);
        break;
      }
    }
  }
  return found.size>=3 && matching > solid*.95;
}

export function applySheet(step: AiStep, sheet: Raster, views: Raster[], draft: SingleSetup, locked: boolean[]) {
  let next = draft, count = 0;
  if (step === "views") {
    if (looksLikeMask(sheet) && !looksLikeMask(views[0]))
      throw new Error("That looks like a clothing mask. Choose Clothing masks to import it.");
    const { views: candidates, issues, accepted } = recoverViews(sheet, views, locked);
    for (let i = 1; i < 8; ++i) if (accepted[i] && !locked[i]) {
      next = replaceView(next, i, candidates[i]);
      count++;
    }
    return { next, count, issues };
  }
  const { masks, issues, accepted } = recoverMasks(sheet, views, views.map(v => v.fabric!.labels));
  for (let i = 0; i < 8; ++i) {
    if (locked[i]) issues[i] = "";
    else if (accepted[i]) {
      next = replaceCut(next, i, views[i], masks[i], "ai");
      count++;
    }
  }
  return { next, count, issues };
}
