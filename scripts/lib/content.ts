// Reads the repository's hand-written content: roles, taxonomy, roadmaps and topic markdown.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Taxonomy } from "./taxonomy.ts";
import {
  LOCALES,
  RESOURCE_TYPES,
  type AbroadFile,
  type Certification,
  type Locale,
  type Localized,
  type Resource,
  type ResourceType,
  type RoadmapEvidence,
  type RoadmapFile,
  type RoleDef,
  type RolesFile,
  type TaxonomyFile,
  type TopicContent,
} from "./types.ts";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

export const paths = {
  roles: join(ROOT, "roles.json"),
  taxonomy: join(ROOT, "taxonomy", "skills.json"),
  certifications: join(ROOT, "certifications.json"),
  roadmaps: join(ROOT, "roadmaps"),
  topics: join(ROOT, "topics"),
  evidence: join(ROOT, "evidence"),
  abroad: join(ROOT, "abroad"),
  bundle: join(ROOT, "dist", "roadmaps.json"),
};

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

export function loadRoles(): RolesFile {
  return readJson<RolesFile>(paths.roles);
}

export function findRole(slug: string): RoleDef {
  const role = loadRoles().roadmaps.find((r) => r.slug === slug);
  if (!role) throw new Error(`Unknown roadmap "${slug}" (not in roles.json)`);
  return role;
}

export function loadTaxonomy(): Taxonomy {
  return new Taxonomy(readJson<TaxonomyFile>(paths.taxonomy));
}

export function loadCertifications(): Certification[] {
  return readJson<{ certifications: Certification[] }>(paths.certifications).certifications;
}

/** Slugs of roadmaps that have been written (have a roadmap.json). */
export function writtenRoadmaps(): string[] {
  if (!existsSync(paths.roadmaps)) return [];
  return readdirSync(paths.roadmaps, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(paths.roadmaps, d.name, "roadmap.json")))
    .map((d) => d.name)
    .sort();
}

export function loadRoadmap(slug: string): RoadmapFile {
  return readJson<RoadmapFile>(join(paths.roadmaps, slug, "roadmap.json"));
}

export function roadmapIntroPath(slug: string, locale: Locale): string {
  return join(paths.roadmaps, slug, `${locale}.md`);
}

export function loadRoadmapIntro(slug: string): Localized {
  const out = {} as Localized;
  for (const locale of LOCALES) {
    const path = roadmapIntroPath(slug, locale);
    out[locale] = existsSync(path) ? readFileSync(path, "utf8").trim() : "";
  }
  return out;
}

export function evidencePath(slug: string): string {
  return join(paths.evidence, `${slug}.json`);
}

export function loadEvidence(slug: string): RoadmapEvidence | null {
  const path = evidencePath(slug);
  return existsSync(path) ? readJson<RoadmapEvidence>(path) : null;
}

/** Jobs outside Vietnam a roadmap counts besides the local ones, or null when it has none. */
export function loadAbroad(slug: string): AbroadFile | null {
  const path = join(paths.abroad, `${slug}.json`);
  return existsSync(path) ? readJson<AbroadFile>(path) : null;
}

export function topicPath(topic: string, locale: Locale): string {
  return join(paths.topics, topic, `${locale}.md`);
}

export function topicIds(): string[] {
  if (!existsSync(paths.topics)) return [];
  return readdirSync(paths.topics, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
}

export class ContentError extends Error {}

const RESOURCE_LINE = /^- \[@([a-z]+)@([^\]]+)\]\((https?:\/\/[^\s)]+)\)\s*$/;

/**
 * Parses a topic file:
 *   # Title
 *   One paragraph.
 *   - [@type@Title](url)
 */
export function parseTopicMarkdown(source: string, where = "topic"): TopicContent {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  let title = "";
  const paragraph: string[] = [];
  const resources: Resource[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("# ")) {
      if (title) throw new ContentError(`${where}: more than one title`);
      title = line.slice(2).trim();
      continue;
    }
    if (line.startsWith("- ")) {
      const m = RESOURCE_LINE.exec(line);
      if (!m) throw new ContentError(`${where}: resource line not in the form - [@type@Title](url): ${line}`);
      const type = m[1] as ResourceType;
      if (!RESOURCE_TYPES.includes(type)) throw new ContentError(`${where}: unknown resource type @${m[1]}@`);
      resources.push({ type, title: m[2].trim(), url: m[3] });
      continue;
    }
    if (line.startsWith("#")) throw new ContentError(`${where}: only one "# Title" heading is allowed`);
    if (/^visit the following resources|^tài liệu tham khảo/i.test(line)) continue;
    if (resources.length) throw new ContentError(`${where}: text after the resource list`);
    paragraph.push(line);
  }
  if (!title) throw new ContentError(`${where}: missing "# Title"`);
  const description = paragraph.join(" ").replace(/\s+/g, " ").trim();
  if (!description) throw new ContentError(`${where}: missing description paragraph`);
  return { title, description, resources };
}

export function loadTopic(topic: string, locale: Locale): TopicContent | null {
  const path = topicPath(topic, locale);
  if (!existsSync(path)) return null;
  return parseTopicMarkdown(readFileSync(path, "utf8"), `topics/${topic}/${locale}.md`);
}
