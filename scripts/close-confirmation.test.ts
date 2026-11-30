import { describe, expect, test } from "bun:test";
import { closeConfirmation } from "../src/lib/close-confirmation";

describe("close confirmation", () => {
  test("plain question when nothing is running", () => {
    expect(closeConfirmation(0).title).toBe("Close Sprite Studio?");
  });

  test("warns about one running chat", () => {
    const { title, message } = closeConfirmation(1);
    expect(title).toBe("Stop generating and close?");
    expect(message).toStartWith("1 chat is still generating");
    expect(message).toContain("stops it");
  });

  test("warns about several running chats", () => {
    const { message } = closeConfirmation(3);
    expect(message).toStartWith("3 chats are still generating");
    expect(message).toContain("stops them");
  });
});
