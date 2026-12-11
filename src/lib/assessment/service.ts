import { and, eq, notInArray } from "drizzle-orm";
import { db } from "@/lib/drizzle";
import { assessmentLinks, assessmentResults } from "@/db/schema";
import { tti } from "./tti-client";
import { REPORTVIEW_OXYGEN_PROFILE, REPORTVIEW_OXYGEN_STANDARD, type ResultContext, type TtiRespondent } from "./types";

export type LinkOutcome =
  | { status: "linked"; passwd: string }
  | { status: "none" }
  | { status: "ambiguous"; candidates: TtiRespondent[] };

async function saveLink(userId: string, passwd: string) {
  const taken = await db.query.assessmentLinks.findFirst({ where: eq(assessmentLinks.ttiExternalId, passwd) });
  if (taken && taken.userId !== userId) throw new Error("That OXYGEN by Stronger Families respondent is already linked to another user.");
  await db
    .insert(assessmentLinks)
    .values({ userId, ttiExternalId: passwd })
    .onConflictDoUpdate({ target: assessmentLinks.userId, set: { ttiExternalId: passwd } });
}

// Auto-link only when exactly one TTI respondent has this email. Never guesses.
export async function autoLinkByEmail(userId: string, email: string): Promise<LinkOutcome> {
  const wanted = email.trim().toLowerCase();
  const matches = (await tti.respondentsByEmail(wanted)).filter(
    (r) => r.email?.trim().toLowerCase() === wanted,
  );
  if (matches.length === 0) return { status: "none" };
  if (matches.length > 1) return { status: "ambiguous", candidates: matches };
  await saveLink(userId, matches[0].passwd);
  return { status: "linked", passwd: matches[0].passwd };
}

// Admin-chosen link. Confirms the respondent exists on TTI first.
export async function linkManually(userId: string, passwd: string) {
  const respondent = await tti.respondent(passwd.trim());
  await saveLink(userId, respondent.passwd);
  return respondent;
}

export async function unlink(userId: string) {
  await db.delete(assessmentLinks).where(eq(assessmentLinks.userId, userId));
}

// Fetches the respondent's latest reports from TTI and caches them, one row per report type:
// "standard" (Oxygen Profile - Standard Version), "profile" (Oxygen Profile) and, only when they have
// neither, "other" (their most recent report of any type).
export async function refreshResults(userId: string) {
  const link = await db.query.assessmentLinks.findFirst({ where: eq(assessmentLinks.userId, userId) });
  if (!link) throw new Error("User is not linked to an OXYGEN by Stronger Families respondent.");

  const respondent = await tti.respondent(link.ttiExternalId);
  const reports = await tti.reportsFor(link.ttiExternalId);

  const latestOf = (view: number) => reports.find((r) => Number(r.reportview?.id) === view)?.id;
  const chosen: { variant: string; reportId: number }[] = [];
  const standard = latestOf(REPORTVIEW_OXYGEN_STANDARD);
  const profile = latestOf(REPORTVIEW_OXYGEN_PROFILE);
  if (standard) chosen.push({ variant: "standard", reportId: standard });
  if (profile) chosen.push({ variant: "profile", reportId: profile });
  if (chosen.length === 0) {
    const any = reports[0]?.id ?? (typeof respondent.most_recent_report_id === "number" ? respondent.most_recent_report_id : null);
    if (any) chosen.push({ variant: "other", reportId: any });
  }
  if (chosen.length === 0) throw new Error("This respondent has no completed report yet.");

  for (const { variant, reportId } of chosen) {
    const summary = await tti.reportSummary(reportId);
    // The PDF URL is signed and expires, so it is not cached.
    const cacheable: Record<string, unknown> = { ...summary, reportId };
    delete cacheable.report_pdf_url;

    // The narrative report is best-effort: if it fails, the scores and graphs are still cached.
    // Only the section content is kept (not respondent names or other info fields).
    try {
      const full = await tti.fullReport(reportId);
      cacheable.report = { sections: full.report.sections };
    } catch {
      // leave `report` unset; the results page offers a refresh
    }

    await db
      .insert(assessmentResults)
      .values({ linkId: link.id, variant, data: cacheable, fetchedAt: new Date() })
      .onConflictDoUpdate({
        target: [assessmentResults.linkId, assessmentResults.variant],
        set: { data: cacheable, fetchedAt: new Date() },
      });
  }

  // Drop cached report types they no longer have.
  await db
    .delete(assessmentResults)
    .where(and(eq(assessmentResults.linkId, link.id), notInArray(assessmentResults.variant, chosen.map((c) => c.variant))));
}

// Which cached report to show: work uses the standard version, personal uses the Oxygen Profile.
// Someone with only one report type gets that one in both.
export function pickVariant<T extends { variant: string }>(rows: T[], context: ResultContext): T | undefined {
  const by = (v: string) => rows.find((r) => r.variant === v);
  const order = context === "work" ? ["standard", "profile", "other"] : ["profile", "standard", "other"];
  for (const v of order) {
    const hit = by(v);
    if (hit) return hit;
  }
  return undefined;
}
