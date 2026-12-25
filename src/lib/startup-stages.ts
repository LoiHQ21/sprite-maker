const STAGE_LABELS: Record<string, string> = {
  "opening project": "Opening project…",
  "saving the active project": "Saving active project…",
  "loading project assets and tools": "Loading assets and tools…",
  "restoring the active worktree": "Restoring collection…",
  "loading chats and animations": "Loading chats and animations…",
  "syncing generations": "Syncing creations…",
  "restoring chat preview": "Restoring chat preview…",
  "detecting providers": "Checking AI providers…",
};

/** User-facing label for a workspace-load stage id. */
export function startupStageLabel(stage: string): string {
  return STAGE_LABELS[stage] ?? stage;
}
