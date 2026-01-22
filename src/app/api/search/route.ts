import { NextRequest, NextResponse } from "next/server";
import { LearningResource } from "@/lib/types";
import { RANKING_WEIGHTS } from "@/lib/constants";
import * as ytSearch from "yt-search";

function calculateRankingScore(resource: Partial<LearningResource>): number {
  const viewsScore = Math.min((resource.views || 0) / 1000000, 1) * 100;
  const likesScore = Math.min((resource.likes || 0) / 50000, 1) * 100;

  const durationMinutes = parseDuration(resource.duration || "0:00");
  const durationScore = durationMinutes >= 10 && durationMinutes <= 30 ? 100 :
    durationMinutes > 30 && durationMinutes <= 60 ? 80 :
      durationMinutes < 10 ? 60 : 50;

  const relevanceScore = resource.relevanceScore || 70;
  const credibilityScore = (resource.views || 0) > 100000 ? 90 :
    (resource.views || 0) > 10000 ? 70 : 50;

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

async function performSearch(query: string): Promise<LearningResource[]> {
  try {
    const r = await ytSearch(query);
    const videos = r.videos.slice(0, 10);

    return videos.map((v) => ({
      id: v.videoId,
      title: v.title,
      source: "youtube",
      url: v.url,
      thumbnail: v.thumbnail,
      channel: v.author.name,
      duration: v.timestamp,
      views: v.views,
      likes: 0, // yt-search doesn't always provide likes
      publishedAt: v.ago,
      description: v.description,
      rankingScore: 0,
      relevanceScore: 90, // Default for search match
    }));
  } catch (error) {
    console.error("Search failed:", error);
    return [];
  }
}

export async function POST(request: NextRequest) {
  try {
    const data = await request.json();
    const topic = data.topic;

    if (!topic || typeof topic !== "string") {
      return NextResponse.json(
        { error: "Topic is required" },
        { status: 400 }
      );
    }

    const resources = await performSearch(topic);

    const scoredResources = resources
      .map(resource => ({
        ...resource,
        rankingScore: calculateRankingScore(resource),
      }))
      .sort((a, b) => b.rankingScore - a.rankingScore);

    return NextResponse.json({
      resources: scoredResources,
      topic,
      totalResults: resources.length,
    });
  } catch (error) {
    console.error("Search error:", error);
    return NextResponse.json(
      { error: "Failed to search resources" },
      { status: 500 }
    );
  }
}
