import { eq } from "drizzle-orm";
import { db } from "@/lib/drizzle";
import { getCurrentUser } from "@/lib/current-user";
import { assessmentLinks } from "@/db/schema";
import { tti } from "@/lib/assessment/tti-client";
import { REPORTVIEW_OXYGEN_PROFILE, REPORTVIEW_OXYGEN_STANDARD, parseContext } from "@/lib/assessment/types";

// Redirects to a fresh TTI PDF link for the signed-in user's own report.
// The PDF URL is signed and short-lived, so it is fetched on demand rather than cached.
export async function GET(req: Request) {
  const me = await getCurrentUser();
  if (!me) return new Response("Unauthorized", { status: 401 });

  const context = parseContext(new URL(req.url).searchParams.get("context"));
  if (!context) return new Response("Choose Work or Personal.", { status: 400 });

  const link = await db.query.assessmentLinks.findFirst({ where: eq(assessmentLinks.userId, me.id) });
  if (!link) return new Response("No assessment linked.", { status: 404 });

  try {
    // Work = Oxygen Profile - Standard Version, personal = Oxygen Profile; whichever exists if they only have one.
    const reports = await tti.reportsFor(link.ttiExternalId);
    const [first, second] =
      context === "work"
        ? [REPORTVIEW_OXYGEN_STANDARD, REPORTVIEW_OXYGEN_PROFILE]
        : [REPORTVIEW_OXYGEN_PROFILE, REPORTVIEW_OXYGEN_STANDARD];
    const report =
      reports.find((r) => Number(r.reportview?.id) === first) ??
      reports.find((r) => Number(r.reportview?.id) === second) ??
      reports[0];
    if (!report) return new Response("No report yet.", { status: 404 });
    const summary = await tti.reportSummary(report.id);
    const pdf = new URL(summary.report_pdf_url ?? "");
    const allowed = new URL(process.env.TTI_API_BASE ?? "https://api.ttiadmin.com").origin;
    if (pdf.origin !== allowed) return new Response("Report unavailable.", { status: 502 });
    return Response.redirect(pdf.toString(), 302);
  } catch {
    return new Response("Report unavailable right now.", { status: 502 });
  }
}
