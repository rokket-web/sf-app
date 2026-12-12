import { and, eq } from "drizzle-orm";
import { db } from "@/lib/drizzle";
import { assessmentLinks, assessmentResults, resultAccessGrants } from "@/db/schema";
import { pickVariant, refreshResults } from "./service";
import type { DiscScores, ResultContext, TtiReportSection } from "./types";

const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

// The single gate for reading anyone's assessment results.
// Allowed: your own results, or results whose owner granted you access (per user).
export async function canViewResults(viewerId: string, ownerId: string) {
  if (viewerId === ownerId) return true;
  const grant = await db.query.resultAccessGrants.findFirst({
    where: and(eq(resultAccessGrants.ownerId, ownerId), eq(resultAccessGrants.viewerId, viewerId)),
  });
  return !!grant;
}

export type DiscView = {
  natural: DiscScores;
  adapted: DiscScores;
  graphs: { natural?: string; adapted?: string; wheel?: string };
  // Positions (1-60) on TTI's wheel, read from the wheel graph's query string. Numbers only, never a URL we render.
  wheelPos: { natural?: number; adapted?: number };
  reportDate: string | null;
  fetchedAt: Date;
};

const isScore = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isDisc = (v: unknown): v is DiscScores =>
  !!v && typeof v === "object" && (["d", "i", "s", "c"] as const).every((k) => isScore((v as DiscScores)[k]));

// Only trust graph images served from the TTI host we are configured to use.
function trustedGraph(url: unknown) {
  if (typeof url !== "string") return undefined;
  try {
    const allowed = new URL(process.env.TTI_API_BASE ?? "https://api.ttiadmin.com").origin;
    return new URL(url).origin === allowed ? url : undefined;
  } catch {
    return undefined;
  }
}

function wheelPosition(url: unknown, key: "naturalpos" | "adaptedpos") {
  if (typeof url !== "string") return undefined;
  try {
    const n = Number(new URL(url).searchParams.get(key));
    return Number.isInteger(n) && n >= 1 && n <= 60 ? n : undefined;
  } catch {
    return undefined;
  }
}

function toDiscView(data: unknown, fetchedAt: Date): DiscView | null {
  const d = data as { scores?: { disc?: { natural?: unknown; adapted?: unknown } }; graphs?: Record<string, unknown>; report_date?: string };
  const disc = d?.scores?.disc;
  if (!isDisc(disc?.natural) || !isDisc(disc?.adapted)) return null;
  return {
    natural: disc.natural,
    adapted: disc.adapted,
    graphs: {
      natural: trustedGraph(d.graphs?.disc_natural),
      adapted: trustedGraph(d.graphs?.disc_adapted),
      wheel: trustedGraph(d.graphs?.disc_wheel),
    },
    wheelPos: { natural: wheelPosition(d.graphs?.disc_wheel, "naturalpos"), adapted: wheelPosition(d.graphs?.disc_wheel, "adaptedpos") },
    reportDate: d.report_date ?? null,
    fetchedAt,
  };
}

export type ResultsOutcome =
  | { status: "ok"; disc: DiscView }
  | { status: "forbidden" }
  | { status: "not_linked" }
  | { status: "unavailable"; reason: string };

const loadRows = (linkId: string) => db.query.assessmentResults.findMany({ where: eq(assessmentResults.linkId, linkId) });
const isStale = (rows: { fetchedAt: Date }[]) =>
  rows.length === 0 || rows.some((r) => Date.now() - r.fetchedAt.getTime() > STALE_AFTER_MS);

// True when the viewer should be asked "Work or Personal": only if any of these people has BOTH report types
// (Oxygen Profile and Oxygen Profile - Standard Version). Everyone else has just one, so there is nothing to choose.
export async function needsContextChoice(viewerId: string, ownerIds: string[]): Promise<boolean> {
  for (const ownerId of ownerIds) {
    if (!(await canViewResults(viewerId, ownerId))) continue;
    const link = await db.query.assessmentLinks.findFirst({ where: eq(assessmentLinks.userId, ownerId) });
    if (!link) continue;
    let rows = await loadRows(link.id);
    if (isStale(rows)) {
      try {
        await refreshResults(ownerId);
        rows = await loadRows(link.id);
      } catch {
        // fall through with whatever is cached
      }
    }
    if (rows.some((r) => r.variant === "standard") && rows.some((r) => r.variant === "profile")) return true;
  }
  return false;
}

// Returns cached DISC results for `ownerId` if `viewerId` may see them, using the report that matches `context`
// (work = Oxygen Profile - Standard Version, personal = Oxygen Profile; either one if that is all they have).
// Refreshes from TTI when missing or older than 24h; falls back to stale cache if TTI fails.
export async function getDiscResults(viewerId: string, ownerId: string, context: ResultContext): Promise<ResultsOutcome> {
  if (!(await canViewResults(viewerId, ownerId))) return { status: "forbidden" };

  const link = await db.query.assessmentLinks.findFirst({ where: eq(assessmentLinks.userId, ownerId) });
  if (!link) return { status: "not_linked" };

  let rows = await loadRows(link.id);
  if (isStale(rows)) {
    try {
      await refreshResults(ownerId);
      rows = await loadRows(link.id);
    } catch (e) {
      // The provider's error text can name the vendor, so it is logged rather than shown to people.
      console.error("Assessment refresh failed:", (e as Error).message);
      if (rows.length === 0) return { status: "unavailable", reason: "Please try again later." };
    }
  }

  const cached = pickVariant(rows, context);
  const disc = cached ? toDiscView(cached.data, cached.fetchedAt) : null;
  return disc ? { status: "ok", disc } : { status: "unavailable", reason: "No DISC results in this report." };
}

// Written report for `ownerId`, if `viewerId` may see their results (themselves, or granted per user).
export async function getReportSections(viewerId: string, ownerId: string, context: ResultContext): Promise<TtiReportSection[] | null> {
  if (!(await canViewResults(viewerId, ownerId))) return null;
  const link = await db.query.assessmentLinks.findFirst({ where: eq(assessmentLinks.userId, ownerId) });
  if (!link) return null;

  const read = async () =>
    pickVariant(await loadRows(link.id), context)?.data as { report?: { sections?: TtiReportSection[] } } | undefined;

  let data = await read();
  if (!data?.report?.sections) {
    // Results cached before the narrative was stored: backfill once.
    try {
      await refreshResults(ownerId);
      data = await read();
    } catch {
      return null;
    }
  }
  const sections = data?.report?.sections;
  return Array.isArray(sections) ? sections : null;
}

export const getMyReportSections = (userId: string, context: ResultContext) => getReportSections(userId, userId, context);
