# Usability notes

Things that were hard to understand or use, found while learning and testing the app. Add an entry as soon as something is confusing, even before there's a fix. When it's fixed, move it to **Fixed** and say how.

Related: [Q&A](questions-and-answers.md) answers questions about how the app behaves; [engineering notes](engineering-notes.md) cover bugs and technical debt.

## Open

| Problem | Where | Idea for a fix |
| --- | --- | --- |
| Six features are greyed out in every project: character pack export, production score, direction sets, motion batch, character contract check, worktree palette. They need a "worktree", and nothing in the app can create one. | Animations editor → Pack, Align → Character and Production | Add a "New worktree" button in the sidebar (the dialog already exists), or let these features work in the General worktree. |
| Several tools quietly need a promoted anchor first, and nothing says so. | Animations → Align → Normalize to anchor, Motion batch | Say "Needs an anchor: Sprites → select a sprite → Set as character anchor" next to the disabled control. |
| **Queue motion batch** looks clickable when it is disabled. | Animations → Align → Character | Give it the same greyed-out style as the other buttons. |
| Too much is shown at once, in jargon: master, anchor, size contract, harden, facing. An empty project already shows ten Media Gallery tabs. | Media Gallery, frame tools | Hide advanced tabs until there's something in them; add short explanations or a glossary link. |
| New chats always start at Rig and Mid (128×128); there's no way to change those defaults. | Chat settings → Animation, Generation | Add both to Settings → Defaults for new chats. |
| The Animate dialog feels like it "doesn't do much": it only collects a motion and a mode, then the work happens in the chat with no hint of how long it takes. | Sprite viewer → Animate in chat | Say in the dialog what happens next ("the AI places joints, about 1–3 minutes, then frames render on your computer"). |
| Placing joints can take minutes, and the only progress shown is "Suggesting joint points and pose frames". | Chat progress panel | Show elapsed time against the five-minute limit. |
| Every `/animate` asks the AI to place the joints again, even for a sprite that already has a rig. | `/animate` | Reuse the saved rig for that sprite and only ask the AI for new poses. |
| Codex chats default to "xhigh" reasoning, which makes every request slow. Joint placement is now capped at medium, but drawing still uses xhigh. | Chat settings → Provider | Default new Codex chats to medium, or explain the trade-off next to the Reasoning menu. |
| Error text from the backend says "Auto-suggest", but the button is called **Auto place**. | Rig failure messages | Use one name everywhere. |
| Windows shows "unknown publisher" when installing. | Installer | Sign the installer (needs a code-signing certificate). |
| The MCP server reads a different database folder from the desktop app, so its work doesn't appear in the app. | MCP server | Bring in the unmerged upstream fix (JohnKinyanjui/sprite-maker pull request 18). |

## Fixed

| Problem | Fix |
| --- | --- |
| The interface was half Italian. | Everything translated to English. The Guide keeps an Italian version behind its language toggle. |
| Nothing explained that an AI tool must be installed; the chat just disabled the send button. | First-launch checklist, a setup card in the chat that names the missing tool, and an offer to switch to a tool that's ready. |
| The in-app Guide opened in Italian, showed raw `#` and `>` characters, and its contents links jumped to the wrong section. | Opens in English, renders properly, links fixed. |
| The README described a different version of the app. | New quick start, corrected tabs, shortcuts, sizes, and commands. |
| It wasn't clear which settings are defaults and which are per chat. | Settings sidebar split into "Defaults for new chats" and "Setup"; each chat-settings tab says what it starts from. |
| Closing the window had no confirmation. | Asks first, and warns when chats are still generating. |
| A failed animation left nothing in the chat. The error was a red pop-up that vanished after four seconds. | The failure is written into the chat, marked Failed, with a plain explanation, what to try, and the technical detail. Error pop-ups stay until closed. |
| Rig warnings ("the legs never separate", "no profile fits well") appeared as red errors although the animation carried on. | Shown as notices instead. |
| After using the Animate dialog, the chat showed a long block of internal instructions as your message. | Shows the short request, for example `/animate Walk`. |
| The motion text sent to the AI included the rest of the instructions ("Walk. Plan a repeatable loop…"). | The motion stops at the end of its sentence. |
| **Edit sprite** on a chat result only opened the viewer. | Renamed **Open sprite**. |
| When the AI's poses moved too little ("the body stays rigid"), the automatic retry with bigger motion never ran: backend errors arrive as objects, and the check expected text. | Fixed. The retry now runs. |
| Joint placement used the chat's reasoning level ("xhigh" for Codex) and hit the five-minute limit. | Joint placement is capped at medium reasoning. Timeouts get their own explanation in the chat. |
| Settings → Providers showed commands with raw backticks. | Shown as inline code. |
