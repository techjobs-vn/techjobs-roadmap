// Regenerates evidence/<slug>.json for written roadmaps from a jobs snapshot.
//   node scripts/evidence.ts --db path/to/job-hub.db [--role backend]

import { mkdirSync, writeFileSync } from "node:fs";
import { dbPath, parseArgs } from "./lib/args.ts";
import { evidencePath, findRole, loadAbroad, loadCertifications, loadEvidence, loadRoadmap, loadTaxonomy, paths, writtenRoadmaps } from "./lib/content.ts";
import { certificationMatchers } from "./lib/certifications.ts";
import { coveredDays, loadRoadmapJobs, openJobsDb, snapshotDate } from "./lib/db.ts";
import { previousTiers, roadmapEvidence } from "./lib/evidence.ts";

const args = parseArgs(process.argv.slice(2));
const only = typeof args.role === "string" ? [args.role] : writtenRoadmaps();
const taxonomy = loadTaxonomy();
const certifications = certificationMatchers(loadCertifications());
const db = openJobsDb(dbPath(args));
const date = snapshotDate(db);
const days = coveredDays(db, date);
mkdirSync(paths.evidence, { recursive: true });

for (const slug of only) {
  const role = findRole(slug);
  const abroad = loadAbroad(slug);
  const roadmap = loadRoadmap(slug);
  const jobs = loadRoadmapJobs(db, role, abroad, date);
  // The tiers in the file now, read before they are overwritten: they keep topics near a threshold still.
  // Trying another snapshot? Restore evidence/ from git first, or the trial's tiers count as the last ones.
  const previous = loadEvidence(slug);
  const evidence = roadmapEvidence(roadmap, jobs, taxonomy, date, previous, abroad?.collected_at, days, certifications);
  writeFileSync(evidencePath(slug), JSON.stringify(evidence, null, 2) + "\n");
  const topics = Object.values(evidence.topics);
  const uncited = Object.entries(evidence.topics).filter(([, t]) => t.citations.length === 0).map(([id]) => id);
  const moved = roadmap.sections
    .flatMap((s) => s.topics)
    .flatMap((ref) => {
      const was = previousTiers(previous, ref)?.tier;
      const now = evidence.topics[ref.topic].tier;
      return was && was !== now ? [`${ref.topic} ${was}→${now}`] : [];
    });
  console.log(
    `${slug}: ${evidence.jobs} jobs (${evidence.open_jobs} open), ${evidence.companies} companies, ${topics.length} topics` +
      (evidence.sample === "ok" ? "" : `, SAMPLE ${evidence.sample.toUpperCase()}`) +
      (uncited.length ? `, no citation: ${uncited.join(", ")}` : "") +
      (moved.length ? `, tier moved: ${moved.join(", ")}` : ""),
  );
}
db.close();
