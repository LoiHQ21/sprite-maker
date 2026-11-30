import type { ProviderStatus } from "$lib/types";

/** What the user has to do before a chat provider can generate anything. */
export type ProviderSetupNotice = {
  title: string;
  detail: string;
  /** Short status word for the chat header. */
  label: string;
  /** Another agent provider that already works and could be used instead. */
  alternative?: ProviderStatus;
};

/** A provider can take requests once its CLI is installed and (as far as we can tell) signed in. */
export function isProviderReady(provider?: Pick<ProviderStatus, "status">): boolean {
  return provider?.status === "ready" || provider?.status === "detected";
}

/** Agent (chat) providers that are ready to use right now. */
export function readyAgentProviders(providers: ProviderStatus[]): ProviderStatus[] {
  return providers.filter(provider => provider.kind === "agent" && isProviderReady(provider));
}

/** Short status word shown next to a provider name. */
export function providerStatusLabel(provider?: Pick<ProviderStatus, "status">): string {
  switch (provider?.status) {
    case "ready": return "Ready";
    case "detected": return "Detected";
    case "not_installed": return "Not installed";
    case "needs_auth": return "Sign in required";
    case "probe_failed": return "Check failed";
    default: return "Not set up";
  }
}

/**
 * Explain why a chat cannot send yet, or return undefined when the provider is ready.
 * `providers` is the full detected list, used to suggest one that already works.
 */
export function providerSetupNotice(provider: ProviderStatus | undefined, providers: ProviderStatus[]): ProviderSetupNotice | undefined {
  if (isProviderReady(provider)) return undefined;
  const alternative = readyAgentProviders(providers).find(item => item.id !== provider?.id);
  const label = providerStatusLabel(provider);
  if (!provider) {
    return {
      title: "No AI provider is set up",
      detail: "Sprite Studio generates art through an AI command-line tool that you install and sign in to yourself: Codex, Cursor, or Antigravity.",
      label,
      alternative,
    };
  }
  const title = provider.status === "not_installed" ? `${provider.name} is not installed`
    : provider.status === "needs_auth" ? `Sign in to ${provider.name}`
    : provider.status === "probe_failed" ? `${provider.name} could not be checked`
    : `${provider.name} is not set up`;
  return {
    title,
    detail: provider.detail || "Install this provider's command-line tool and sign in, then press Detect again in Settings.",
    label,
    alternative,
  };
}

/** Split text on `backticks` so commands such as `codex login` can be shown as inline code. */
export function splitInlineCode(text: string): { text: string; code: boolean }[] {
  return text.split("`").map((part, index) => ({ text: part, code: index % 2 === 1 })).filter(part => part.text);
}
