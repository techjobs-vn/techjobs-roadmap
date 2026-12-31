// Demand, tier and citations for each topic of a roadmap. Demand counts every job of the window;
// citations come from the employers' own sites, jobs still open first, then closed ones as a reference.

import { isEmployerPosting, jobUrl, type JobRow } from "./db.ts";
import { roadmapCertifications, type CertificationMatcher } from "./certifications.ts";
import { htmlToLines } from "./html.ts";
import { findQuote, termPattern, type TermPattern } from "./quote.ts";
import type { Taxonomy } from "./taxonomy.ts";
import {
  CORE_MUST_SHARE,
  DEMAND_WINDOW_DAYS,
  MAX_CITATIONS,
  MAX_CITATIONS_PER_COMPANY,
  MAX_EMPLOYER_SHARE,
  MAX_LEVEL_EMPLOYER_SHARE,
  MIN_LEVEL_COMPANIES,
  MIN_LEVEL_JOBS,
  MIN_SAMPLE_COMPANIES,
  MIN_SAMPLE_JOBS,
  RECOMMENDED_ANY_SHARE,
  RECOMMENDED_MUST_SHARE,
  SAMPLE_SLACK,
  TIER_BUFFER,
  TIER_BUFFER_RECOMMENDED_MUST,
} from "./config.ts";
import {
  SCHEMA_VERSION,
  SENIORITY_BANDS,
  type Citation,
  type RoadmapEvidence,
  type RoadmapFile,
  type RoadmapTopicRef,
  type Sample,
  type SeniorityBand,
  type Tier,
  type TopicDemand,
  type TopicEvidence,
} from "./types.ts";

