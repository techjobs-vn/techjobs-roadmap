// Rebuilds the bundle from the live jobs database and installs it where techjobs.vn reads it.

import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import type { DatabaseSync } from "node:sqlite";
import { buildBundle, serializeBundle } from "./bundle.ts";
import { findRole, loadAbroad, loadCertifications, loadEvidence, loadRoadmap, loadTaxonomy, writtenRoadmaps } from "./content.ts";
import { certificationMatchers } from "./certifications.ts";
import { coveredDays, loadRoadmapJobs, snapshotDate } from "./db.ts";
import { KEEP_LAST_GOOD_DAYS, MAX_DAILY_DROP, MIN_OPEN_FOR_DROP } from "./config.ts";
import { previousTiers, roadmapEvidence } from "./evidence.ts";
import { SCHEMA_VERSION, type Bundle, type RoadmapEvidence, type RoadmapFile } from "./types.ts";

/** The evidence a published roadmap was built from, read back from the bundle. */
export function evidenceFromBundle(bundle: Bundle, slug: string): RoadmapEvidence | null {
  const roadmap = bundle.roadmaps.find((r) => r.slug === slug);
  if (!roadmap) return null;
  const topics: RoadmapEvidence["topics"] = {};
  for (const node of roadmap.sections.flatMap((s) => s.topics)) {
    topics[node.id] = {
      skills: node.skills,
      tier: node.tier,
      tier_by_level: node.tier_by_level,
      demand: node.demand,
      citations: node.citations,
    };
  }
  return {
    schema_version: bundle.schema_version,
    roadmap: slug,
    snapshot_date: roadmap.snapshot_date,
    window_days: roadmap.window_days,
    jobs: roadmap.jobs,
    open_jobs: roadmap.open_jobs,
    ...(roadmap.abroad ? { abroad: roadmap.abroad } : {}),
    companies: roadmap.companies,
    sample: roadmap.sample,
    jobs_by_seniority: roadmap.jobs_by_seniority,
    ranked_levels: roadmap.ranked_levels,
    jobs_by_role: roadmap.jobs_by_role,
    ...(roadmap.certifications ? { certifications: roadmap.certifications } : {}),
    topics,
  };
}

function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000;
}

/** True when `last` can stand in for the roadmap as it is written now: same topics, same skills. */
function covers(last: RoadmapEvidence, roadmap: RoadmapFile): boolean {
  return roadmap.sections.flatMap((s) => s.topics).every((ref) => previousTiers(last, ref) !== undefined);
}

/** Mentions of the roadmap's topics across its jobs: falls when the skills read from the JDs are lost. */
function mentions(evidence: RoadmapEvidence): number {
  return Object.values(evidence.topics).reduce((n, topic) => n + topic.demand.jobs_any, 0);
}

function quotes(evidence: RoadmapEvidence): number {
  return Object.values(evidence.topics).reduce((n, topic) => n + topic.citations.length, 0);
}

/** What fell by more than MAX_DAILY_DROP since `before`, or null. Each count catches a fault the others miss. */
function suddenDrop(before: RoadmapEvidence, now: RoadmapEvidence): string | null {
  const counts: [string, number, number][] = [
    ["jobs", before.jobs, now.jobs],
    ...(before.open_jobs >= MIN_OPEN_FOR_DROP ? [["open jobs", before.open_jobs, now.open_jobs] as [string, number, number]] : []),
    ["skill mentions", mentions(before), mentions(now)],
    ["quotes", quotes(before), quotes(now)],
  ];
  const fell = counts.find(([, was, is]) => is < was * (1 - MAX_DAILY_DROP));
  return fell ? `${fell[1]} → ${fell[2]} ${fell[0]}` : null;
}

/**
 * Per roadmap, the fresh evidence, or the last one when its numbers suddenly fell: the window
 * moves slowly, so that is a data fault. One role is believed after KEEP_LAST_GOOD_DAYS. When over
 * half the roles fell it throws every time, until someone checks and runs it with `acceptDrop`.
 */
