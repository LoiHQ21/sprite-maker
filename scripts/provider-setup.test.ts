import { describe, expect, test } from "bun:test";
import { isProviderReady, providerSetupNotice, providerStatusLabel, readyAgentProviders, splitInlineCode } from "../src/lib/provider-setup";
import type { ProviderStatus } from "../src/lib/types";

function provider(id: string, status: string, overrides: Partial<ProviderStatus> = {}): ProviderStatus {
  return {
    id, name: id[0].toUpperCase() + id.slice(1), kind: "agent", installed: status !== "not_installed", status, detail: `${id} detail`, modes: [],
    capabilities: { textInput: true, imageInput: true, multipleImageInput: true, imageEditing: false, masks: false, transparency: true, structuredOutput: true, videoAnimation: false, imageToImage: true, maximumReferenceImages: 4 },
    configurable: false, hasApiKey: false, ...overrides,
  };
}

describe("provider setup helpers", () => {
  test("ready and detected providers can take requests", () => {
    expect(isProviderReady(provider("codex", "ready"))).toBe(true);
    expect(isProviderReady(provider("gemini", "detected"))).toBe(true);
    expect(isProviderReady(provider("codex", "needs_auth"))).toBe(false);
    expect(isProviderReady(undefined)).toBe(false);
  });

  test("only ready agent providers are offered", () => {
    const providers = [provider("codex", "not_installed"), provider("cursor", "ready"), provider("imagegen", "ready", { kind: "image" })];
    expect(readyAgentProviders(providers).map(item => item.id)).toEqual(["cursor"]);
  });

  test("no notice when the chat provider is ready", () => {
    expect(providerSetupNotice(provider("codex", "ready"), [])).toBeUndefined();
  });

  test("explains a missing install and passes the backend detail through", () => {
    const codex = provider("codex", "not_installed", { detail: "Install the Codex CLI, then run `codex login`" });
    const notice = providerSetupNotice(codex, [codex]);
    expect(notice?.title).toBe("Codex is not installed");
    expect(notice?.detail).toBe("Install the Codex CLI, then run `codex login`");
    expect(notice?.label).toBe("Not installed");
    expect(notice?.alternative).toBeUndefined();
  });

  test("asks for sign-in when the CLI is installed but signed out", () => {
    const notice = providerSetupNotice(provider("cursor", "needs_auth"), []);
    expect(notice?.title).toBe("Sign in to Cursor");
    expect(notice?.label).toBe("Sign in required");
  });

  test("suggests another provider that already works", () => {
    const codex = provider("codex", "not_installed");
    const cursor = provider("cursor", "ready");
    expect(providerSetupNotice(codex, [codex, cursor])?.alternative?.id).toBe("cursor");
  });

  test("splits backtick commands out of setup text", () => {
    expect(splitInlineCode("Install the Codex CLI, then run `codex login`")).toEqual([
      { text: "Install the Codex CLI, then run ", code: false },
      { text: "codex login", code: true },
    ]);
    expect(splitInlineCode("No commands here")).toEqual([{ text: "No commands here", code: false }]);
  });

  test("handles a chat with no known provider", () => {
    const notice = providerSetupNotice(undefined, []);
    expect(notice?.title).toBe("No AI provider is set up");
    expect(providerStatusLabel(undefined)).toBe("Not set up");
  });
});
