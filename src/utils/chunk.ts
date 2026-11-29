/**
 * Detects if the given text ends inside an unclosed markdown code fence (```).
 * If inside, returns the language identifier of the active code fence.
 * If not inside, returns null.
 */
export function getOpenCodeFence(text: string): string | null {
  const fenceRegex = /^\s*```([a-zA-Z0-9_-]*)/gm;
  let match: RegExpExecArray | null;
  let isOpen = false;
  let currentLang = "";

  while ((match = fenceRegex.exec(text)) !== null) {
    if (!isOpen) {
      isOpen = true;
      currentLang = match[1] || "";
    } else {
      isOpen = false;
      currentLang = "";
    }
  }

  return isOpen ? currentLang : null;
}

const FENCE_CLOSE = "\n```";

interface SplitPoint {
  cutIndex: number;
  skipCount: number;
  boundaryType: "paragraph" | "line" | "space" | "hard";
}

function findSplitPoint(candidate: string, allowNewlineSplits = true): SplitPoint {
  if (allowNewlineSplits) {
    const lastDoubleNewline = candidate.lastIndexOf("\n\n");
    if (lastDoubleNewline > 0) {
      return { cutIndex: lastDoubleNewline, skipCount: 2, boundaryType: "paragraph" };
    }
    const lastNewline = candidate.lastIndexOf("\n");
    if (lastNewline > 0) {
      return { cutIndex: lastNewline, skipCount: 1, boundaryType: "line" };
    }
  }
  const lastSpace = candidate.lastIndexOf(" ");
  if (lastSpace > 0) {
    return { cutIndex: lastSpace, skipCount: 1, boundaryType: "space" };
  }
  return { cutIndex: candidate.length, skipCount: 0, boundaryType: "hard" };
}

function applySplit(
  remaining: string,
  limit: number,
  allowNewlineSplits = true
): { chunk: string; nextRemaining: string } {
  const split = findSplitPoint(remaining.slice(0, limit), allowNewlineSplits);
  const chunk = remaining.slice(0, split.cutIndex);
  let nextRemaining = remaining.slice(split.cutIndex + split.skipCount);
  if (split.boundaryType === "paragraph" || split.boundaryType === "line") {
    nextRemaining = nextRemaining.trimStart();
  }
  return { chunk, nextRemaining };
}

/**
 * Splits a long text message into chunks of up to `maxLength` characters,
 * preferring boundaries in order:
 * 1. Double newlines (paragraphs)
 * 2. Single newlines (lines)
 * 3. Spaces (words)
 * 4. Hard character limit (fallback)
 *
 * Ensures that if a chunk boundary falls inside a markdown code block,
 * the code block is cleanly closed at the end of the chunk and reopened
 * at the beginning of the next chunk without exceeding `maxLength`.
 */
export function chunkMessage(text: string, maxLength = 4000): string[] {
  if (!text || text.length === 0) {
    return [];
  }
  if (text.length <= maxLength) {
    return [text];
  }

  const chunks: string[] = [];
  let remaining = text;

  while (remaining.length > 0) {
    if (remaining.length <= maxLength) {
      chunks.push(remaining);
      break;
    }

    let { chunk, nextRemaining } = applySplit(remaining, maxLength);

    // Check if chunk ends inside an open code fence
    let openLang = getOpenCodeFence(chunk);
    if (openLang !== null && maxLength > FENCE_CLOSE.length) {
      const fenceBudget = maxLength - FENCE_CLOSE.length;
      // Reserve space for the closing fence so the final chunk never exceeds maxLength
      if (chunk.length > fenceBudget) {
        ({ chunk, nextRemaining } = applySplit(remaining, fenceBudget));
        openLang = getOpenCodeFence(chunk);
      }

      if (openLang !== null) {
        let reopenPrefix = "```" + openLang + "\n";
        // Avoid splitting right after the opening fence line with zero content consumed
        if (reopenPrefix.length + nextRemaining.length >= remaining.length) {
          ({ chunk, nextRemaining } = applySplit(remaining, fenceBudget, false));
          openLang = getOpenCodeFence(chunk);
          reopenPrefix = openLang !== null ? "```" + openLang + "\n" : "";
        }

        if (
          openLang !== null &&
          chunk.length + FENCE_CLOSE.length <= maxLength &&
          reopenPrefix.length + nextRemaining.length < remaining.length
        ) {
          chunk = chunk + FENCE_CLOSE;
          nextRemaining = reopenPrefix + nextRemaining;
        }
      }
    }

    chunks.push(chunk);
    remaining = nextRemaining;
  }

  return chunks;
}
