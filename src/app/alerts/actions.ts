"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/current-user";
import { ALERTS_SEEN_COOKIE } from "@/lib/alerts";

export async function markAlertsSeen() {
  const me = await getCurrentUser();
  if (!me) return;
  (await cookies()).set(ALERTS_SEEN_COOKIE, `${me.id}:${new Date().toISOString()}`, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
  });
  revalidatePath("/", "layout");
}
