import type { Context } from "grammy";
import { webSearchAction } from "../../services/research.service.js";
import { chunkMessage } from "../../utils/chunk.js";
import { escapeMarkdownText, escapeMarkdownUrl } from "../../utils/sanitize.js";

function cleanTitle(title: string): string {
  return escapeMarkdownText(title.replace(/[[\]]/g, "").trim());
}

export async function handleSearch(ctx: Context): Promise<void> {
  const query = ctx.match;

  if (!query || typeof query !== "string" || query.trim().length === 0) {
    await ctx.reply(
      "💡 **Usage**: `/search <query>`\n\nExample: `/search Next.js 15 breaking changes`",
      { parse_mode: "Markdown" }
    );
    return;
  }

  await ctx.replyWithChatAction("typing").catch(() => {});

  try {
    const result = await webSearchAction(query.trim(), { maxResults: 3 });

    const safeQuery = escapeMarkdownText(query.trim());
    let response = `🔍 **Search Results for:** _${safeQuery}_\n\n`;

    if (result.answer) {
      response += `**Summary**: ${escapeMarkdownText(result.answer)}\n\n`;
    }

    if (result.results.length > 0) {
      response += `**Sources**:\n`;
      for (const item of result.results) {
        const title = cleanTitle(item.title) || "Source";
        const safeUrl = escapeMarkdownUrl(item.url);
        const snippet = escapeMarkdownText(item.snippet);
        response += `• [${title}](${safeUrl})\n  ${snippet}\n\n`;
      }
    } else {
      response += "No direct results found.";
    }

    const chunks = chunkMessage(response.trim(), 4000);
    for (const chunk of chunks) {
      await ctx
        .reply(chunk, {
          parse_mode: "Markdown",
          link_preview_options: { is_disabled: true },
        })
        .catch(async () => {
          await ctx.reply(chunk, {
            link_preview_options: { is_disabled: true },
          });
        });
    }
  } catch (error) {
    await ctx.reply(
      `⚠️ Search failed: ${error instanceof Error ? error.message : "Unknown error"}`
    );
  }
}
