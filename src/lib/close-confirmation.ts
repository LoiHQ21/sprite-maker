/** Text for the "close Sprite Studio?" question, warning when chats are still generating. */
export function closeConfirmation(runningChats: number): { title: string; message: string } {
  if (runningChats > 0) {
    const chats = runningChats === 1 ? "1 chat is" : `${runningChats} chats are`;
    return {
      title: "Stop generating and close?",
      message: `${chats} still generating. Closing Sprite Studio stops ${runningChats === 1 ? "it" : "them"}, and unfinished results are lost.`,
    };
  }
  return {
    title: "Close Sprite Studio?",
    message: "Your projects are saved. You can pick up where you left off next time.",
  };
}
