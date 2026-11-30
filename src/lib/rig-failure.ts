import { errorMessage, studioErrorCode } from "$lib/types";

/** Plain-language explanation of why a rig animation failed and what to try next. */
export type RigFailureExplanation = { headline: string; tips: string[]; code?: string; detail: string };

const TOO_STATIC = new Set([
  "static_rig", "static_rig_loop", "imperceptible_rig_motion", "duplicate_rig_frames", "missing_body_motion",
]);

export function explainRigFailure(error: unknown): RigFailureExplanation {
  const code = studioErrorCode(error);
  const detail = errorMessage(error);
  const rigTab = "Open **Media Gallery → Rig**, check that the points sit on the joints (use **Auto place** if there are none), adjust the poses, then click **Render animation**.";
  if (code === "rig_suggestion_missing") {
    return { code, detail, headline: "The AI didn't send back joint positions in the format Sprite Studio needs.", tips: [
      "Send the same request again. AI replies vary, and a second try often works.",
      rigTab,
      "Try a different AI tool for this chat under **Chat settings → Provider**.",
    ] };
  }
  if (code && TOO_STATIC.has(code)) {
    return { code, detail, headline: "The poses the AI suggested didn't move the character enough (for example, the legs moved but the body stayed stiff), even after an automatic second try with bigger motion.", tips: [
      "Ask for bigger movement, for example `/animate walk cycle with big leg swings and arm swings`.",
      rigTab,
    ] };
  }
  if (code === "root_loop_drift") {
    return { code, detail, headline: "The character didn't end where it started, so the loop would jump.", tips: [
      "Send the request again.",
      rigTab,
    ] };
  }
  if (code === "render_failed" || code === "morphology_failed") {
    return { code, detail, headline: "Sprite Studio couldn't build the rig for this image.", tips: [
      "Check that the sprite is one figure on a transparent background, with arms and legs visibly apart from the body.",
      rigTab,
    ] };
  }
  if (code === "provider_timeout") {
    return { code, detail, headline: "The AI tool took longer than five minutes to place the joints, so Sprite Studio stopped waiting.", tips: [
      "Send the request again. Joint placement now uses medium reasoning, which answers faster.",
      "If it still times out, lower **Reasoning** under **Chat settings → Provider**.",
      rigTab,
    ] };
  }
  if (code === "provider_error" || code === "process_error" || code === "invalid_provider") {
    return { code, detail, headline: "The AI tool stopped with an error before it finished.", tips: [
      "Check **Settings → Providers**: the tool should say **Ready**. If it says sign in, sign in and click **Detect again**.",
      "Send the request again; the AI service may have had a temporary problem.",
    ] };
  }
  return { code, detail, headline: "Something went wrong while animating.", tips: [
    "Send the request again.",
    rigTab,
    "If it keeps failing, click **Debug log** (top right of the chat) and share the file.",
  ] };
}

/** Chat message recorded when a rig animation fails, so the reason stays visible. */
export function rigFailureMessage(explanation: RigFailureExplanation, spriteName: string): string {
  const tips = explanation.tips.map(tip => `- ${tip}`).join("\n");
  const technical = explanation.code ? `${explanation.code}: ${explanation.detail}` : explanation.detail;
  return `**Animation failed for ${spriteName}.** ${explanation.headline}\n\nWhat to try:\n${tips}\n\nTechnical detail: \`${technical.replace(/`/g, "'")}\``;
}
