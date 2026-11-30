import { describe, expect, test } from "bun:test";
import { explainRigFailure, rigFailureMessage } from "../src/lib/rig-failure";

const studioError = (code: string, message: string) => JSON.stringify({ code, message });

describe("rig failure explanations", () => {
  test("missing joint positions", () => {
    const result = explainRigFailure(studioError("rig_suggestion_missing", "The provider replied without a rig-suggestion JSON block."));
    expect(result.code).toBe("rig_suggestion_missing");
    expect(result.headline).toContain("joint positions");
    expect(result.tips.length).toBe(3);
  });

  test("motion too small", () => {
    expect(explainRigFailure(studioError("imperceptible_rig_motion", "x")).headline).toContain("didn't move the character enough");
    expect(explainRigFailure(studioError("missing_body_motion", "x")).headline).toContain("body stayed stiff");
  });

  test("timeouts explain the five-minute limit", () => {
    const result = explainRigFailure({ code: "provider_timeout", message: "Codex CLI did not answer within five minutes." });
    expect(result.headline).toContain("five minutes");
    expect(result.tips[1]).toContain("Reasoning");
  });

  test("AI tool errors point at provider settings", () => {
    expect(explainRigFailure(studioError("provider_error", "timed out")).tips[0]).toContain("Settings → Providers");
  });

  test("unknown errors still explain what to try", () => {
    const result = explainRigFailure(new Error("disk full"));
    expect(result.code).toBeUndefined();
    expect(result.detail).toBe("disk full");
    expect(result.tips.at(-1)).toContain("Debug log");
  });

  test("message keeps the technical detail and strips backticks", () => {
    const text = rigFailureMessage(explainRigFailure(studioError("render_failed", "bad `bone`")), "knight");
    expect(text).toStartWith("**Animation failed for knight.**");
    expect(text).toContain("Technical detail: `render_failed: bad 'bone'`");
  });
});
