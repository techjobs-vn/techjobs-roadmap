// Shapes shared by the scripts, the site and (through dist/roadmaps.json) techjobs.vn.
// Bump SCHEMA_VERSION whenever the bundle shape changes in a way readers must know about.

export const SCHEMA_VERSION = 2;

export type Locale = "vi" | "en";
export const LOCALES: readonly Locale[] = ["vi", "en"];

export type Localized = Record<Locale, string>;

export type SeniorityBand = "intern_fresher" | "junior" | "mid" | "senior" | "lead_plus" | "unknown";
export const SENIORITY_BANDS: readonly SeniorityBand[] = [
  "intern_fresher",
  "junior",
  "mid",
  "senior",
  "lead_plus",
  "unknown",
];

export type Tier = "core" | "recommended" | "optional";

export interface Family {
  id: string;
  title: Localized;
}

export interface RoleDef {
  slug: string;
  family: string;
  title: Localized;
  role_buckets: string[];
  /** Picks jobs by these words in the title instead: for a role techjobs.vn has no bucket for yet. */
  title_terms?: string[];
}

export interface RolesFile {
  families: Family[];
  roadmaps: RoleDef[];
}

export interface TaxonomySkill {
  label: string;
  category: string;
  /** Other job_profiles slugs that mean the same skill (golang → go). */
  same_as?: string[];
  /** Extra spellings searched in JD text and CVs, besides the label and slugs. */
  aliases?: string[];
  /** Match text aliases case-sensitively (for short names such as Go, C, R). */
  case_sensitive?: boolean;
  /** Skills this one implies knowing (next-js → react). */
  parents?: string[];
}

export interface TaxonomyFile {
  skills: Record<string, TaxonomySkill>;
}

export interface RoadmapTopicRef {
  topic: string;
  skills: string[];
  terms?: string[];
  /** Only useful together with one of these topics (spring-boot with java). */
  only_with?: string[];
}

/** Topics that stand in for each other: knowing one is enough, so the others are not gaps. */
export interface RoadmapChoice {
  id: string;
  title: Localized;
  topics: string[];
  /** Defines the kind of job (the language, the platform): a job asking for another member is no fit. */
  primary?: boolean;
}

export interface RoadmapSection {
  id: string;
  title: Localized;
  topics: RoadmapTopicRef[];
}

export interface RoadmapFile {
  slug: string;
  sections: RoadmapSection[];
  choices?: RoadmapChoice[];
}

export type ResourceType = "official" | "opensource" | "article" | "course" | "video" | "book";
export const RESOURCE_TYPES: readonly ResourceType[] = [
  "official",
  "opensource",
  "article",
  "course",
  "video",
  "book",
];

export interface Resource {
  type: ResourceType;
  title: string;
  url: string;
}

export interface TopicContent {
  title: string;
  description: string;
  resources: Resource[];
}

/** A job outside Vietnam, read once from the employer's public job board (abroad/<slug>.json). */
export interface AbroadJob {
  company_slug: string;
  company_name: string;
  title: string;
  url: string;
  location: string;
  seniority: SeniorityBand;
  seen_at: string | null;
  must: string[];
  nice: string[];
  /** The ad's own line for each skill. The rest of the ad is not kept. */
  quotes: Record<string, string>;
}

export interface AbroadFile {
  /** The day every job in the file was open. They count for ABROAD_WINDOW_DAYS from then. */
  collected_at: string;
  jobs: AbroadJob[];
}

/** The part of a roadmap's jobs that is outside Vietnam. */
export interface AbroadShare {
  jobs: number;
  companies: number;
  collected_at: string;
}

export interface Citation {
  /** Negative for a job outside Vietnam, which has no page on techjobs.vn. */
  job_id: number;
  company_slug: string;
  company_name: string;
  external_id: string;
  title: string;
  /** The job's page on techjobs.vn, or the employer's own for a job outside Vietnam. */
  url: string;
  /** The employer's own posting. */
  apply_url: string | null;
  kind: "must" | "nice";
  seniority: SeniorityBand;
  seen_at: string | null;
  /** The JD line that asks for the skill. */
  quote: string;
  abroad?: true;
  /** The job had closed when the citation was picked: a reference, not an opening. */
  closed?: true;
}