export function emptyBands(): Record<SeniorityBand, number> {
  return Object.fromEntries(SENIORITY_BANDS.map((b) => [b, 0])) as Record<SeniorityBand, number>;
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * The tier for a topic's shares. With the previous tier, the topic moves only once a share is past
 * the threshold by the buffer, so it does not flip back and forth around it.
 */
export function tierFor(pctMust: number, pctAny: number, previous?: Tier): Tier {
  if (previous) {
    const core = previous === "core" ? CORE_MUST_SHARE - TIER_BUFFER : CORE_MUST_SHARE + TIER_BUFFER;
    if (pctMust >= core) return "core";
    const sign = previous === "optional" ? 1 : -1;
    return pctMust >= RECOMMENDED_MUST_SHARE + sign * TIER_BUFFER_RECOMMENDED_MUST ||
      pctAny >= RECOMMENDED_ANY_SHARE + sign * TIER_BUFFER
      ? "recommended"
      : "optional";
  }
  if (pctMust >= CORE_MUST_SHARE) return "core";
  if (pctMust >= RECOMMENDED_MUST_SHARE || pctAny >= RECOMMENDED_ANY_SHARE) return "recommended";
  return "optional";
}

/** "must" when the job requires one of the skills, "nice" when it lists one as a plus. */
export function jobKind(job: Pick<JobRow, "must" | "nice">, profileSlugs: Set<string>): "must" | "nice" | null {
  if (job.must.some((s) => profileSlugs.has(s))) return "must";
  if (job.nice.some((s) => profileSlugs.has(s))) return "nice";
  return null;
}

/** Keeps the html → lines work to once per job across all topics. */
export class JobTextCache {
  private readonly cache = new Map<number, string[]>();
  lines(job: JobRow): string[] {
    let lines = this.cache.get(job.id);
    if (!lines) {
      lines = htmlToLines(job.description);
      this.cache.set(job.id, lines);
    }
    return lines;
  }
}

export function topicPatterns(ref: RoadmapTopicRef, taxonomy: Taxonomy): TermPattern[] {
  const patterns: TermPattern[] = [];
  for (const skill of ref.skills) patterns.push(...taxonomy.textPatterns(skill));
  for (const term of ref.terms ?? []) patterns.push(termPattern(term));
  // Longer spellings first, so "spring boot" is preferred over "spring".
  return patterns.sort((a, b) => b.term.length - a.term.length);
}

const ROLE_SAMPLE = { jobs: MIN_SAMPLE_JOBS, companies: MIN_SAMPLE_COMPANIES, employerShare: MAX_EMPLOYER_SHARE };
const LEVEL_SAMPLE = { jobs: MIN_LEVEL_JOBS, companies: MIN_LEVEL_COMPANIES, employerShare: MAX_LEVEL_EMPLOYER_SHARE };

/** Too few jobs or companies, or one employer behind too many of them, to call a topic core. */
export function sampleSize(jobs: Pick<JobRow, "company_slug">[], previous?: Sample, limits = ROLE_SAMPLE): Sample {
  const slack = previous === "ok" ? SAMPLE_SLACK : 0;
  const perCompany = new Map<string, number>();
  for (const job of jobs) perCompany.set(job.company_slug, (perCompany.get(job.company_slug) ?? 0) + 1);
  const largest = Math.max(0, ...perCompany.values());
  if (jobs.length < limits.jobs * (1 - slack) || perCompany.size < limits.companies * (1 - slack)) return "small";
  return largest / jobs.length > limits.employerShare * (1 + slack) ? "one_employer" : "ok";
}

/** Levels with enough jobs to rank topics on their own. One ranked last time stays until it misses a limit by the slack. */
export function rankedLevels(
  jobs: Pick<JobRow, "company_slug" | "seniority">[],
  previous: readonly SeniorityBand[] = [],
): SeniorityBand[] {
  return SENIORITY_BANDS.filter(
    (band) =>
      band !== "unknown" &&
      sampleSize(jobs.filter((j) => j.seniority === band), previous.includes(band) ? "ok" : undefined, LEVEL_SAMPLE) === "ok",
  );
}

/** The ad's line for the first of the topic's skills it lists under `kind`. */
function abroadQuote(job: JobRow, kind: "must" | "nice", profileSlugs: Set<string>): string | null {
  const skill = job[kind].find((s) => profileSlugs.has(s) && job.quotes?.[s]);
  return skill ? job.quotes![skill] : null;
}

interface Match {
  job: JobRow;
  kind: "must" | "nice";
}

interface Candidate extends Match {
  quote: string;
}

/** `quoteOf` finds the line, null when the ad has none; it is only asked until there are enough. */
function pickCitations(matches: Match[], quoteOf: (match: Match) => string | null): Candidate[] {
  // Openings on techjobs.vn, which have a page there and are checked daily; jobs abroad; closed jobs.
  const rank = ({ job }: Match) => (job.open ? 0 : job.quotes ? 1 : 2);
  const ordered = [...matches].sort((a, b) => {
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    if (a.kind !== b.kind) return a.kind === "must" ? -1 : 1;
    const seen = (b.job.seen_at ?? "").localeCompare(a.job.seen_at ?? "");
    return seen !== 0 ? seen : a.job.id - b.job.id;
  });
  const found = new Map<JobRow, string | null>();
  const picked: Candidate[] = [];
  const perCompany = new Map<string, number>();
  const quotes = new Set<string>();
  // Closed jobs only fill what the others leave. In each group the first pass keeps companies varied;
  // the second fills up when a role has few employers.
  for (const group of [ordered.filter((m) => rank(m) < 2), ordered.filter((m) => rank(m) === 2)]) {
    for (const limit of [MAX_CITATIONS_PER_COMPANY, Infinity]) {
      for (const match of group) {
        if (picked.length >= MAX_CITATIONS) return picked;
        const n = perCompany.get(match.job.company_slug) ?? 0;
        if (n >= limit) continue;
        let quote = found.get(match.job);
        if (quote === undefined) found.set(match.job, (quote = quoteOf(match)));
        // Reposted jobs share their text, and a picked job comes by again: the same line twice adds no evidence.
        if (!quote || quotes.has(quote)) continue;
        picked.push({ ...match, quote });
        perCompany.set(match.job.company_slug, n + 1);
        quotes.add(quote);
      }
    }
  }
  return picked;
}

export function topicEvidence(
  ref: RoadmapTopicRef,
  jobs: JobRow[],
  taxonomy: Taxonomy,
  texts: JobTextCache,
  levels: readonly SeniorityBand[],
  previous?: PreviousTiers,
): TopicEvidence {
  const profileSlugs = new Set(ref.skills.flatMap((s) => taxonomy.profileSlugs(s)));
  const patterns = topicPatterns(ref, taxonomy);
  const jobsAtLevel = emptyBands();
  const bySeniority = emptyBands();
  const mustBySeniority = emptyBands();
  const byRole: Record<string, number> = {};
  const byCity = new Map<string, number>();
  const matches: Match[] = [];
  let must = 0;
  let nice = 0;
  for (const job of jobs) {
    jobsAtLevel[job.seniority]++;
    const kind = jobKind(job, profileSlugs);
    if (!kind) continue;
    if (kind === "must") {
      must++;
      mustBySeniority[job.seniority]++;
    } else nice++;
    bySeniority[job.seniority]++;
    byRole[job.role_bucket] = (byRole[job.role_bucket] ?? 0) + 1;
    if (job.city) byCity.set(job.city, (byCity.get(job.city) ?? 0) + 1);
    matches.push({ job, kind });
  }
  // A citation is a link a reader can open and a line they can read there, so both are required.
  // The page of a closed job keeps the JD, so its line can still be read there.
  const picked = pickCitations(
    matches.filter(({ job }) => isEmployerPosting(job.apply_url)),
    ({ job, kind }) => (job.quotes ? abroadQuote(job, kind, profileSlugs) : findQuote(texts.lines(job), patterns)),
  );

  const total = jobs.length || 1;
  const demand: TopicDemand = {
    jobs_must: must,
    jobs_nice: nice,
    jobs_any: must + nice,
    pct_must: round(must / total),
    pct_any: round((must + nice) / total),
    by_seniority: bySeniority,
    must_by_seniority: mustBySeniority,
    by_role: byRole,
    top_cities: [...byCity.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 3)
      .map(([city, n]) => ({ city, jobs: n })),
  };
  const citations: Citation[] = picked.map(({ job, kind, quote }) => ({
    job_id: job.id,
    company_slug: job.company_slug,
    company_name: job.company_name,
    external_id: job.external_id,
    title: job.title,
    url: job.quotes ? job.external_id : jobUrl(job.company_slug, job.external_id),
    apply_url: job.apply_url,
    kind,
    seniority: job.seniority,
    seen_at: job.seen_at,
    quote,
    ...(job.quotes ? { abroad: true as const } : job.open ? {} : { closed: true as const }),
  }));
  return {
    skills: [...ref.skills],
    tier: tierFor(demand.pct_must, demand.pct_any, previous?.tier),
    tier_by_level: Object.fromEntries(
      levels.map((band) => [
        band,
        tierFor(mustBySeniority[band] / jobsAtLevel[band], bySeniority[band] / jobsAtLevel[band], previous?.tier_by_level?.[band]),
      ]),
    ),
    demand,
    citations,
  };
}

/** Evidence written before levels were ranked has no `tier_by_level`. */
type PreviousTiers = Pick<TopicEvidence, "tier"> & Partial<Pick<TopicEvidence, "tier_by_level">>;

/** The topic's last tiers, unless they were computed another way (older schema) or for other skills. */
export function previousTiers(previous: RoadmapEvidence | null, ref: RoadmapTopicRef): PreviousTiers | undefined {
  if (previous?.schema_version !== SCHEMA_VERSION) return undefined;
  const topic = previous.topics[ref.topic];
  return topic && JSON.stringify(topic.skills) === JSON.stringify(ref.skills) ? topic : undefined;
}

export function roadmapEvidence(
  roadmap: RoadmapFile,
  jobs: JobRow[],
  taxonomy: Taxonomy,
  snapshotDate: string,
  previous: RoadmapEvidence | null = null,
  /** The day the jobs outside Vietnam among `jobs` were collected. */
  abroadCollectedAt?: string,
  /** The days the jobs really cover, see coveredDays. */
  windowDays: number = DEMAND_WINDOW_DAYS,
  certifications?: CertificationMatcher[],
): RoadmapEvidence {
  const texts = new JobTextCache();
  const jobsBySeniority = emptyBands();
  const jobsByRole: Record<string, number> = {};
  for (const job of jobs) {
    jobsBySeniority[job.seniority]++;
    jobsByRole[job.role_bucket] = (jobsByRole[job.role_bucket] ?? 0) + 1;
  }
  const last = previous?.schema_version === SCHEMA_VERSION ? previous : null;
  const levels = rankedLevels(jobs, last?.ranked_levels);
  const abroad = jobs.filter((j) => j.quotes);
  const topics: Record<string, TopicEvidence> = {};
  for (const section of roadmap.sections) {
    for (const ref of section.topics) {
      topics[ref.topic] = topicEvidence(ref, jobs, taxonomy, texts, levels, previousTiers(last, ref));
    }
  }
  return {
    schema_version: SCHEMA_VERSION,
    roadmap: roadmap.slug,
    snapshot_date: snapshotDate,
    window_days: windowDays,
    jobs: jobs.length,
    open_jobs: jobs.filter((j) => j.open).length,
    ...(abroad.length > 0 && abroadCollectedAt
      ? { abroad: { jobs: abroad.length, companies: new Set(abroad.map((j) => j.company_slug)).size, collected_at: abroadCollectedAt } }
      : {}),
    sample: sampleSize(jobs, last?.sample),
    companies: new Set(jobs.map((j) => j.company_slug)).size,
    jobs_by_seniority: jobsBySeniority,
    ranked_levels: levels,
    jobs_by_role: jobsByRole,
    ...(certifications ? { certifications: roadmapCertifications(jobs, certifications) } : {}),
    topics,
  };
}
