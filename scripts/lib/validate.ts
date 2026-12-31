// Every check a pull request must pass. Returns problems instead of throwing, to report them all at once.

import { existsSync, readFileSync } from "node:fs";
import { buildBundle, serializeBundle } from "./bundle.ts";
import { MIN_PUBLISH_JOBS } from "./config.ts";
import { abroadExpiry, isEmployerPosting } from "./db.ts";
import {
  ContentError,
  loadAbroad,
  loadCertifications,
  loadEvidence,
  loadRoadmap,
  loadRoadmapIntro,
  loadRoles,
  loadTaxonomy,
  loadTopic,
  paths,
  topicIds,
  writtenRoadmaps,
} from "./content.ts";
import { LOCALES, RESOURCE_TYPES, SCHEMA_VERSION, type Certification, type RoadmapFile } from "./types.ts";

export interface Report {
  errors: string[];
  warnings: string[];
}

const MAX_RESOURCES = 8;

/** Problems in a roadmap's `choices` and `only_with`: unknown topics, tiny or overlapping groups, cycles. */
export function structureErrors(roadmap: RoadmapFile): string[] {
  const errors: string[] = [];
  const refs = new Map(roadmap.sections.flatMap((s) => s.topics).map((ref) => [ref.topic, ref]));
  const choiceIds = new Set<string>();
  const owner = new Map<string, string>();
  for (const choice of roadmap.choices ?? []) {
    if (choiceIds.has(choice.id)) errors.push(`duplicate choice "${choice.id}"`);
    choiceIds.add(choice.id);
    for (const locale of LOCALES) if (!choice.title?.[locale]) errors.push(`choice "${choice.id}" has no ${locale} title`);
    if (new Set(choice.topics).size < 2) errors.push(`choice "${choice.id}" needs at least 2 topics`);
    for (const topic of choice.topics) {
      if (!refs.has(topic)) errors.push(`choice "${choice.id}" names unknown topic "${topic}"`);
      const other = owner.get(topic);
      if (other) errors.push(`topic "${topic}" is in choices "${other}" and "${choice.id}"`);
      owner.set(topic, choice.id);
    }
  }
  for (const [topic, ref] of refs) {
    if (ref.only_with && ref.only_with.length === 0) errors.push(`topic "${topic}" has an empty only_with`);
    for (const other of ref.only_with ?? []) {
      if (!refs.has(other)) errors.push(`topic "${topic}" is only_with unknown topic "${other}"`);
      // One level only: a chain would need an order to resolve, and could loop.
      else if (owner.has(topic) && owner.get(topic) === owner.get(other)) errors.push(`topic "${topic}": only_with "${other}" is in the same choice`);
      else if (other === topic || refs.get(other)?.only_with) errors.push(`topic "${topic}": only_with "${other}" must not itself have only_with`);
    }
  }
  return errors;
}

/** Problems in certifications.json: duplicates, missing fields, links that are not https. */
export function certificationErrors(certifications: Certification[]): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const owner = new Map<string, string>();
  for (const c of certifications) {
    if (ids.has(c.id)) errors.push(`duplicate id "${c.id}"`);
    ids.add(c.id);
    if (!c.name || !c.issuer) errors.push(`"${c.id}" needs a name and an issuer`);
    if (!c.url?.startsWith("https://")) errors.push(`"${c.id}" needs an https link to the issuer's page`);
    if (c.kind !== "professional" && c.kind !== "language") errors.push(`"${c.id}" has unknown kind "${c.kind}"`);
    if (!c.terms?.length) errors.push(`"${c.id}" lists no terms`);
    for (const term of c.terms ?? []) {
      if (owner.has(term)) errors.push(`term "${term}" is in "${owner.get(term)}" and "${c.id}"`);
      owner.set(term, c.id);
    }
  }
  return errors;
}

