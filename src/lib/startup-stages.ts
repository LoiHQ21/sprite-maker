const STAGE_LABELS: Record<string, string> = {
  "opening project": "Opening project…",
  "saving the active project": "Saving the active project…",
  "loading project assets and tools": "Loading assets and tools…",
  "restoring the active worktree": "Restoring your workspace…",
  "loading chats and animations": "Loading chats and animations…",
  "syncing generations": "Syncing generations…",
  "restoring chat preview": "Restoring the chat preview…",
  "detecting providers": "Checking AI providers…",
};

/** User-facing label for a workspace-load stage id. */
export function startupStageLabel(stage: string): string {
  return STAGE_LABELS[stage] ?? stage;
}
