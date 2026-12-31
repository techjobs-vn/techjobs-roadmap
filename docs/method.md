# How the numbers are made

Each roadmap is a set of topics. Every topic carries evidence from job postings on [techjobs.vn](https://techjobs.vn), which collects jobs mostly from companies' own career pages. Jobs found on a job board (LinkedIn, ITviec and others, listed in `JOB_BOARD_HOSTS`) count as demand but are never quoted or linked:

- **Demand:** how many jobs open at some point in the last year (since July 2026, when techjobs.vn started collecting) list the topic as a requirement or a plus, split by seniority.
- **Tier:** `core`, `recommended` or `optional`, computed from that demand rather than chosen by hand. A topic changes tier only when its share crosses a threshold by a margin, so tiers do not flip between updates. Roles with a small sample (under 100 jobs or 30 companies, or one employer above 15%) show shares without a tier. A level with at least 30 jobs at 15 companies, none above 20%, also has tiers of its own (`tier_by_level`).
- **Citations:** postings on the employers' own career pages, each with the company, the job title, the JD line that asks for the skill and a link. Open jobs come first; closed ones fill up a topic that has few and are marked `closed`.
- **Certifications:** how many of those jobs name a certification from [`certifications.json`](../certifications.json) in the text of the ad, and how many of them call it a plus. The rest do not say, so do not read them as strict requirements. Lines about exam fees the company pays or other benefits do not count, and names that are also a skill or a framework (AWS, ITIL) count only next to a word like "certified" or "chứng chỉ". One is listed from 5 jobs at 3 companies. When under 10% of the JDs name any, the roadmap says you do not need one yet. Language tests are listed apart.
- **Jobs abroad:** a role still rare in Vietnam (Forward Deployed Engineer) also counts jobs from companies abroad, read once from their public job boards. The roadmap says how many, and they stop counting 90 days after they were read, since nothing checks them again.
- **Choices:** topics that stand in for each other (Java or Go, AWS or Azure). Knowing one is enough; techjobs.vn counts them as one when it compares a CV.

Signed-in users on techjobs.vn can compare their CV with a roadmap and see which topics they still lack, ranked by how many jobs ask for them.

The exact thresholds are in [`scripts/lib/config.ts`](../scripts/lib/config.ts).