/** One entry of certifications.json. */
export interface Certification {
  id: string;
  name: string;
  issuer: string;
  /** The issuer's own page. */
  url: string;
  kind: "professional" | "language";
  /** Spellings searched in the JDs, case-sensitive. */
  terms: string[];
  /** The terms also name a skill or a framework (AWS, ITIL): count them only next to "certified", "chứng chỉ"… */
  needs_word?: true;
  /** The issuer no longer offers it, though JDs still name it. */
  retired?: true;
}

export interface CertificationEvidence {
  id: string;
  /** Jobs naming it as something the candidate has. */
  jobs: number;
  /** Those of them whose JD calls it a plus. The rest do not say, so they are not all strict requirements. */
  jobs_plus: number;
  companies: number;
  citations: Citation[];
}

export interface RoadmapCertifications {
  /** Jobs whose text was searched: the denominator. */
  jobs: number;
  /** Jobs naming any professional certification in certifications.json. */
  jobs_any: number;
  /** So few JDs name one that a reader need not sit an exam to apply. */
  rare: boolean;
  professional: CertificationEvidence[];
  language: CertificationEvidence[];
}

export interface TopicDemand {
  jobs_must: number;
  jobs_nice: number;
  jobs_any: number;
  pct_must: number;
  pct_any: number;
  /** Jobs listing the topic at all, per level. */
  by_seniority: Record<SeniorityBand, number>;
  /** Those of them requiring it. */
  must_by_seniority: Record<SeniorityBand, number>;
  by_role: Record<string, number>;
  top_cities: { city: string; jobs: number }[];
}

export interface TopicEvidence {
  skills: string[];
  tier: Tier;
  /** The tier among one level's jobs, for each of the roadmap's `ranked_levels`. */
  tier_by_level: Partial<Record<SeniorityBand, Tier>>;
  demand: TopicDemand;
  citations: Citation[];
}

/**
 * Whether the jobs can rank topics. Unless "ok", readers show shares with a note and no tier:
 * "small" has too few jobs or companies, "one_employer" has one company behind too many of them.
 */
export type Sample = "ok" | "small" | "one_employer";

export interface RoadmapEvidence {
  schema_version: number;
  roadmap: string;
  snapshot_date: string;
  /** Demand covers jobs open at some point in this many days before snapshot_date. */
  window_days: number;
  /** Jobs in the window, reposts merged: the denominator of every share. */
  jobs: number;
  /** Those of them on techjobs.vn still open on snapshot_date. */
  open_jobs: number;
  /** Only on roadmaps that count jobs outside Vietnam; `jobs` and `companies` include them. */
  abroad?: AbroadShare;
  companies: number;
  sample: Sample;
  jobs_by_seniority: Record<SeniorityBand, number>;
  /** Levels with enough jobs of their own to rank topics. */
  ranked_levels: SeniorityBand[];
  jobs_by_role: Record<string, number>;
  /** Missing from evidence written before certifications were counted. */
  certifications?: RoadmapCertifications;
  topics: Record<string, TopicEvidence>;
}

// ---- Bundle (dist/roadmaps.json) ----

export interface BundleTopicNode extends TopicEvidence {
  id: string;
  only_with?: string[];
}

export interface BundleSection {
  id: string;
  title: Localized;
  topics: BundleTopicNode[];
}

export interface BundleRoadmap {
  slug: string;
  family: string;
  title: Localized;
  intro: Localized;
  role_buckets: string[];
  title_terms?: string[];
  snapshot_date: string;
  window_days: number;
  jobs: number;
  open_jobs: number;
  abroad?: AbroadShare;
  companies: number;
  sample: Sample;
  jobs_by_seniority: Record<SeniorityBand, number>;
  ranked_levels: SeniorityBand[];
  jobs_by_role: Record<string, number>;
  sections: BundleSection[];
  choices: RoadmapChoice[];
  certifications?: RoadmapCertifications;
}

/** What readers need to show a certification; the search terms stay here. */
export type BundleCertification = Pick<Certification, "name" | "issuer" | "url" | "retired">;

export interface Bundle {
  schema_version: number;
  snapshot_date: string;
  families: Family[];
  roadmaps: BundleRoadmap[];
  topics: Record<string, Record<Locale, TopicContent>>;
  taxonomy: Record<string, TaxonomySkill>;
  /** The certifications the roadmaps list, by id. */
  certifications?: Record<string, BundleCertification>;
}
