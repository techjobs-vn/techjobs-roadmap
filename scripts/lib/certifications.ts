// Counts the certifications named in the JDs. job_profiles has no field for them, so this reads the ad's text.
// Lines about what the company pays for or offers do not count: they ask the candidate for nothing.

import { isEmployerPosting, jobUrl, type JobRow } from "./db.ts";
import { MAX_CERTIFICATIONS, MAX_CERTIFICATION_QUOTES, MAX_LANGUAGE_TESTS, MIN_CERTIFICATION_COMPANIES, MIN_CERTIFICATION_JOBS, RARE_CERTIFICATION_SHARE } from "./config.ts";
import { htmlToLines, splitSentences } from "./html.ts";
import { findQuote, termPattern, type TermPattern } from "./quote.ts";
import type { Certification, CertificationEvidence, Citation, RoadmapCertifications } from "./types.ts";

/** "AWS" alone is a skill; it is a certification when one of these words stands near it. */
const CERTIFICATE_WORD = /certifi(?:ed|cations?|cates?)|chứng chỉ|chứng nhận/giu;
const NEAR = 60;

const PLUS = /\b(?:plus|prefer+ed|preferable|advantage(?:ous)?|bonus|welcome|highly regarded|beneficial|nice[ -]to[ -]have|good to have|desirable|desired|not (?:required|mandatory)|optional)\b|ưu tiên|lợi thế|điểm cộng|không bắt buộc/iu;
const BENEFIT_HEADING = /\b(?:benefits?|perks|what we offer|we offer|why (?:you|join)|compensation)\b|phúc lợi|quyền lợi|đãi ngộ|chế độ/iu;
const BENEFIT_LINE =
  /\b(?:sponsor\w*|reimburs\w*|exam fees?|training budget|allowance)\b|(?:company|we) (?:pays?|covers?)|tài trợ|chi trả|hỗ trợ (?:\p{L}+ )?(?:chi phí|học phí|lệ phí|kinh phí|thi)|lệ phí thi|phụ cấp|(?:được|cơ hội) (?:tham gia )?(?:đào tạo|hỗ trợ)/iu;
/** A sub-heading that says nothing about the section it is in, so "Nice to have" still holds under it. */
const NEUTRAL_HEADING = /certifi|chứng chỉ|education|học vấn|bằng cấp|language|ngoại ngữ/iu;
const KNOWN_HEADING = /require|responsib|qualif|experience|skills?|about|must|description|yêu cầu|mô tả|trách nhiệm|nhiệm vụ|kinh nghiệm|kỹ năng/iu;

const DEMAND = /\b(?:minimum|required|must)\b|tối thiểu|yêu cầu/iu;

type Section = "benefit" | "plus" | "other";

function isHeading(line: string): boolean {
  if (line.length > 70) return false;
  return line.endsWith(":") || (line.split(" ").length <= 6 && !/[.;,]$/.test(line) && (KNOWN_HEADING.test(line) || BENEFIT_HEADING.test(line) || PLUS.test(line)));
}

export interface Sentence {
  text: string;
  /** The line, or the heading above it, says it is a plus rather than a requirement. */
  plus: boolean;
}

/** The JD's sentences that ask something of the candidate. */
export function askingSentences(lines: string[]): Sentence[] {
  const out: Sentence[] = [];
  let section: Section = "other";
  for (const line of lines) {
    if (isHeading(line)) {
      if (BENEFIT_HEADING.test(line)) section = "benefit";
      else if (PLUS.test(line)) section = "plus";
      else if (!NEUTRAL_HEADING.test(line)) section = "other";
    }
    for (const text of splitSentences(line)) {
      if (BENEFIT_LINE.test(text)) continue;
      // Some ads list requirements after the benefits, under a heading not known here.
      if (section === "benefit" && !PLUS.test(text) && !DEMAND.test(text)) continue;
      out.push({ text, plus: section === "plus" || PLUS.test(text) });
    }
  }
  return out;
}

export interface CertificationMatcher {
  certification: Certification;
  patterns: TermPattern[];
}

export function certificationMatchers(certifications: Certification[]): CertificationMatcher[] {
  return certifications.map((certification) => ({
    certification,
    patterns: certification.terms.map((term) => termPattern(term, true)).sort((a, b) => b.term.length - a.term.length),
  }));
}

