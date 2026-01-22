import { NextRequest, NextResponse } from "next/server";
import { ExtractedSection, LearningResource, SectionResources, TheoryExplanation } from "@/lib/types";
import { RANKING_WEIGHTS } from "@/lib/constants";
import * as ytSearch from "yt-search";

function calculateRankingScore(
  resource: Partial<LearningResource>,
  sectionKeywords: string[]
): number {
  const viewsScore = Math.min((resource.views || 0) / 1000000, 1) * 100;
  const likesScore = Math.min((resource.likes || 0) / 50000, 1) * 100;

  const durationMinutes = parseDuration(resource.duration || "0:00");
  const durationScore =
    durationMinutes >= 10 && durationMinutes <= 30
      ? 100
      : durationMinutes > 30 && durationMinutes <= 60
        ? 80
        : durationMinutes < 10
          ? 60
          : 50;

  const titleLower = resource.title?.toLowerCase() || "";
  const keywordMatches = sectionKeywords.filter((kw) =>
    titleLower.includes(kw.toLowerCase())
  ).length;
  const relevanceScore = Math.min(50 + keywordMatches * 15, 100);

  const credibilityScore =
    (resource.views || 0) > 100000 ? 90 : (resource.views || 0) > 10000 ? 70 : 50;

  const score =
    viewsScore * RANKING_WEIGHTS.views +
    likesScore * RANKING_WEIGHTS.likes +
    durationScore * RANKING_WEIGHTS.duration +
    relevanceScore * RANKING_WEIGHTS.relevance +
    credibilityScore * RANKING_WEIGHTS.credibility;

  return Math.round(Math.min(Math.max(score, 0), 100));
}

function parseDuration(duration: string): number {
  const parts = duration.split(":").reverse();
  let minutes = 0;
  if (parts[1]) minutes += parseInt(parts[1]);
  if (parts[2]) minutes += parseInt(parts[2]) * 60;
  return minutes;
}

// Helper to search and map videos
async function fetchRealVideos(query: string, sectionKeywords: string[]): Promise<LearningResource[]> {
  try {
    const r = await ytSearch(query);
    const videos = r.videos.slice(0, 5); // Start with top 5

    return videos.map(v => ({
      id: crypto.randomUUID(),
      title: v.title,
      source: "youtube",
      url: v.url,
      thumbnail: v.thumbnail,
      channel: v.author.name,
      duration: v.timestamp,
      views: v.views,
      likes: 0,
      publishedAt: v.ago,
      description: v.description,
      rankingScore: 0,
      relevanceScore: 85, // base relevance
    })).map(r => ({
      ...r,
      rankingScore: calculateRankingScore(r, sectionKeywords)
    })).sort((a, b) => b.rankingScore - a.rankingScore);

  } catch (e) {
    console.error("Video search failed for:", query, e);
    return [];
  }
}

function generateTheoryExplanation(section: ExtractedSection): TheoryExplanation {
  const { title, keyConcepts, keywords, content } = section;

  const contentPreview = content.slice(0, 300).trim();
  const explanationParagraph =
    contentPreview.length > 100
      ? contentPreview + "..."
      : `${title} is a fundamental concept that encompasses several key ideas. Understanding this topic requires familiarity with ${keyConcepts.slice(0, 2).join(" and ") || "core principles"}. This section explores the theoretical foundations and practical applications.`;

  return {
    title: `Understanding ${title}`,
    content: explanationParagraph,
    keyConcepts: keyConcepts.length > 0 ? keyConcepts : keywords.slice(0, 4),
    relatedTopics: keywords.slice(0, 5).map((kw) => kw.charAt(0).toUpperCase() + kw.slice(1)),
  };
}

function generateSectionSummary(section: ExtractedSection): string {
  const { title, intent, keyConcepts } = section;

  const depthDescription =
    intent.depth === "beginner"
      ? "foundational"
      : intent.depth === "advanced"
        ? "advanced"
        : "intermediate";

  const typeDescription =
    intent.type === "derivation"
      ? "mathematical derivations and proofs"
      : intent.type === "example"
        ? "practical examples and case studies"
        : intent.type === "implementation"
          ? "implementation details and code"
          : intent.type === "theory"
            ? "theoretical concepts and principles"
            : "core concepts";

  const conceptsList =
    keyConcepts.length > 0
      ? `Key concepts include: ${keyConcepts.join(", ")}.`
      : "";

  return `This section covers ${depthDescription} ${typeDescription} related to ${title}. ${conceptsList} ${intent.needsVisual
      ? "Visual learning resources are recommended."
      : ""
    } ${intent.needsPractice ? "Hands-on practice is suggested." : ""}`.trim();
}

export async function POST(request: NextRequest) {
  try {
    const { sections } = (await request.json()) as { sections: ExtractedSection[] };

    if (!sections || !Array.isArray(sections) || sections.length === 0) {
      return NextResponse.json(
        { error: "No sections provided" },
        { status: 400 }
      );
    }

    // Process sections in parallel
    const sectionResourcesTasks = sections.map(async (section) => {
      const { title, keywords } = section;
      const searchTerm = title.length > 30 ? keywords.slice(0, 3).join(" ") : title;

      const videos = await fetchRealVideos(searchTerm + " tutorial explanation", keywords);
      const theory = generateTheoryExplanation(section);
      const summary = generateSectionSummary(section);

      return {
        sectionId: section.id,
        videos,
        theory,
        summary,
      };
    });

    const sectionResources = await Promise.all(sectionResourcesTasks);

    return NextResponse.json({ sectionResources });
  } catch (error) {
    console.error("Section resources error:", error);
    return NextResponse.json(
      { error: "Failed to fetch resources for sections" },
      { status: 500 }
    );
  }
}
