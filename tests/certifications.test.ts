import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { askingSentences, certificationMatchers, namesCertification, roadmapCertifications } from "../scripts/lib/certifications.ts";
import type { JobRow } from "../scripts/lib/db.ts";
import { certificationErrors } from "../scripts/lib/validate.ts";
import type { Certification } from "../scripts/lib/types.ts";

const base = { issuer: "Issuer", url: "https://example.com", kind: "professional" } as const;
const catalog: Certification[] = [
  { ...base, id: "pmp", name: "PMP", terms: ["PMP"] },
  { ...base, id: "aws", name: "AWS Certified", terms: ["AWS"], needs_word: true },
  { ...base, id: "jlpt", name: "JLPT", terms: ["JLPT"], kind: "language" },
];
const [pmp, aws] = certificationMatchers(catalog);

function jobs(count: number, description: string, partial: Partial<JobRow> = {}): JobRow[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    company_slug: `co-${i}`,
    company_name: `Company ${i}`,
    external_id: `ext-${i}`,
    title: "Project Manager",
    apply_url: `https://careers.example.vn/${i}`,
    description,
    open: true,
    first_seen_at: "2026-09-01",
    seen_at: "2026-09-01",
    role_bucket: "Project Manager",
    seniority: "senior",
    city: "hanoi",
    must: [],
    nice: [],
    ...partial,
  }));
}

describe("askingSentences", () => {
  it("leaves out what the company offers", () => {
    const text = (lines: string[]) => askingSentences(lines).map((s) => s.text);
    assert.deepEqual(text(["Sponsored PMP exam", "Hỗ trợ chi phí thi chứng chỉ PMP"]), []);
    assert.deepEqual(text(["Benefits:", "PMP and AWS classes", "Requirements:", "PMP certified"]), ["Requirements:", "PMP certified"]);
  });

  it("keeps a requirement listed after the benefits", () => {
    assert.deepEqual(askingSentences(["Phúc lợi:", "Tối thiểu có PMP"]).map((s) => s.text), ["Tối thiểu có PMP"]);
  });

  it("reads a plus from the line or the heading above it", () => {
    const plus = (lines: string[]) => askingSentences(lines).at(-1)!.plus;
    assert.equal(plus(["PMP is a plus"]), true);
    assert.equal(plus(["Nice to have:", "PMP"]), true);
    assert.equal(plus(["Nice to have:", "Certifications:", "PMP"]), true);
    assert.equal(plus(["Nice to have:", "Requirements:", "PMP"]), false);
  });
});

describe("namesCertification", () => {
  it("counts a skill name only next to a certification word", () => {
    assert.equal(namesCertification(aws, "3 years with AWS"), false);
    assert.equal(namesCertification(aws, "AWS Certified Solutions Architect"), true);
    assert.equal(namesCertification(aws, "Có chứng chỉ AWS"), true);
  });

  it("matches whole words in their own case", () => {
    assert.equal(namesCertification(pmp, "PMP/PSM"), true);
    assert.equal(namesCertification(pmp, "XPMPX pmp"), false);
  });
});

describe("certificationErrors", () => {
  it("reports duplicates and links that are not https", () => {
    assert.deepEqual(certificationErrors(catalog), []);
    assert.equal(certificationErrors([catalog[0], catalog[0]]).length, 2);
    assert.equal(certificationErrors([{ ...catalog[0], url: "http://example.com" }]).length, 1);
  });
});

describe("roadmapCertifications", () => {
  it("counts jobs, pluses and companies, and quotes one line per company", () => {
    const found = roadmapCertifications([...jobs(6, "<p>PMP is a plus</p>"), ...jobs(4, "<p>Java</p>")], [pmp]);
    assert.equal(found.jobs, 10);
    assert.equal(found.jobs_any, 6);
    assert.equal(found.rare, false);
    assert.deepEqual([found.professional[0].jobs, found.professional[0].jobs_plus, found.professional[0].companies], [6, 6, 6]);
    // The same line at every company is quoted once.
    assert.deepEqual(found.professional[0].citations.map((c) => c.quote), ["PMP is a plus"]);
  });

  it("lists nothing from too few jobs or one employer, and says it is rare", () => {
    const few = roadmapCertifications([...jobs(2, "<p>PMP</p>"), ...jobs(30, "<p>Java</p>")], [pmp]);
    assert.deepEqual(few.professional, []);
    assert.equal(few.rare, true);
    assert.deepEqual(roadmapCertifications(jobs(9, "<p>PMP</p>", { company_slug: "one" }), [pmp]).professional, []);
  });

  it("keeps language tests apart and skips jobs abroad", () => {
    const found = roadmapCertifications([...jobs(5, "<p>JLPT N2</p>"), ...jobs(5, "", { quotes: {} } as Partial<JobRow>)], certificationMatchers(catalog));
    assert.equal(found.jobs, 5);
    assert.equal(found.jobs_any, 0);
    assert.deepEqual(found.language.map((c) => c.id), ["jlpt"]);
  });
});
