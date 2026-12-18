"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/drizzle";
import { notifications, resultAccessGrants } from "@/db/schema";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/current-user";
import { ALERTS_DISMISSED_COOKIE, ALERTS_SEEN_COOKIE, dismissedKeys } from "@/lib/alerts";

export async function markAlertsSeen() {
  const me = await getCurrentUser();
  if (!me) return;
  (await cookies()).set(ALERTS_SEEN_COOKIE, `${me.id}:${new Date().toISOString()}`, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
  });
  await db
    .update(notifications)
    .set({ dismissedAt: new Date() })
    .where(and(eq(notifications.userId, me.id), isNull(notifications.dismissedAt)));
  revalidatePath("/", "layout");
}

export async function dismissNotice(fd: FormData) {
  const me = await getCurrentUser();
  if (!me) return;
  const id = String(fd.get("id"));
  if (!UUID.test(id)) return;
  await db
    .update(notifications)
    .set({ dismissedAt: new Date() })
    .where(and(eq(notifications.id, id), eq(notifications.userId, me.id)));
  revalidatePath("/", "layout");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Clicking an alert's action marks just that alert as handled (so the badge drops, and clears after the last one), then goes there.
export async function openAlert(fd: FormData) {
  const me = await getCurrentUser();
  if (!me) return;
  const kind = String(fd.get("kind"));
  const id = String(fd.get("id"));
  if (!UUID.test(id)) return;

  let href: string;
  if (kind === "share") {
    const grant = await db.query.resultAccessGrants.findFirst({
      where: and(eq(resultAccessGrants.id, id), eq(resultAccessGrants.viewerId, me.id)),
    });
    if (!grant) return;
    href = `/assessment/${grant.ownerId}`;
  } else if (kind === "group") {
    href = `/groups/${id}`;
  } else return;

  const key = `${kind === "share" ? "s" : "g"}:${id}`;
  const keys = [...new Set([...(await dismissedKeys(me.id)), key])].slice(-40); // keep the cookie small
  (await cookies()).set(ALERTS_DISMISSED_COOKIE, `${me.id}:${keys.join(",")}`, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
  });
  revalidatePath("/", "layout");
  redirect(href);
}