export function namesCertification({ certification, patterns }: CertificationMatcher, sentence: string): boolean {
  return patterns.some(({ regex }) => {
    if (!certification.needs_word) return regex.test(sentence);
    for (const match of sentence.matchAll(new RegExp(regex.source, "gu"))) {
      const from = Math.max(0, match.index - NEAR);
      if (sentence.slice(from, match.index + match[0].length + NEAR).match(CERTIFICATE_WORD)) return true;
    }
    return false;
  });
}

interface Mention {
  job: JobRow;
  plus: boolean;
  sentences: string[];
}

function citations(mentions: Mention[], patterns: TermPattern[]): Citation[] {
  const ordered = mentions
    .filter(({ job }) => isEmployerPosting(job.apply_url))
    .sort((a, b) => Number(b.job.open) - Number(a.job.open) || (b.job.seen_at ?? "").localeCompare(a.job.seen_at ?? "") || a.job.id - b.job.id);
  const picked: Citation[] = [];
  const companies = new Set<string>();
  const quotes = new Set<string>();
  for (const { job, plus, sentences } of ordered) {
    if (picked.length >= MAX_CERTIFICATION_QUOTES) break;
    if (companies.has(job.company_slug)) continue;
    const quote = findQuote(sentences, patterns);
    if (!quote || quotes.has(quote)) continue;
    companies.add(job.company_slug);
    quotes.add(quote);
    picked.push({
      job_id: job.id,
      company_slug: job.company_slug,
      company_name: job.company_name,
      external_id: job.external_id,
      title: job.title,
      url: jobUrl(job.company_slug, job.external_id),
      apply_url: job.apply_url,
      kind: plus ? "nice" : "must",
      seniority: job.seniority,
      seen_at: job.seen_at,
      quote,
      ...(job.open ? {} : { closed: true as const }),
    });
  }
  return picked;
}

/** Jobs abroad keep no text, so they are left out of the count and of its total. */
export function roadmapCertifications(jobs: JobRow[], matchers: CertificationMatcher[]): RoadmapCertifications {
  const mentions = new Map<string, Mention[]>();
  let searched = 0;
  for (const job of jobs) {
    if (job.quotes) continue;
    searched++;
    const html = job.description;
    // Reading the text as lines is the slow part; most ads name no certification at all.
    const likely = matchers.filter(({ certification }) => certification.terms.some((term) => html.includes(term)));
    if (!likely.length) continue;
    const sentences = askingSentences(htmlToLines(html));
    for (const matcher of likely) {
      const found = sentences.filter(({ text }) => namesCertification(matcher, text));
      if (!found.length) continue;
      const id = matcher.certification.id;
      const list = mentions.get(id) ?? [];
      list.push({ job, plus: found.every((s) => s.plus), sentences: found.map((s) => s.text) });
      mentions.set(id, list);
    }
  }
  const listed = (kind: Certification["kind"], max: number): CertificationEvidence[] =>
    matchers
      .filter(({ certification }) => certification.kind === kind)
      .flatMap(({ certification, patterns }) => {
        const found = mentions.get(certification.id) ?? [];
        const companies = new Set(found.map(({ job }) => job.company_slug)).size;
        if (found.length < MIN_CERTIFICATION_JOBS || companies < MIN_CERTIFICATION_COMPANIES) return [];
        return [{ id: certification.id, jobs: found.length, jobs_plus: found.filter((m) => m.plus).length, companies, citations: citations(found, patterns) }];
      })
      .sort((a, b) => b.jobs - a.jobs || a.id.localeCompare(b.id))
      .slice(0, max);
  const professional = matchers.filter((m) => m.certification.kind === "professional").flatMap((m) => mentions.get(m.certification.id) ?? []);
  const jobsAny = new Set(professional.map((m) => m.job.id)).size;
  return {
    jobs: searched,
    jobs_any: jobsAny,
    rare: jobsAny < searched * RARE_CERTIFICATION_SHARE,
    professional: listed("professional", MAX_CERTIFICATIONS),
    language: listed("language", MAX_LANGUAGE_TESTS),
  };
}
