"use client";

import { useActionState, useState } from "react";
import { completeOnboarding, saveProfile, type ProfileState } from "./actions";

type Props = {
  profile: {
    displayName: string;
    photoUrl: string | null;
    bio: string | null;
    contactEmail: string | null;
    visibility: "private" | "group_members" | "public";
    affiliation: "military" | "first_responder" | "civilian" | null;
  };
  onboarding?: boolean;
};

const input =
  "w-full rounded border border-black/20 px-3 py-2 dark:border-white/30 dark:bg-transparent";

export function ProfileForm({ profile, onboarding = false }: Props) {
  const [state, action, pending] = useActionState<ProfileState, FormData>(
    onboarding ? completeOnboarding : saveProfile,
    null,
  );

  const [fileName, setFileName] = useState("");
  // Local preview of the picked photo, shown in the circle before anything is saved.
  const [preview, setPreview] = useState<string | null>(null);

  return (
    <form action={action} className="space-y-4">
      <div className="flex items-center gap-4">
        {preview || profile.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview ?? profile.photoUrl ?? ""} alt="" className="size-20 rounded-full object-cover" />
        ) : (
          <div className="size-20 rounded-full bg-black/10 dark:bg-white/20" />
        )}
        <div className="text-sm">
          <label className="inline-block cursor-pointer rounded bg-primary px-4 py-2 text-white hover:brightness-110 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent">
            Choose Profile Picture
            <input
              name="photo"
              type="file"
              accept="image/*"
              required={!profile.photoUrl}
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                setFileName(file?.name ?? "");
                setPreview((old) => {
                  if (old) URL.revokeObjectURL(old);
                  return file ? URL.createObjectURL(file) : null;
                });
              }}
            />
          </label>
          <p className="mt-1 opacity-70">{fileName || "Max 5 MB"}</p>
        </div>
      </div>

      <label className="block">
        <span className="text-sm">Display name</span>
        <input name="displayName" required defaultValue={profile.displayName} className={input} />
      </label>

      <label className="block">
        <span className="text-sm">Bio</span>
        <textarea name="bio" rows={4} required defaultValue={profile.bio ?? ""} className={input} />
      </label>

      <label className="block">
        <span className="text-sm">Contact email</span>
        <input name="contactEmail" type="email" required defaultValue={profile.contactEmail ?? ""} className={input} />
      </label>

      <label className="block">
        <span className="text-sm">I am</span>
        <select name="affiliation" required defaultValue={profile.affiliation ?? ""} className={input}>
          <option value="" disabled>
            Select…
          </option>
          <option value="military">Military</option>
          <option value="first_responder">First Responder</option>
          <option value="civilian">Civilian</option>
        </select>
      </label>

      <label className="block">
        <span className="text-sm">Who can see my profile</span>
        <select name="visibility" required defaultValue={profile.visibility} className={input}>
          <option value="private">Only me</option>
          <option value="group_members">Members of my groups</option>
          <option value="public">Everyone</option>
        </select>
      </label>

      <div className="flex items-center gap-3">
        <button
          disabled={pending}
          className="rounded bg-primary px-4 py-2 text-white hover:brightness-110 disabled:opacity-50"
        >
          {pending ? "Saving…" : onboarding ? "Finish setup" : "Save"}
        </button>
        {state && (
          <p role="status" className={state.ok ? "text-green-600" : "text-red-600"}>
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
