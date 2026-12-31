import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { BundleRoadmap, Locale } from "../../scripts/lib/types.ts";
import { Certifications } from "@/components/certifications";
import { RoadmapBoard } from "@/components/roadmap-board";
import { RoadmapProgress } from "@/components/roadmap-progress";
import { SaveRoadmapButton } from "@/components/save-roadmap-button";
import { boardData, bundle, certificationsData, localePath, TECHJOBS } from "@/lib/data";
import { formatDate, UI } from "@/lib/i18n";
import { PAGE_H1_CLASS } from "@/lib/ui";

export function RoadmapView({ roadmap, locale }: { roadmap: BundleRoadmap; locale: Locale }) {
  const t = UI[locale];
  const title = roadmap.title[locale];
  const family = bundle.families.find((f) => f.id === roadmap.family);
  const certifications = certificationsData(roadmap);
  return (
    <article>
      <Link href={localePath(locale)} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3" aria-hidden />
        {t.back}
      </Link>
      <header className="mt-3 flex flex-col gap-2 border-b border-border pb-4">
        {family && <p className="text-micro font-medium uppercase tracking-wide text-muted-foreground">{family.title[locale]}</p>}
        <div className="flex items-center gap-1.5">
          <h1 className={PAGE_H1_CLASS}>{title}</h1>
          <SaveRoadmapButton slug={roadmap.slug} title={title} locale={locale} className="[&_svg]:size-5" />
        </div>
        <p className="text-sm leading-relaxed">{roadmap.intro[locale]}</p>
        <p className="text-xs text-muted-foreground">
          {t.basedOn(roadmap.jobs, roadmap.window_days, roadmap.open_jobs, roadmap.companies, formatDate(roadmap.snapshot_date, locale))}
          {roadmap.abroad && ` ${t.abroad(roadmap.abroad.jobs, roadmap.abroad.companies, formatDate(roadmap.abroad.collected_at, locale))}`}
        </p>
      </header>
      <div className="mt-6 flex flex-col gap-6">
        <RoadmapProgress
          slug={roadmap.slug}
          locale={locale}
          topicIds={roadmap.sections.flatMap((s) => s.topics.map((node) => node.id))}
          personalUrl={`${TECHJOBS}/roadmaps/${roadmap.slug}`}
        />
        <RoadmapBoard data={boardData(roadmap, locale)} />
        {certifications && <Certifications found={certifications} locale={locale} />}
      </div>
    </article>
  );
}
