import { cookies } from "next/headers";
import { and, desc, eq, gt, isNull, ne } from "drizzle-orm";
import { db } from "./drizzle";
import { groupMembers, invitations, notifications, resultAccessGrants } from "@/db/schema";

export const ALERTS_SEEN_COOKIE = "sf_alerts_seen";
export const ALERTS_DISMISSED_COOKIE = "sf_alerts_dismissed";
const DEFAULT_WINDOW_MS = 7 * 24 * 3600 * 1000;

// "Seen" is remembered per browser in a cookie (`<userId>:<iso time>`), so no database change is needed.
// With no cookie yet, only the last 7 days of activity count as new.
async function seenSince(userId: string): Promise<Date> {
  const raw = (await cookies()).get(ALERTS_SEEN_COOKIE)?.value ?? "";
  const [id, iso] = [raw.slice(0, 36), raw.slice(37)];
  const t = id === userId ? new Date(iso) : null;
  return t && !Number.isNaN(t.getTime()) ? t : new Date(Date.now() - DEFAULT_WINDOW_MS);
}

// Alerts the user acted on individually (clicked through), as `<userId>:<key>,<key>…`.
export async function dismissedKeys(userId: string): Promise<string[]> {
  const raw = (await cookies()).get(ALERTS_DISMISSED_COOKIE)?.value ?? "";
  return raw.slice(0, 36) === userId ? raw.slice(37).split(",").filter(Boolean) : [];
}

// Everything that needs the user's attention: open invitations (until answered), plus
// assessments shared with them and groups they were added to since they last marked alerts seen.
export async function getAlerts(user: { id: string; email: string }) {
  const since = await seenSince(user.id);
  const email = user.email.toLowerCase();

  const [invites, shares, joins, accepted, notices] = await Promise.all([
    db.query.invitations.findMany({
      where: and(eq(invitations.inviteeEmail, email), eq(invitations.status, "pending")),
      with: { group: true, invitedBy: { with: { profile: true } } },
      orderBy: desc(invitations.createdAt),
    }),
    db.query.resultAccessGrants.findMany({
      where: and(eq(resultAccessGrants.viewerId, user.id), gt(resultAccessGrants.grantedAt, since)),
      with: { owner: { with: { profile: true } } },
      orderBy: desc(resultAccessGrants.grantedAt),
    }),
    db.query.groupMembers.findMany({
      where: and(eq(groupMembers.userId, user.id), eq(groupMembers.role, "member"), gt(groupMembers.joinedAt, since)),
      with: { group: true },
      orderBy: desc(groupMembers.joinedAt),
    }),
    db.query.invitations.findMany({
      where: and(eq(invitations.inviteeEmail, email), ne(invitations.status, "pending")),
      columns: { groupId: true },
    }),
    db.query.notifications.findMany({
      where: and(eq(notifications.userId, user.id), isNull(notifications.dismissedAt)),
      orderBy: desc(notifications.createdAt),
    }),
  ]);

  // Joining by accepting an invitation was the user's own action, so it isn't an alert.
  const answered = new Set(accepted.map((i) => i.groupId));
  const done = new Set(await dismissedKeys(user.id));
  const added = joins.filter((j) => !answered.has(j.groupId) && !done.has(`g:${j.groupId}`));
  const sharesLeft = shares.filter((s) => !done.has(`s:${s.id}`));

  return {
    invites,
    shares: sharesLeft,
    added,
    notices,
    count: invites.length + sharesLeft.length + added.length + notices.length,
  };
}
