import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/lib/drizzle";
import { getRealUser } from "@/lib/current-user";
import { profiles } from "@/db/schema";
import { ProfileForm } from "../profile/profile-form";

// First sign-in for accounts that were invited or added by an admin. Every field is required.
export default async function OnboardingPage() {
  const user = await getRealUser();
  if (!user) redirect("/sign-in");

  const profile = await db.query.profiles.findFirst({ where: eq(profiles.userId, user.id) });
  if (!profile) redirect("/sign-in");
  if (profile.onboardedAt) redirect("/landing");

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 space-y-6 p-6">
      <h1 className="text-2xl font-semibold">Welcome! Let&apos;s finish your profile</h1>
      <p className="text-sm opacity-70">
        Signed in as {user.email}. Please complete every field below to get started.
      </p>
      <ProfileForm
        onboarding
        profile={{ ...profile, contactEmail: profile.contactEmail ?? user.email }}
      />
    </main>
  );
}
