// The website reads only the generated bundle. Server components only: importing
// this from a client component would ship the whole bundle to the browser.
import bundleJson from "../../dist/roadmaps.json";
import type {
  Bundle,
  BundleCertification,
  BundleRoadmap,
  CertificationEvidence,
  Citation,
  Locale,
  RoadmapCertifications,
  SeniorityBand,
  TopicContent,
  TopicDemand,
  Tier,
} from "../../scripts/lib/types.ts";

export const bundle = bundleJson as unknown as Bundle;

export const TECHJOBS = "https://techjobs.vn";
export const SOURCE_REPO = "https://github.com/techjobs-vn/techjobs-roadmap";

/** Shown per topic; the bundle stores a few spares for when jobs close. */
const CITATIONS_SHOWN = 6;

export function roadmapBySlug(slug: string): BundleRoadmap | undefined {
  return bundle.roadmaps.find((r) => r.slug === slug);
}

/** One roadmap as a row of the index. */
export interface RoadmapCardData {
  slug: string;
  href: string;
  title: string;
  openJobs: number;
  /** Its most required core topics. */
  coreTopics: string[];
}

export function roadmapCard(roadmap: BundleRoadmap, locale: Locale): RoadmapCardData {
  return {
    slug: roadmap.slug,
    href: localePath(locale, roadmap.slug),
    title: roadmap.title[locale],
    openJobs: roadmap.open_jobs,
    coreTopics: roadmap.sections
      .flatMap((s) => s.topics)
      .filter((node) => node.tier === "core" && roadmap.sample === "ok")
      .sort((a, b) => b.demand.pct_must - a.demand.pct_must)
      .slice(0, 4)
      .map((node) => bundle.topics[node.id][locale].title),
  };
}

/** Newest job first; same-day jobs keep the order they were picked in, undated ones go last. */
function newestFirst(citations: Citation[]): Citation[] {
  return [...citations].sort((a, b) => (b.seen_at ?? "").localeCompare(a.seen_at ?? ""));
}

/** One topic as the panel shows it, in one locale. */
export interface TopicDetail extends TopicContent {
  tier: Tier;
  /** Skill labels counted for the topic. */
  skills: string[];
  demand: TopicDemand;
  citations: Citation[];
}

/** The spine as the board draws it: sections and their topic nodes. */
export interface BoardSection {
  id: string;
  title: string;
  topics: { id: string; title: string; tier: Tier; pctMust: number }[];
}

/** Everything the interactive board needs for one roadmap, in one locale. */
export interface BoardData {
  slug: string;
  title: string;
  locale: Locale;
  /** Unless "ok" the jobs cannot rank topics, so no tier is shown. */
  sample: BundleRoadmap["sample"];
  jobs_by_seniority: Record<SeniorityBand, number>;
  jobs_by_role: Record<string, number>;
  sections: BoardSection[];
  topics: Record<string, TopicDetail>;
}

export function boardData(roadmap: BundleRoadmap, locale: Locale): BoardData {
  const topics: Record<string, TopicDetail> = {};
  const sections: BoardSection[] = [];
  for (const section of roadmap.sections) {
    sections.push({
      id: section.id,
      title: section.title[locale],
      topics: section.topics.map((node) => ({
        id: node.id,
        title: bundle.topics[node.id][locale].title,
        tier: node.tier,
        pctMust: node.demand.pct_must,
      })),
    });
    for (const node of section.topics) {
      topics[node.id] = {
        ...bundle.topics[node.id][locale],
        tier: node.tier,
        skills: node.skills.map((s) => bundle.taxonomy[s]?.label ?? s),
        demand: node.demand,
        citations: newestFirst(node.citations.slice(0, CITATIONS_SHOWN)),
      };
    }
  }
  return {
    slug: roadmap.slug,
    title: roadmap.title[locale],
    locale,
    sample: roadmap.sample,
    jobs_by_seniority: roadmap.jobs_by_seniority,
    jobs_by_role: roadmap.jobs_by_role,
    sections,
    topics,
  };
}

export type CertificationView = CertificationEvidence & BundleCertification;

export interface CertificationsData extends Omit<RoadmapCertifications, "professional" | "language"> {
  professional: CertificationView[];
  language: CertificationView[];
}

export function certificationsData(roadmap: BundleRoadmap): CertificationsData | null {
  if (!roadmap.certifications) return null;
  const named = (items: CertificationEvidence[]) =>
    items.flatMap((item) => {
      const certification = bundle.certifications?.[item.id];
      return certification ? [{ ...item, ...certification }] : [];
    });
  const { professional, language, ...counts } = roadmap.certifications;
  return { ...counts, professional: named(professional), language: named(language) };
}

/** Site path for a page; Vietnamese lives at the root, English under /en/. */
export function localePath(locale: Locale, path = ""): string {
  const clean = path.replace(/^\/+|\/+$/g, "");
  const prefix = locale === "vi" ? "/" : "/en/";
  return clean ? `${prefix}${clean}/` : prefix;
}
