import type { Context } from "grammy";
import { storeMemory } from "../../services/memory.service.js";
import { escapeMarkdownText } from "../../utils/sanitize.js";

export async function handleRemember(ctx: Context): Promise<void> {
  const text = ctx.match;

  if (!text || typeof text !== "string" || text.trim().length === 0) {
    await ctx.reply(
      "💡 **Usage**: `/remember <fact to remember>`\n\nExample: `/remember Favorite coffee is Flat White with oat milk`",
      { parse_mode: "Markdown" }
    );
    return;
  }

  const trimmed = text.trim();
  try {
    await storeMemory(trimmed, ["user_note"], 3);
    const rawPreview = trimmed.length > 3500 ? `${trimmed.slice(0, 3497)}...` : trimmed;
    const escapedPreview = escapeMarkdownText(rawPreview);
    await ctx
      .reply(`✓ **Saved to long-term memory:**\n"${escapedPreview}"`, {
        parse_mode: "Markdown",
      })
      .catch(async () => {
        await ctx.reply(`✓ Saved to long-term memory:\n"${rawPreview}"`);
      });
  } catch (error) {
    await ctx.reply(
      `⚠️ Could not store memory: ${error instanceof Error ? error.message : "Unknown error"}`
    );
  }
}
