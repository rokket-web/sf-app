import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/lib/drizzle";
import { getCurrentUser } from "@/lib/current-user";
import { getDiscResults, getReportSections } from "@/lib/assessment/access";
import { profiles } from "@/db/schema";
import { getMembership } from "@/lib/groups";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
import { Brief } from "../brief";
import { ChooseContext } from "@/components/choose-context";
import { parseContext } from "@/lib/assessment/types";
import { groups } from "@/db/schema";
import { DiscCompare } from "../disc-compare";

export default async function ComparePage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<{ from?: string; context?: string }>;
}) {
  const { userId } = await params;
  const { from, context: rawContext } = await searchParams;
  const me = await getCurrentUser();
  if (!me) redirect("/sign-in");
  if (userId === me.id) redirect("/compare");

  // Opened from a group's compass: offer a way back to that group. Only trusted if the viewer can open that group
  // and the person being compared is in it; otherwise fall back to the normal breadcrumb.
  let backGroupId: string | null = null;
  if (from && UUID.test(from)) {
    const [mineIn, theirsIn] = await Promise.all([getMembership(from, me.id), getMembership(from, userId)]);
    if ((mineIn || me.isAdmin) && theirsIn) backGroupId = from;
  }

  // Work or personal: chosen by the viewer, or taken from the group they came from.
  let context = parseContext(rawContext);
  if (!context && backGroupId) {
    context = (await db.query.groups.findFirst({ where: eq(groups.id, backGroupId) }))?.type ?? null;
  }
  if (!context) return <ChooseContext title="View comparison" hidden={{ from }} />;

  const [theirs, mine, themSections] = await Promise.all([
    getDiscResults(me.id, userId, context),
    getDiscResults(me.id, me.id, context),
    getReportSections(me.id, userId, context),
  ]);

  // Same response for "no such user" and "not shared with you", so existence isn't revealed.
  if (theirs.status === "forbidden") notFound();

  const [profile, myProfile] = await Promise.all([
    db.query.profiles.findFirst({ where: eq(profiles.userId, userId) }),
    db.query.profiles.findFirst({ where: eq(profiles.userId, me.id) }),
  ]);
  // Their photo is shown on the compass only if their profile isn't private.
  const themPhoto = profile && profile.visibility !== "private" ? profile.photoUrl : null;
  const name = profile?.displayName ?? "Them";

  // The brief has its own header, so the page title only shows when there is no brief.
  const showTitle = theirs.status !== "ok" || mine.status !== "ok";

  let body;
  if (theirs.status !== "ok") {
    body = (
      <p className="px-4 sm:px-0">
        {theirs.status === "not_linked"
          ? `${name} doesn't have assessment results linked yet.`
          : `${name}'s results aren't available right now. ${theirs.reason}`}
      </p>
    );
  } else if (mine.status !== "ok") {
    body = (
      <p className="px-4 sm:px-0">
        {mine.status === "not_linked"
          ? "Your own assessment results aren't linked yet. Ask an admin to link your assessment."
          : `Your results aren't available right now. ${mine.status === "unavailable" ? mine.reason : ""}`}
      </p>
    );
  } else {
    const you = { name: "You", disc: mine.disc, photoUrl: myProfile?.photoUrl };
    const them = { name, disc: theirs.disc, photoUrl: themPhoto };
    body = (
      <>
        <Brief you={you} them={them} themSections={themSections} />
        <details className="group mx-4 mt-2 rounded-2xl border border-black/10 sm:mx-auto sm:w-full dark:border-white/20">
          <summary className="flex min-h-12 cursor-pointer items-center justify-between px-4 text-[15px] font-semibold">
            Full comparison
            <span aria-hidden className="transition-transform group-open:rotate-180">
              ▾
            </span>
          </summary>
          <div className="space-y-6 border-t border-black/10 p-4 dark:border-white/20">
            <DiscCompare you={you} them={them} />
          </div>
        </details>
      </>
    );
  }

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 space-y-4 pb-8 sm:space-y-6 sm:p-6">
      <div className="px-4 pt-1 sm:px-0 sm:pt-0">
        <Link
          href={backGroupId ? `/groups/${backGroupId}` : "/compare"}
          className="-ml-2 inline-flex min-h-11 items-center px-2 text-sm underline"
        >
          {backGroupId ? "← Back to my group" : "← All comparisons"}
        </Link>
        <h1 className={showTitle ? "text-2xl font-semibold" : "sr-only"}>You &amp; {name}</h1>
        {showTitle && theirs.status === "ok" && (
          <p className="text-sm opacity-70">
            {name}&apos;s results last updated <span className="data">{theirs.disc.fetchedAt.toLocaleDateString()}</span>.
          </p>
        )}
      </div>
      {body}
    </main>
  );
}
