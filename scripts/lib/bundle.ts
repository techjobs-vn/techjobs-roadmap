// Assembles dist/roadmaps.json from content, evidence and taxonomy.

import { existsSync, readFileSync } from "node:fs";
import {
  findRole,
  loadCertifications,
  loadEvidence,
  loadRoadmap,
  loadRoadmapIntro,
  loadRoles,
  loadTaxonomy,
  loadTopic,
  paths,
  writtenRoadmaps,
} from "./content.ts";
import { KEEP_PUBLISHED_JOBS, MIN_PUBLISH_JOBS } from "./config.ts";
import {
  LOCALES,
  SCHEMA_VERSION,
  type Bundle,
  type BundleRoadmap,
  type Locale,
  type RoadmapEvidence,
  type TopicContent,
} from "./types.ts";

/** Roadmaps in the committed dist/roadmaps.json, which the site publishes. */
export function publishedInDist(): Set<string> {
  if (!existsSync(paths.bundle)) return new Set();
  return new Set((JSON.parse(readFileSync(paths.bundle, "utf8")) as Bundle).roadmaps.map((r) => r.slug));
}

/**
 * `evidenceFor` supplies each roadmap's evidence: the committed evidence/<slug>.json by default.
 * `published` names the roadmaps already on the site, by default those in dist/.
 */
export function buildBundle(
  evidenceFor: (slug: string) => RoadmapEvidence | null = loadEvidence,
  published: ReadonlySet<string> = publishedInDist(),
): Bundle {
  const roles = loadRoles();
  const taxonomy = loadTaxonomy();
  const roadmaps: BundleRoadmap[] = [];
  const topics: Bundle["topics"] = {};
  let snapshot = "";

  for (const slug of writtenRoadmaps()) {
    const role = findRole(slug);
    const file = loadRoadmap(slug);
    const evidence = evidenceFor(slug);
    if (!evidence) throw new Error(`${slug}: no evidence/${slug}.json; run npm run evidence first`);
    if (evidence.jobs < (published.has(slug) ? KEEP_PUBLISHED_JOBS : MIN_PUBLISH_JOBS)) continue;
    if (evidence.snapshot_date > snapshot) snapshot = evidence.snapshot_date;
    const sections = file.sections.map((section) => ({
      id: section.id,
      title: section.title,
      topics: section.topics.map((ref) => {
        const ev = evidence.topics[ref.topic];
        if (!ev) throw new Error(`${slug}: evidence has no topic "${ref.topic}"; regenerate evidence`);
        if (!topics[ref.topic]) {
          const content = {} as Record<Locale, TopicContent>;
          for (const locale of LOCALES) {
            const parsed = loadTopic(ref.topic, locale);
            if (!parsed) throw new Error(`topics/${ref.topic}/${locale}.md is missing`);
            content[locale] = parsed;
          }
          topics[ref.topic] = content;
        }
        return { id: ref.topic, ...ev, ...(ref.only_with ? { only_with: ref.only_with } : {}) };
      }),
    }));
    roadmaps.push({
      slug,
      family: role.family,
      title: role.title,
      intro: loadRoadmapIntro(slug),
      role_buckets: role.role_buckets,
      ...(role.title_terms ? { title_terms: role.title_terms } : {}),
      snapshot_date: evidence.snapshot_date,
      window_days: evidence.window_days,
      jobs: evidence.jobs,
      open_jobs: evidence.open_jobs,
      ...(evidence.abroad ? { abroad: evidence.abroad } : {}),
      companies: evidence.companies,
      sample: evidence.sample,
      jobs_by_seniority: evidence.jobs_by_seniority,
      ranked_levels: evidence.ranked_levels,
      jobs_by_role: evidence.jobs_by_role,
      sections,
      choices: file.choices ?? [],
      ...(evidence.certifications ? { certifications: evidence.certifications } : {}),
    });
  }

  // Order roadmaps as roles.json lists them, so families stay grouped.
  const order = new Map(roles.roadmaps.map((r, i) => [r.slug, i]));
  roadmaps.sort((a, b) => (order.get(a.slug) ?? 0) - (order.get(b.slug) ?? 0));

  const listed = new Set(roadmaps.flatMap((r) => [...(r.certifications?.professional ?? []), ...(r.certifications?.language ?? [])]).map((c) => c.id));

  // The whole taxonomy ships: techjobs.vn uses its aliases to read CV skills, not only the roadmap ones.
  return {
    schema_version: SCHEMA_VERSION,
    snapshot_date: snapshot,
    families: roles.families.filter((f) => roadmaps.some((r) => r.family === f.id)),
    roadmaps,
    topics: Object.fromEntries(Object.entries(topics).sort(([a], [b]) => a.localeCompare(b))),
    taxonomy: taxonomy.skills,
    certifications: Object.fromEntries(
      loadCertifications()
        .filter((c) => listed.has(c.id))
        .map(({ id, name, issuer, url, retired }) => [id, { name, issuer, url, ...(retired ? { retired } : {}) }]),
    ),
  };
}

export function serializeBundle(bundle: Bundle): string {
  return JSON.stringify(bundle) + "\n";
}
