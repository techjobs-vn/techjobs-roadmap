"use client";

import { ChevronDown, ExternalLink } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Locale } from "../../scripts/lib/types.ts";
import type { CertificationsData, CertificationView } from "@/lib/data";
import { UI } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** True once the element has scrolled into view. */
function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || visible) return;
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && setVisible(true), {
      rootMargin: "0px 0px -12% 0px",
      threshold: 0.25,
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);
  return { ref, visible };
}

const FILL = "bg-select-rail";
/** Lighter part of a bar: the JDs that call the certification a plus. */
const FILL_PLUS = "bg-select-rail/35";

/** Each row starts a little after the one above it. */
function delay(index: number): CSSProperties {
  return { "--cert-delay": `${index * 55}ms` } as CSSProperties;
}

/** Ten cells for ten JDs, filled as far as the share goes. The sentence beside it says the number. */
function ShareMeter({ share }: { share: number }) {
  const { ref, visible } = useSeen<HTMLDivElement>();
  return (
    <div ref={ref} data-visible={visible || undefined} className="flex w-full max-w-64 gap-1" aria-hidden>
      {Array.from({ length: 10 }, (_, i) => {
        const filled = Math.min(1, Math.max(0, share * 10 - i));
        return (
          <span key={i} className="h-2.5 flex-1 overflow-hidden rounded-sm bg-muted">
            {filled > 0 && <span className={cn("cert-bar block h-full", FILL)} style={{ width: `${filled * 100}%`, ...delay(i) }} />}
          </span>
        );
      })}
    </div>
  );
}

function CertificationRow({ item, max, index, locale }: { item: CertificationView; max: number; index: number; locale: Locale }) {
  const t = UI[locale].certifications;
  const [open, setOpen] = useState(false);
  const panelId = `certification-${item.id}`;
  const width = (jobs: number) => ({ width: `${(jobs / max) * 100}%` });
  const unstated = item.jobs - item.jobs_plus;
  return (
    <li className="cert-rise" style={delay(index)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
        className="row-link grid w-full grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-3 gap-y-2 px-4 py-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_4.5rem_1rem]"
      >
        <span className="min-w-0">
          <span className="block text-sm leading-snug font-medium">{item.name}</span>
          <span className="block text-xs text-muted-foreground">
            {item.issuer}
            {item.retired && ` · ${t.retired}`}
          </span>
        </span>
        <span className="order-last col-span-3 flex h-2 overflow-hidden rounded-full bg-muted sm:order-none sm:col-span-1" aria-hidden>
          <span className="cert-bar flex h-full w-full gap-0.5">
            {unstated > 0 && <span className={cn("h-full", FILL)} style={width(unstated)} />}
            {item.jobs_plus > 0 && <span className={cn("h-full rounded-r-full", FILL_PLUS)} style={width(item.jobs_plus)} />}
          </span>
        </span>
        <span className="text-right text-sm font-medium whitespace-nowrap tabular-nums">{t.jobs(item.jobs)}</span>
        <ChevronDown className={cn("size-4 text-muted-foreground motion-safe:transition-transform motion-safe:duration-300", open && "rotate-180")} aria-hidden />
      </button>
      <div id={panelId} className="cert-panel" data-open={open || undefined} inert={!open}>
        <div className="min-h-0 overflow-hidden">
          <div className="flex flex-col gap-2 px-4 pt-1 pb-4">
            <p className="text-sm text-muted-foreground">{t.detail(item.jobs_plus, item.jobs, item.companies)}</p>
            <ul className="-mx-2 flex flex-col empty:hidden">
              {item.citations.map((c) => (
                <li key={c.job_id}>
                  <a href={c.url} target="_blank" rel="noopener noreferrer" className="row-link flex gap-3 rounded-md px-2 py-2.5">
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-sm leading-snug font-medium">{c.title}</span>
                      <span className="text-xs text-muted-foreground">
                        {c.company_name}
                        {c.closed && ` · ${t.closed}`}
                      </span>
                      <q className="mt-0.5 text-sm leading-snug text-foreground/80">{c.quote}</q>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-fit items-center gap-1 text-sm font-medium underline-offset-2 hover:underline"
            >
              {t.official(item.issuer)}
              <ExternalLink className="size-3 shrink-0" aria-hidden />
            </a>
          </div>
        </div>
      </div>
    </li>
  );
}

function CertificationList({ items, labelledBy, locale }: { items: CertificationView[]; labelledBy: string; locale: Locale }) {
  const { ref, visible } = useSeen<HTMLUListElement>();
  const max = Math.max(...items.map((item) => item.jobs));
  return (
    <ul
      ref={ref}
      data-visible={visible || undefined}
      aria-labelledby={labelledBy}
      className="cert-list flex flex-col divide-y divide-border overflow-hidden rounded-lg bg-card ring-1 ring-border/80"
    >
      {items.map((item, i) => (
        <CertificationRow key={item.id} item={item} max={max} index={i} locale={locale} />
      ))}
    </ul>
  );
}

/** Which certifications the JDs name, most named first; says none is needed when hardly any do. */
export function Certifications({ found, locale }: { found: CertificationsData; locale: Locale }) {
  const t = UI[locale].certifications;
  return (
    <section aria-labelledby="certifications" className="flex flex-col gap-4">
      <header className="flex flex-col gap-3">
        <h2 id="certifications" className="font-heading text-title scroll-mt-20 font-semibold">
          {t.heading}
        </h2>
        <ShareMeter share={found.jobs > 0 ? found.jobs_any / found.jobs : 0} />
        <p className="max-w-prose text-sm leading-relaxed">
          {t.summary(found.jobs_any, found.jobs)}
          {found.rare && <span className="font-medium"> {t.rare}</span>}
        </p>
      </header>
      {found.professional.length > 0 && (
        <>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className={cn("size-2 rounded-full", FILL)} aria-hidden />
              {t.legendUnstated}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className={cn("size-2 rounded-full", FILL_PLUS)} aria-hidden />
              {t.legendPlus}
            </span>
          </p>
          <CertificationList items={found.professional} labelledBy="certifications" locale={locale} />
        </>
      )}
      {found.language.length > 0 && (
        <>
          <h3 id="certifications-language" className="text-sm font-semibold">
            {t.language}
          </h3>
          <CertificationList items={found.language} labelledBy="certifications-language" locale={locale} />
        </>
      )}
    </section>
  );
}
