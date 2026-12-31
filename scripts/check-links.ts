// Requests every resource link in topics/ and certifications.json and reports the ones that do not answer.
//   node scripts/check-links.ts [--topic git]

import { parseArgs } from "./lib/args.ts";
import { loadCertifications, loadTopic, topicIds } from "./lib/content.ts";
import { LOCALES } from "./lib/types.ts";

const args = parseArgs(process.argv.slice(2));
const ids = typeof args.topic === "string" ? [args.topic] : topicIds();
const urls = new Map<string, string[]>();
for (const id of ids) {
  for (const locale of LOCALES) {
    for (const r of loadTopic(id, locale)?.resources ?? []) {
      urls.set(r.url, [...(urls.get(r.url) ?? []), `${id}/${locale}`]);
    }
  }
}
if (typeof args.topic !== "string") {
  for (const c of loadCertifications()) urls.set(c.url, [...(urls.get(c.url) ?? []), `certifications/${c.id}`]);
}

const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; techjobs-roadmap-link-check)", accept: "text/html,*/*" };

// Sites behind bot protection answer 401/403/429 to scripts even when the page is fine.
const BLOCKED = new Set([401, 403, 429]);

async function check(url: string): Promise<string | null> {
  for (const method of ["HEAD", "GET"]) {
    try {
      const res = await fetch(url, { method, redirect: "follow", headers: HEADERS, signal: AbortSignal.timeout(20000) });
      if (res.ok) return null;
      // Some sites answer HEAD with 403, 405 or even 404 for a page that GET serves, so only GET decides.
      if (method === "GET") return BLOCKED.has(res.status) ? `blocked:${res.status}` : `HTTP ${res.status}`;
    } catch (error) {
      // ets.org answers with more header bytes than Node accepts; browsers open it fine.
      const code = ((error as Error).cause as { code?: string } | undefined)?.code;
      if (method === "GET") return code === "UND_ERR_HEADERS_OVERFLOW" ? "blocked:headers" : (error as Error).message;
    }
  }
  return "unreachable";
}

const failures: string[] = [];
const unverified: string[] = [];
const queue = [...urls.keys()];
async function worker() {
  for (let url = queue.shift(); url; url = queue.shift()) {
    const problem = await check(url);
    if (!problem) continue;
    const line = `${url}  (${urls.get(url)!.join(", ")})`;
    if (problem.startsWith("blocked:")) unverified.push(`HTTP ${problem.slice(8)}  ${line}`);
    else failures.push(`${problem}  ${line}`);
  }
}
await Promise.all(Array.from({ length: 8 }, worker));
console.log(`${urls.size} links checked, ${failures.length} failed, ${unverified.length} refused the checker (open them by hand).`);
for (const f of failures.sort()) console.log(`  failed      ${f}`);
for (const u of unverified.sort()) console.log(`  unverified  ${u}`);
if (failures.length) process.exit(1);
