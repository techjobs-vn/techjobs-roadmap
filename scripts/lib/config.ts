// Thresholds for tiers and citations. techjobs.vn reads the tier from the bundle, so these live here only.

/** core: listed as a requirement in at least this share of the role's jobs. */
export const CORE_MUST_SHARE = 0.25;
/** recommended: a requirement in at least this share… */
export const RECOMMENDED_MUST_SHARE = 0.08;
/** …or a requirement or a plus in at least this share. */
export const RECOMMENDED_ANY_SHARE = 0.15;

/**
 * Demand counts every job open at some point in this many days, closed ones included. Counting only
 * the jobs open today makes tiers jump whenever one employer posts or closes a batch.
 */
export const DEMAND_WINDOW_DAYS = 365;

/** Jobs abroad are read once and never checked again, so they count for less time. */
export const ABROAD_WINDOW_DAYS = 90;

/**
 * The crawler sees every open job several times a day. A job not seen for this many days is gone,
 * even when nothing recorded that it closed.
 */
export const STALE_AFTER_DAYS = 3;

/** A topic keeps its last tier until its share crosses a threshold by this much. */
export const TIER_BUFFER = 0.03;
/** The 8% threshold is too low for the full buffer. */
export const TIER_BUFFER_RECOMMENDED_MUST = 0.018;

/** Stored per topic: more than the 6 readers show, so there are spares once some jobs close. */
export const MAX_CITATIONS = 10;
/** A company is cited at most this many times per topic, so evidence is not one employer's wording. */
export const MAX_CITATIONS_PER_COMPANY = 1;

/** A certification is listed on a roadmap from this many jobs… */
export const MIN_CERTIFICATION_JOBS = 5;
/** …at this many companies, so one employer's list does not make a trend. */
export const MIN_CERTIFICATION_COMPANIES = 3;
/** Under this share of JDs naming a certification, the roadmap says none is needed yet. */
export const RARE_CERTIFICATION_SHARE = 0.1;
export const MAX_CERTIFICATIONS = 8;
export const MAX_LANGUAGE_TESTS = 3;
export const MAX_CERTIFICATION_QUOTES = 3;

/** A role with fewer jobs in the window is left out of the bundle until it has more. */
export const MIN_PUBLISH_JOBS = 40;
/** A roadmap already on the site stays until it drops below this, so its page does not come and go. */
export const KEEP_PUBLISHED_JOBS = 30;

/** The daily refresh takes a role that lost more than this share of its jobs, open jobs, skill mentions or quotes since the last run for a data fault… */
export const MAX_DAILY_DROP = 0.5;
/** Open jobs are only checked for a drop from this many: a small role goes from 7 to 3 on its own. */
export const MIN_OPEN_FOR_DROP = 20;
/** …and keeps the last good numbers for this many days, then believes the new ones. */
export const KEEP_LAST_GOOD_DAYS = 7;

/** The scripts start warning this many days before jobs collected abroad leave the window. */
export const ABROAD_WARN_DAYS = 28;

/** Below any of these the sample is "small": readers show the shares with a note and no tier. */
export const MIN_SAMPLE_JOBS = 100;
export const MIN_SAMPLE_COMPANIES = 30;
/** Above this share of the jobs one employer's wording drives the numbers: the sample is "one_employer". */
export const MAX_EMPLOYER_SHARE = 0.15;
/** A roadmap that showed tiers keeps them until it misses a limit by this share, so they do not come and go. */
export const SAMPLE_SLACK = 0.1;

/** A level (junior, senior…) gets tiers of its own from this many of the role's jobs… */
export const MIN_LEVEL_JOBS = 30;
/** …at this many companies… */
export const MIN_LEVEL_COMPANIES = 15;
/** …with no employer above this share. Below any of these, readers show the whole role instead. */
export const MAX_LEVEL_EMPLOYER_SHARE = 0.2;

/**
 * Job boards. Their jobs count as demand, but are not quoted or linked: evidence points to the
 * employer's own posting.
 */
export const JOB_BOARD_HOSTS: readonly string[] = [
  "linkedin.com",
  "itviec.com",
  "vietnamworks.com",
  "topcv.vn",
  "topdev.vn",
  "careerviet.vn",
  "careerlink.vn",
  "cake.me",
  "indeed.com",
  "glints.com",
  "ybox.vn",
];
