import { describe, it, expect, vi, beforeEach } from "vitest";
import { errorHandler } from "./error.js";
import { env, setEnv } from "../../config/env.js";
import { InMemoryDataStore } from "../../db/in-memory-datastore.js";
import { setDataStore } from "../../db/datastore-provider.js";

describe("errorHandler secret redaction", () => {
  let store: InMemoryDataStore;

  beforeEach(() => {
    store = new InMemoryDataStore();
    setDataStore(store);
    setEnv({
      ...env(),
      TELEGRAM_ALLOWED_USER_ID: 123456789,
      GEMINI_API_KEY: "AIzaSySecretTestKey123456789",
    });
  });

  it("redacts sensitive API keys before replying to Telegram and logging to activity_logs", async () => {
    const replies: string[] = [];
    const botErr = {
      ctx: {
        from: { id: 123456789 },
        update: { update_id: 999 },
        reply: vi.fn(async (msg: string) => {
          replies.push(msg);
          return {};
        }),
      },
      error: new Error("Request failed for key AIzaSySecretTestKey123456789"),
    } as any;

    await errorHandler(botErr);

    expect(replies.length).toBe(1);
    expect(replies[0]).not.toContain("AIzaSySecretTestKey123456789");
    expect(replies[0]).toContain("[REDACTED]");
    expect(store.activityLogs.length).toBe(1);
    expect(store.activityLogs[0].error).not.toContain("AIzaSySecretTestKey123456789");
    expect(store.activityLogs[0].error).toContain("[REDACTED]");
  });
});
