"use server";

import { clerkClient } from "@clerk/nextjs/server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/drizzle";
import { redirect } from "next/navigation";
import { getCurrentUser, getRealUser } from "@/lib/current-user";
import { profiles, resultAccessGrants, users } from "@/db/schema";

export type ProfileState = { ok: boolean; message: string } | null;

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const VISIBILITIES = ["private", "group_members", "public"] as const;

const clean = (v: FormDataEntryValue | null, max: number) => {
  const s = String(v ?? "").trim().slice(0, max);
  return s || null;
};

const AFFILIATIONS = ["military", "first_responder", "civilian"] as const;

// Validates the whole profile form (every field is required) and saves it. Returns an error message, or null on success.
async function applyProfile(
  user: { id: string; clerkUserId: string },
  formData: FormData,
  extra: { onboardedAt?: Date } = {},
): Promise<string | null> {
  const existing = await db.query.profiles.findFirst({ where: eq(profiles.userId, user.id) });

  const displayName = clean(formData.get("displayName"), 100);
  const bio = clean(formData.get("bio"), 1000);
  const contactEmail = clean(formData.get("contactEmail"), 200);
  // The onboarding form has no phone field; only require (and save) it when the form includes one.
  const hasPhoneField = formData.has("contactPhone");
  const contactPhone = clean(formData.get("contactPhone"), 50);
  const visibility = String(formData.get("visibility"));
  const affiliation = String(formData.get("affiliation"));

  if (!displayName) return "Display name is required.";
  if (!bio) return "Bio is required.";
  if (!contactEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) return "A valid contact email is required.";
  if (hasPhoneField && !contactPhone) return "Contact phone is required.";
  if (!VISIBILITIES.includes(visibility as (typeof VISIBILITIES)[number])) return "Choose who can see your profile.";
  if (!AFFILIATIONS.includes(affiliation as (typeof AFFILIATIONS)[number])) {
    return "Choose Military, First Responder or Civilian.";
  }

  const photo = formData.get("photo");
  const hasNewPhoto = photo instanceof File && photo.size > 0;
  if (!hasNewPhoto && !existing?.photoUrl) return "A profile photo is required.";

  let photoUrl: string | undefined;
  if (hasNewPhoto) {
    if (!photo.type.startsWith("image/")) return "Photo must be an image.";
    if (photo.size > MAX_PHOTO_BYTES) return "Photo must be under 5 MB.";
    try {
      const client = await clerkClient();
      const updated = await client.users.updateUserProfileImage(user.clerkUserId, { file: photo });
      photoUrl = updated.imageUrl;
    } catch (e) {
      return `Photo upload failed: ${(e as Error).message}`;
    }
  }

  await db
    .update(profiles)
    .set({
      displayName,
      bio,
      contactEmail,
      ...(hasPhoneField ? { contactPhone } : {}),
      visibility: visibility as (typeof VISIBILITIES)[number],
      affiliation: affiliation as (typeof AFFILIATIONS)[number],
      updatedAt: new Date(),
      ...(photoUrl ? { photoUrl } : {}),
      ...extra,
    })
    .where(eq(profiles.userId, user.id));
  return null;
}

export async function saveProfile(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Not signed in." };

  const error = await applyProfile(user, formData);
  if (error) return { ok: false, message: error };

  revalidatePath("/profile");
  return { ok: true, message: "Profile saved." };
}

// First-login onboarding: same form, then the account is marked as onboarded.
export async function completeOnboarding(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const user = await getRealUser();
  if (!user) return { ok: false, message: "Not signed in." };

  const error = await applyProfile(user, formData, { onboardedAt: new Date() });
  if (error) return { ok: false, message: error };

  redirect("/landing");
}

// ---- Per-user consent for assessment results ----

export type ShareState = { ok: boolean; message: string } | null;

export async function grantAccess(_prev: ShareState, formData: FormData): Promise<ShareState> {
  const me = await getCurrentUser();
  if (!me) return { ok: false, message: "Not signed in." };

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email) return { ok: false, message: "Enter an email address." };

  const target = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (!target || target.status !== "active") return { ok: false, message: "No active account with that email." };
  if (target.id === me.id) return { ok: false, message: "You can already see your own results." };

  await db.insert(resultAccessGrants).values({ ownerId: me.id, viewerId: target.id }).onConflictDoNothing();
  revalidatePath("/profile");
  return { ok: true, message: `${email} can now see your results.` };
}

export async function revokeAccess(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) return;
  // Scoped to the caller's own grants: you can only revoke access to your own results.
  await db
    .delete(resultAccessGrants)
    .where(and(eq(resultAccessGrants.id, String(formData.get("grantId"))), eq(resultAccessGrants.ownerId, me.id)));
  revalidatePath("/profile");
}