export function validateRepository(options: { checkBundle?: boolean } = {}): Report {
  const errors: string[] = [];
  const warnings: string[] = [];
  const roles = loadRoles();
  let taxonomy;
  try {
    taxonomy = loadTaxonomy();
  } catch (error) {
    return { errors: [`taxonomy: ${(error as Error).message}`], warnings };
  }

  const familyIds = new Set(roles.families.map((f) => f.id));
  const roleSlugs = new Set<string>();
  for (const role of roles.roadmaps) {
    if (roleSlugs.has(role.slug)) errors.push(`roles.json: duplicate roadmap "${role.slug}"`);
    roleSlugs.add(role.slug);
    if (!familyIds.has(role.family)) errors.push(`roles.json: ${role.slug} has unknown family "${role.family}"`);
    if (!role.role_buckets.length && !role.title_terms?.length) errors.push(`roles.json: ${role.slug} lists no role_buckets or title_terms`);
  }

  const certifications = loadCertifications();
  for (const problem of certificationErrors(certifications)) errors.push(`certifications.json: ${problem}`);
  const certificationIds = new Set(certifications.map((c) => c.id));

  const checkedTopics = new Set<string>();
  const usedTopics = new Set<string>();
  for (const slug of writtenRoadmaps()) {
    const where = `roadmaps/${slug}`;
    if (!roleSlugs.has(slug)) errors.push(`${where}: not listed in roles.json`);
    const roadmap = loadRoadmap(slug);
    if (roadmap.slug !== slug) errors.push(`${where}/roadmap.json: slug "${roadmap.slug}" does not match the folder`);
    const intro = loadRoadmapIntro(slug);
    for (const locale of LOCALES) if (!intro[locale]) errors.push(`${where}/${locale}.md: missing intro`);

    for (const problem of structureErrors(roadmap)) errors.push(`${where}/roadmap.json: ${problem}`);

    const sectionIds = new Set<string>();
    const topicRefs = new Map<string, string[]>();
    for (const section of roadmap.sections) {
      if (sectionIds.has(section.id)) errors.push(`${where}: duplicate section "${section.id}"`);
      sectionIds.add(section.id);
      for (const locale of LOCALES) if (!section.title?.[locale]) errors.push(`${where}: section "${section.id}" has no ${locale} title`);
      if (!section.topics.length) errors.push(`${where}: section "${section.id}" has no topics`);
      for (const ref of section.topics) {
        if (topicRefs.has(ref.topic)) errors.push(`${where}: topic "${ref.topic}" appears twice`);
        topicRefs.set(ref.topic, ref.skills);
        usedTopics.add(ref.topic);
        if (!ref.skills.length) errors.push(`${where}: topic "${ref.topic}" names no skills`);
        for (const skill of ref.skills) {
          if (!taxonomy.has(skill)) errors.push(`${where}: topic "${ref.topic}" uses unknown skill "${skill}" (add it to taxonomy/skills.json)`);
        }
        if (!checkedTopics.has(ref.topic)) {
          checkedTopics.add(ref.topic);
          for (const locale of LOCALES) {
            try {
              const content = loadTopic(ref.topic, locale);
              if (!content) {
                errors.push(`topics/${ref.topic}/${locale}.md: missing`);
                continue;
              }
              if (content.resources.length > MAX_RESOURCES) errors.push(`topics/${ref.topic}/${locale}.md: more than ${MAX_RESOURCES} resources`);
              const order = content.resources.map((r) => RESOURCE_TYPES.indexOf(r.type));
              if (order.some((v, i) => i > 0 && v < order[i - 1])) {
                errors.push(`topics/${ref.topic}/${locale}.md: resources not in type order (${RESOURCE_TYPES.join(", ")})`);
              }
            } catch (error) {
              if (error instanceof ContentError) errors.push(error.message);
              else throw error;
            }
          }
        }
      }
    }

    const abroad = loadAbroad(slug);
    const expiry = abroadExpiry(slug, abroad, new Date().toISOString().slice(0, 10));
    if (expiry) warnings.push(expiry);
    for (const job of abroad?.jobs ?? []) {
      const listed = [...job.must, ...job.nice].sort().join();
      if (listed !== Object.keys(job.quotes).sort().join()) errors.push(`abroad/${slug}.json: "${job.title}" at ${job.company_name} must have one quote per skill, no more`);
      for (const skill of [...job.must, ...job.nice]) if (!taxonomy.has(skill)) errors.push(`abroad/${slug}.json: unknown skill "${skill}"`);
      if (!isEmployerPosting(job.url)) errors.push(`abroad/${slug}.json: ${job.url} is not the employer's own page`);
    }

    const evidence = loadEvidence(slug);
    if (!evidence) {
      errors.push(`evidence/${slug}.json: missing; run npm run evidence`);
      continue;
    }
    if (evidence.schema_version !== SCHEMA_VERSION) errors.push(`evidence/${slug}.json: schema_version ${evidence.schema_version}, expected ${SCHEMA_VERSION}`);
    for (const { id } of [...(evidence.certifications?.professional ?? []), ...(evidence.certifications?.language ?? [])]) {
      if (!certificationIds.has(id)) errors.push(`evidence/${slug}.json: unknown certification "${id}"; regenerate evidence`);
    }
    const published = evidence.jobs >= MIN_PUBLISH_JOBS;
    if (!published) warnings.push(`${slug}: only ${evidence.jobs} jobs in the window, left out of the bundle`);
    for (const [topic, skills] of topicRefs) {
      const ev = evidence.topics[topic];
      if (!ev) {
        errors.push(`evidence/${slug}.json: no evidence for "${topic}"; regenerate evidence`);
        continue;
      }
      if (JSON.stringify(ev.skills) !== JSON.stringify(skills)) {
        errors.push(`evidence/${slug}.json: "${topic}" was generated for other skills; regenerate evidence`);
      }
      for (const c of ev.citations) {
        if (!isEmployerPosting(c.apply_url)) errors.push(`evidence/${slug}.json: "${topic}" cites a page that is not the employer's own (job ${c.job_id})`);
      }
      if (!published) continue;
      if (ev.demand.jobs_any === 0) errors.push(`${where}: topic "${topic}" has no job asking for it; change its skills or drop it`);
      // Citations need an open posting on the employer's own site, which a small role may lack this month.
      else if (ev.citations.length === 0) {
        const problem = `${where}: topic "${topic}" has no quoted JD line`;
        if (evidence.sample !== "ok" || ev.tier === "optional") warnings.push(problem);
        else errors.push(`${problem}; add terms`);
      }
    }
    for (const topic of Object.keys(evidence.topics)) {
      if (!topicRefs.has(topic)) errors.push(`evidence/${slug}.json: stale topic "${topic}"; regenerate evidence`);
    }
    if (published && evidence.sample !== "ok") {
      warnings.push(`${slug}: sample "${evidence.sample}" (${evidence.jobs} jobs, ${evidence.companies} companies), shown without tiers`);
    }
  }

  for (const topic of topicIds()) if (!usedTopics.has(topic)) warnings.push(`topics/${topic}: not used by any roadmap`);

  if (options.checkBundle !== false && errors.length === 0) {
    if (!existsSync(paths.bundle)) errors.push("dist/roadmaps.json: missing; run npm run bundle");
    else if (readFileSync(paths.bundle, "utf8") !== serializeBundle(buildBundle())) {
      // Not an error: a pull request leaves dist/ alone, and .github/workflows/bundle.yml rebuilds it on main.
      warnings.push("dist/roadmaps.json: out of date; run npm run bundle to preview (main rebuilds it after a merge)");
    }
  }
  return { errors, warnings };
}