export function pickEvidence(
  fresh: Map<string, RoadmapEvidence>,
  last: Map<string, RoadmapEvidence>,
  { roadmapFor = loadRoadmap, acceptDrop = false }: { roadmapFor?: (slug: string) => RoadmapFile; acceptDrop?: boolean } = {},
): { evidence: Map<string, RoadmapEvidence>; kept: Map<string, string> } {
  const evidence = new Map(fresh);
  const kept = new Map<string, string>();
  if (acceptDrop) return { evidence, kept };
  let dropped = 0;
  for (const [slug, candidate] of fresh) {
    const before = last.get(slug);
    // Counted for other topics or skills, the last numbers say nothing about the new ones.
    if (!before || !covers(before, roadmapFor(slug))) continue;
    const drop = suddenDrop(before, candidate);
    if (!drop) continue;
    dropped++;
    if (daysBetween(before.snapshot_date, candidate.snapshot_date) > KEEP_LAST_GOOD_DAYS) continue;
    evidence.set(slug, before);
    kept.set(slug, drop);
  }
  if (dropped * 2 > fresh.size) {
    throw new Error(
      `${dropped} of ${fresh.size} roadmaps lost most of their data; is the jobs database complete? ` +
        "If the drop is real, run once with REFRESH_ACCEPT_DROP=1 (see AGENTS.md).",
    );
  }
  return { evidence, kept };
}

/**
 * The last evidence of a role: from the installed bundle, else the committed one. None when the
 * bundle counted other role buckets, since those are other jobs.
 */
function lastEvidence(installed: Bundle | null, slug: string, roleBuckets: string[]): RoadmapEvidence | null {
  const roadmap = installed?.roadmaps.find((r) => r.slug === slug);
  if (!installed || !roadmap) return loadEvidence(slug);
  const same = roadmap.role_buckets.length === roleBuckets.length && roleBuckets.every((b) => roadmap.role_buckets.includes(b));
  return same ? evidenceFromBundle(installed, slug) : null;
}

/**
 * The bundle for today's jobs. `installed` is the one the site reads now: its tiers are the last ones,
 * so a topic near a threshold does not change level from one day to the next.
 */
export function refreshBundle(
  db: DatabaseSync,
  installed: Bundle | null,
  { acceptDrop = false }: { acceptDrop?: boolean } = {},
): { bundle: Bundle; kept: Map<string, string> } {
  const taxonomy = loadTaxonomy();
  const certifications = certificationMatchers(loadCertifications());
  const date = snapshotDate(db);
  const days = coveredDays(db, date);
  const fresh = new Map<string, RoadmapEvidence>();
  const last = new Map<string, RoadmapEvidence>();
  for (const slug of writtenRoadmaps()) {
    const role = findRole(slug);
    const abroad = loadAbroad(slug);
    const previous = lastEvidence(installed, slug, role.role_buckets);
    if (previous?.schema_version === SCHEMA_VERSION) last.set(slug, previous);
    const jobs = loadRoadmapJobs(db, role, abroad, date);
    fresh.set(slug, roadmapEvidence(loadRoadmap(slug), jobs, taxonomy, date, previous, abroad?.collected_at, days, certifications));
  }
  const { evidence, kept } = pickEvidence(fresh, last, { acceptDrop });
  const published = installed ? new Set(installed.roadmaps.map((r) => r.slug)) : undefined;
  return { bundle: buildBundle((slug) => evidence.get(slug) ?? null, published), kept };
}

function readBundle(path: string): Partial<Bundle> | null {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Partial<Bundle> | null;
  } catch {
    return null; // Missing or unreadable: replacing it is the repair.
  }
}

/** The bundle the site reads now, or null when there is none this version can build on. */
export function installedBundle(path: string): Bundle | null {
  const bundle = readBundle(path);
  return bundle?.schema_version === SCHEMA_VERSION && Array.isArray(bundle.roadmaps) ? (bundle as Bundle) : null;
}

/**
 * Writes the bundle beside `target` and renames it, so the site never reads half a file. The file
 * already there tells which schema the deployed site reads (its pods install their own copy when
 * they start), so a bundle of another version is refused until the site is deployed.
 */
export function installBundle(bundle: Bundle, target: string): "updated" | "unchanged" {
  const text = serializeBundle(bundle);
  if (existsSync(target)) {
    const live = readBundle(target)?.schema_version;
    if (typeof live === "number" && live !== bundle.schema_version) {
      throw new Error(`the site reads schema_version ${live}, this bundle is ${bundle.schema_version}: deploy job-hub first`);
    }
    if (readFileSync(target, "utf8") === text) return "unchanged";
  }
  const tmp = `${target}.${hostname()}.${process.pid}.new`;
  try {
    writeFileSync(tmp, text);
    renameSync(tmp, target);
  } finally {
    rmSync(tmp, { force: true });
  }
  return "updated";
}
