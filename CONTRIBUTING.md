# Contributing

**Tiếng Việt:** sửa một chủ đề chỉ mất khoảng 10 phút, không cần cài database. Mở `topics/<tên>/vi.md` ngay trên GitHub, bấm bút chì, sửa rồi gửi pull request. Viết PR bằng tiếng Việt thoải mái nha.

## Your first pull request

You need Node 22.23 or later, and no `npm install`:

1. Pick a topic in `topics/` or an issue labelled `good first issue`.
2. Edit `vi.md` and `en.md` in that folder. Write in the language you know and say so in the pull request; we help with the other one.
3. Run `npm run validate`.

Leave `dist/` out of your pull request. It is rebuilt on `main` after the merge.

## Topic text

A topic lives in `topics/<topic-id>/` with one file per language, `vi.md` and `en.md`. Both follow the same shape:

```markdown
# Topic title

One short paragraph: what it is and why jobs in Vietnam ask for it. No more than about 80 words.

- [@official@Title of the link](https://example.org/docs)
- [@article@Another link](https://example.org/guide)
```

- Resource types, in this order: `@official@`, `@opensource@`, `@article@`, `@course@`, `@video@`, `@book@`. At most 8 links.
- Prefer official documentation and well-known free sources. Run `npm run check-links` before opening a pull request.
- The Vietnamese text is written for Vietnamese readers, not translated word for word. Keep technical terms in English where Vietnamese developers use them in English (API, container, pipeline).
- A topic is shared: `topics/git/` serves every roadmap that lists `git`. Write it so it reads well in any of them.

## Roadmaps

`roadmaps/<slug>/roadmap.json` lists sections and their topics:

```json
{
  "slug": "backend",
  "sections": [
    {
      "id": "language",
      "title": { "vi": "Ngôn ngữ lập trình", "en": "Programming language" },
      "topics": [
        { "topic": "java", "skills": ["java"] },
        { "topic": "go", "skills": ["go"], "terms": ["golang"] }
      ]
    }
  ]
}
```

- `skills` are slugs from `taxonomy/skills.json`. They decide which jobs count as asking for the topic.
- `terms` are extra spellings searched in job descriptions when picking the quoted line.
- `only_with` lists topics this one belongs to, e.g. `spring-boot` with `["java"]`: it is suggested only to people on that path. One level deep.
- `choices` (next to `sections`) groups topics that stand in for each other: `{ "id": "language", "title": {…}, "topics": ["java", "go"], "primary": true }`. Knowing one member is enough. `primary` marks the choice that decides which jobs fit (language, platform).
- Start from data: `npm run propose -- --db <db> --role <slug>` lists what jobs in the role ask for.

## Evidence

`evidence/*.json` and `dist/roadmaps.json` are generated; do not edit them by hand. A GitHub workflow rebuilds `dist/` on `main`. Evidence needs the jobs database, which is not public, so maintainers run `npm run evidence` and commit the result: the next run reads its tiers so topics near a threshold stay put. `npm run validate` fails when no job asks for a topic, or when a topic has no quoted posting (a warning only for small-sample roles and optional topics). A role with fewer than 40 jobs in the window stays out of the bundle.

## Layout

| Path | What it holds |
|---|---|
| `roles.json` | One entry per roadmap: titles, family and the job roles it is built from |
| `certifications.json` | Certifications searched in JDs: name, issuer, the issuer's own page, spellings |
| `taxonomy/skills.json` | Skill slugs with labels, aliases (spellings searched in JDs and CVs), category and parents |
| `topics/<topic>/{vi,en}.md` | Topic text, shared by every roadmap that uses the topic |
| `roadmaps/<slug>/roadmap.json` | Sections and topics of one roadmap, with the skill slugs each topic stands for |
| `roadmaps/<slug>/{vi,en}.md` | Roadmap intro |
| `abroad/<slug>.json` | Jobs outside Vietnam a roadmap also counts: skills per job, the JD line for each, and the link |
| `evidence/<slug>.json` | Generated: demand, tier and citations per topic |
| `dist/roadmaps.json` | Generated: one bundle with content, evidence and taxonomy, read by the site and by techjobs.vn |
| `scripts/` | Generators and checks (Node, no dependencies) |
| `docs/` | How the numbers are made, and the README images |
| `deploy/` | Daily job on the techjobs.vn cluster that rebuilds the bundle from the live jobs |
| `src/` | The static website (Next.js App Router and Tailwind CSS, exported as plain HTML) |

## Commands

Node 22.23 or later. The scripts need no `npm install`; the website does.

```bash
npm run propose -- --db path/to/job-hub.db --role backend   # skill demand for a role, to draft a roadmap
npm run evidence -- --db path/to/job-hub.db                 # regenerate evidence/*.json from a jobs snapshot
npm run bundle                                              # write dist/roadmaps.json
npm run validate                                            # every topic has content and evidence
npm run diagram -- --role backend                           # redraw docs/images/backend.svg
npm run check-links                                         # every resource link answers
npm test

npm install
npm run dev                                                 # website on http://localhost:3001
npm run build                                               # static site in site-dist/
npm run lint
```

The jobs database is a SQLite snapshot of techjobs.vn (tables `jobs`, `job_profiles`, `companies`). It is opened read-only and is not part of this repository. Generated evidence is committed, so the site builds without it.
