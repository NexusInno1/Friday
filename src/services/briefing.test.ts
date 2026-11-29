import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  isLowQualityTitle,
  buildWhyItMatters,
  extractSourceAndCleanHeadline,
  queryTavilyCategory,
  fetchCategoryNews,
  BRIEFING_CATEGORIES,
} from "./briefing.service.js";
import { env, setEnv } from "../config/env.js";

describe("Briefing Service - Quality & Sourcing Enhancements", () => {
  describe("isLowQualityTitle", () => {
    it("filters out SEC forms and crypto ETF filings", () => {
      expect(
        isLowQualityTitle("Form S-1/A CANARY STAKED INJ ETF For: 8 November", "https://in.investing.com/etf")
      ).toBe(true);
      expect(
        isLowQualityTitle("Form 10-K Annual Filing - SEC Filing", "https://sec.gov/filing")
      ).toBe(true);
      expect(
        isLowQualityTitle("Company files Form 8-K with regulators", "https://marketwatch.com/filing")
      ).toBe(true);
    });

    it("filters out weekly quotes, open mics, and retrospective blog posts", () => {
      expect(
        isLowQualityTitle("More quotes of the week - Homepaddock", "https://homepaddock.co.nz")
      ).toBe(true);
      expect(
        isLowQualityTitle("Open Mike 09/11/2026 – The Standard", "https://thestandard.org.nz")
      ).toBe(true);
      expect(
        isLowQualityTitle("Post 2026 Election Reflections – The Standard", "https://thestandard.org.nz")
      ).toBe(true);
    });

    it("allows genuine news headlines", () => {
      expect(
        isLowQualityTitle(
          "India and France sign major defense cooperation treaty in New Delhi",
          "https://thehindu.com/news/national/defense-treaty"
        )
      ).toBe(false);
      expect(isLowQualityTitle(
          "Supreme Court directs central government to notify new digital data rules",
          "https://indianexpress.com/article/india/data-rules"
        )
      ).toBe(false);
    });

    it("does not false-positive exclude legitimate domains containing x.com as substring", () => {
      expect(
        isLowQualityTitle(
          "AI startups raise billions in Q4 venture round across US and Europe",
          "https://www.vox.com/technology/2026/ai-funding"
        )
      ).toBe(false);
      expect(
        isLowQualityTitle(
          "SpaceX completes orbital refueling milestone for Artemis mission",
          "https://spacex.com/updates/artemis-milestone"
        )
      ).toBe(false);
      expect(
        isLowQualityTitle(
          "Anthropic posts update on enterprise safety benchmarks",
          "https://x.com/anthropicai/status/12345"
        )
      ).toBe(true);
    });

    it("allows legitimate news URLs whose article slug contains watch, video, or podcast", () => {
      expect(
        isLowQualityTitle(
          "Apple Watch sales ban appeal rejected by federal court",
          "https://www.reuters.com/technology/apple-watch-sales-ban-2026/"
        )
      ).toBe(false);
      expect(
        isLowQualityTitle(
          "OpenAI unveils upgraded AI film generation model for studios",
          "https://www.theverge.com/2026/11/ai-video-generation-model"
        )
      ).toBe(false);
      expect(
        isLowQualityTitle(
          "Reuters launches dedicated video page for breaking coverage",
          "https://www.reuters.com/video/breaking-news-clip"
        )
      ).toBe(true);
    });
  });

  describe("buildWhyItMatters", () => {
    it("strips CMS tag clouds with numbers and categories", () => {
      const rawContent =
        "Transformation,11,Diplomacy,15,Diplomatic Row,6,Disaster Management,4,Disinformation,3,Diversity & Inclusion,1,Divorce Law,2,Djibouti,3,Documentary,3,DOGE,1,Doklam,2. Russia and Ukraine delegates convened in Abu Dhabi to finalize postwar security protocols.";
      const summary = buildWhyItMatters(rawContent);
      expect(summary).not.toContain("Transformation,11");
      expect(summary).not.toContain("Diplomacy,15");
      expect(summary).toContain("Russia and Ukraine delegates");
    });

    it("strips CMS navigation text, editorial notices, and subscription prompts", () => {
      const rawContent =
        "Skip to content The Standard # Open Mike 09/11/2026 Written By: notices and features - Date published: - No comments Categories: open mike. The prime minister addressed Parliament regarding the fiscal deficit.";
      const summary = buildWhyItMatters(rawContent);
      expect(summary).not.toContain("Skip to content");
      expect(summary).not.toContain("Written By: notices");
      expect(summary).toContain("The prime minister addressed");
    });

    it("strips markdown entities that cause Telegram parse crashes", () => {
      const rawContent =
        "Economic [...] Beto O'Rourke met with officials. *Exclusive* reports confirm trade pact details.";
      const summary = buildWhyItMatters(rawContent);
      expect(summary).not.toContain("[...]");
      expect(summary).not.toContain("[");
      expect(summary).not.toContain("]");
      expect(summary).not.toContain("*");
      expect(summary).toContain("Beto O'Rourke met with officials");
    });

    it("limits summary to max 25 words", () => {
      const rawContent =
        "Word one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four twenty-five twenty-six twenty-seven.";
      const summary = buildWhyItMatters(rawContent);
      const words = summary.replace(/\.\.\.$/, "").split(/\s+/);
      expect(words.length).toBeLessThanOrEqual(25);
    });

    it("strips leading markdown headers, list bullets, and blockquotes", () => {
      expect(buildWhyItMatters("# Headline here. Key insight details.")).not.toMatch(/^#/);
      expect(buildWhyItMatters("> The constitutionality of the Compact. More details here.")).not.toMatch(/^>/);
      expect(buildWhyItMatters("- NPT member. On nuclear cooperation, Iran agreed.")).not.toMatch(/^-/);
    });

    it("skips duplicate headline sentences in summary to extract true insight", () => {
      const headline = "Gold climbs more than 1% as inflation fears ease";
      const rawContent =
        "# Gold climbs more than 1% as inflation fears ease on lower crude prices. Spot gold advanced to two-week highs following easing energy tensions.";
      const summary = buildWhyItMatters(rawContent, headline);
      expect(summary).not.toContain("Gold climbs more than 1%");
      expect(summary).toContain("Spot gold advanced to two-week highs");
    });

    it("skips meaningless numeric or micro-fragments like '2.'", () => {
      const rawContent = "2. European equities traded flat as automotive indices slipped.";
      const summary = buildWhyItMatters(rawContent);
      expect(summary).not.toBe("2.");
      expect(summary).toContain("European equities traded flat");
    });

    it("returns empty string instead of echoing headline when snippet only repeats headline", () => {
      const headline = "Gold climbs more than 1% as inflation fears ease";
      const rawContent = "Gold climbs more than 1% as inflation fears ease on global markets.";
      const summary = buildWhyItMatters(rawContent, headline);
      expect(summary).toBe("");
    });
  });

  describe("queryTavilyCategory", () => {
    const originalFetch = globalThis.fetch;
    let currentEnv: ReturnType<typeof env>;

    beforeEach(() => {
      currentEnv = env();
      setEnv({ ...currentEnv, TAVILY_API_KEY: "test_key" });
    });

    afterEach(() => {
      globalThis.fetch = originalFetch;
      setEnv(currentEnv);
    });

    it("passes include_domains to Tavily when specified", async () => {
      let capturedPayload: any = null;
      globalThis.fetch = vi.fn().mockImplementation(async (_url, opts) => {
        capturedPayload = JSON.parse(opts.body);
        return {
          ok: true,
          json: async () => ({ results: [] }),
        };
      });

      await queryTavilyCategory("test_key", "test query", 1, ["thehindu.com", "reuters.com"]);
      expect(capturedPayload).not.toBeNull();
      expect(capturedPayload.include_domains).toEqual(["thehindu.com", "reuters.com"]);
      expect(capturedPayload.topic).toBe("news");
      expect(capturedPayload.days).toBe(1);
    });
  });

  describe("fetchCategoryNews formatting", () => {
    const originalFetch = globalThis.fetch;
    let currentEnv: ReturnType<typeof env>;

    beforeEach(() => {
      currentEnv = env();
      setEnv({ ...currentEnv, TAVILY_API_KEY: "test_key" });
    });

    afterEach(() => {
      globalThis.fetch = originalFetch;
      setEnv(currentEnv);
    });

    it("formats 'Why it matters:' strictly on a new line after the headline", async () => {
      globalThis.fetch = vi.fn().mockImplementation(async () => {
        return {
          ok: true,
          json: async () => ({
            results: [
              {
                title: "India and France sign defense pact - The Hindu",
                url: "https://thehindu.com/news/national/defense-pact",
                published_date: new Date().toISOString(),
                content: "Both nations agreed to strengthen naval logistics in the Indian Ocean region.",
                score: 0.95,
              },
            ],
          }),
        };
      });

      const category = BRIEFING_CATEGORIES.find((c) => c.category === "Regional (India)")!;
      const result = await fetchCategoryNews("test_key", category);

      expect(result).toContain("• India and France sign defense pact - The Hindu");
      expect(result).toMatch(/\n  Why it matters: Both nations agreed/);
      // Ensure 'Why it matters:' is NOT on the same line as the timestamp
      expect(result).not.toMatch(/IST[ \t]+Why it matters:/);
    });

    it("does not falsely tag articles from today as '(older than 24h)' during fallback query", async () => {
      let callCount = 0;
      const recentDate = new Date(Date.now() - 4 * 3600 * 1000).toISOString(); // 4 hours ago

      globalThis.fetch = vi.fn().mockImplementation(async () => {
        callCount++;
        if (callCount === 1) {
          // Initial query returns 0 results to force fallback
          return { ok: true, json: async () => ({ results: [] }) };
        }
        // Fallback query returns a story published 4 hours ago
        return {
          ok: true,
          json: async () => ({
            results: [
              {
                title: "Anthropic releases Claude 3.5 Haiku enterprise model - TechCrunch",
                url: "https://techcrunch.com/anthropic-haiku",
                published_date: recentDate,
                content: "Anthropic released the updated model targeting fast enterprise workloads.",
                score: 0.9,
              },
            ],
          }),
        };
      });

      const category = BRIEFING_CATEGORIES.find((c) => c.category === "AI & Technology")!;
      const result = await fetchCategoryNews("test_key", category);

      expect(result).toContain("Anthropic releases Claude 3.5 Haiku enterprise model - TechCrunch");
      expect(result).not.toContain("(older than 24h)");
    });

    it("extracts outlet names separated by en-dash or em-dash", () => {
      expect(
        extractSourceAndCleanHeadline("Global Summit Reaches Historic Treaty – Reuters")
      ).toEqual({
        headline: "Global Summit Reaches Historic Treaty",
        source: "Reuters",
      });
      expect(
        extractSourceAndCleanHeadline("OpenAI launches new reasoning model — The Verge")
      ).toEqual({
        headline: "OpenAI launches new reasoning model",
        source: "The Verge",
      });
    });
  });
});
