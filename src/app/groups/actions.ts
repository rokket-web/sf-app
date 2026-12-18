"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/drizzle";
import { getCurrentUser } from "@/lib/current-user";
import { getMembership, requireManager, requireOwner } from "@/lib/groups";
import { groupMembers, groups, invitations, notifications, resultAccessGrants, users } from "@/db/schema";

export type GroupState = { ok: boolean; message: string } | null;

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export async function createGroup(_prev: GroupState, fd: FormData): Promise<GroupState> {
  const me = await getCurrentUser();
  if (!me) return { ok: false, message: "Not signed in." };

  const name = str(fd, "name").slice(0, 80);
  const type = str(fd, "type");
  if (!name) return { ok: false, message: "Group name is required." };
  if (type !== "work" && type !== "personal") return { ok: false, message: "Choose a group type." };

  const [group] = await db.insert(groups).values({ name, type, ownerId: me.id }).returning();
  await db.insert(groupMembers).values({ groupId: group.id, userId: me.id, role: "owner" });
  redirect(`/groups/${group.id}`);
}

export async function updateGroup(_prev: GroupState, fd: FormData): Promise<GroupState> {
  const me = await getCurrentUser();
  if (!me) return { ok: false, message: "Not signed in." };
  const groupId = str(fd, "groupId");
  try {
    await requireManager(groupId, me);
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }

  const name = str(fd, "name").slice(0, 80);
  const type = str(fd, "type");
  if (!name) return { ok: false, message: "Group name is required." };
  if (type !== "work" && type !== "personal") return { ok: false, message: "Choose a group type." };

  await db.update(groups).set({ name, type }).where(eq(groups.id, groupId));
  revalidatePath(`/groups/${groupId}`);
  revalidatePath("/groups");
  return { ok: true, message: "Group updated." };
}

export async function inviteMember(_prev: GroupState, fd: FormData): Promise<GroupState> {
  const me = await getCurrentUser();
  if (!me) return { ok: false, message: "Not signed in." };
  const groupId = str(fd, "groupId");

  try {
    await requireManager(groupId, me);
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }

  const email = str(fd, "email").toLowerCase();
  if (!email) return { ok: false, message: "Enter an email address." };

  // The app is invite-only, so group invites go to people who already have an account.
  const target = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (!target || target.status !== "active") {
    return { ok: false, message: "No active account with that email. Ask an admin to invite them to the app first." };
  }
  if (await getMembership(groupId, target.id)) return { ok: false, message: "They are already in this group." };

  const pending = await db.query.invitations.findFirst({
    where: and(eq(invitations.groupId, groupId), eq(invitations.inviteeEmail, email), eq(invitations.status, "pending")),
  });
  if (pending) return { ok: false, message: "An invitation is already pending for them." };

  await db.insert(invitations).values({ groupId, invitedByUserId: me.id, inviteeEmail: email });
  revalidatePath(`/groups/${groupId}`);
  return { ok: true, message: `Invitation sent to ${email}.` };
}

export async function respondToInvitation(fd: FormData) {
  const me = await getCurrentUser();
  if (!me) return;

  const invite = await db.query.invitations.findFirst({ where: eq(invitations.id, str(fd, "invitationId")) });
  // Only the person the invitation was sent to can answer it, and only once.
  if (!invite || invite.status !== "pending" || invite.inviteeEmail !== me.email.toLowerCase()) return;

  const accept = str(fd, "decision") === "accept";
  if (accept) {
    await db.insert(groupMembers).values({ groupId: invite.groupId, userId: me.id }).onConflictDoNothing();
  }
  await db
    .update(invitations)
    .set({ status: accept ? "accepted" : "declined", respondedAt: new Date() })
    .where(eq(invitations.id, invite.id));

  revalidatePath("/groups");
  revalidatePath("/", "layout"); // refreshes the alert badge in the nav
  if (accept) redirect(`/groups/${invite.groupId}`);
}

export async function cancelInvitation(fd: FormData) {
  const me = await getCurrentUser();
  if (!me) return;
  const invite = await db.query.invitations.findFirst({ where: eq(invitations.id, str(fd, "invitationId")) });
  if (!invite) return;
  await requireManager(invite.groupId, me);
  await db.delete(invitations).where(eq(invitations.id, invite.id));
  revalidatePath(`/groups/${invite.groupId}`);
}

export async function removeMember(fd: FormData) {
  const me = await getCurrentUser();
  if (!me) return;
  const groupId = str(fd, "groupId");
  const userId = str(fd, "userId");
  await requireManager(groupId, me);
  const target = await getMembership(groupId, userId);
  if (!target || target.role === "owner") return; // the owner can't be removed; delete the group instead
  const group = await db.query.groups.findFirst({ where: eq(groups.id, groupId) });
  await db.transaction(async (tx) => {
    await tx.delete(groupMembers).where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)));
    // The membership is gone, so the notice is stored on its own (same as for a deleted group).
    await tx.insert(notifications).values({
      userId,
      kind: "group_removed",
      message: `You were removed from the group "${group?.name ?? "a group"}".`,
    });
  });
  revalidatePath(`/groups/${groupId}`);
  revalidatePath("/", "layout");
}

export async function leaveGroup(fd: FormData) {
  const me = await getCurrentUser();
  if (!me) return;
  const groupId = str(fd, "groupId");
  const m = await getMembership(groupId, me.id);
  if (!m || m.role === "owner") return;
  await db.delete(groupMembers).where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, me.id)));
  redirect("/groups");
}

// Only the group's owner can delete it (not other members, and not admins who aren't the owner).
export async function deleteGroup(fd: FormData) {
  const me = await getCurrentUser();
  if (!me) return;
  const groupId = str(fd, "groupId");
  await requireOwner(groupId, me.id);

  const group = await db.query.groups.findFirst({
    where: eq(groups.id, groupId),
    with: { members: true, owner: { with: { profile: true } } },
  });
  if (group) {
    // Tell every other member. The group (and its member rows) is about to disappear, so the notice has to be stored separately.
    const by = group.owner.profile?.displayName ?? group.owner.email;
    const recipients = group.members.filter((m) => m.userId !== me.id);
    await db.transaction(async (tx) => {
      if (recipients.length) {
        await tx.insert(notifications).values(
          recipients.map((m) => ({
            userId: m.userId,
            kind: "group_deleted",
            message: `${by} deleted the group "${group.name}".`,
          })),
        );
      }
      await tx.delete(groups).where(eq(groups.id, groupId));
    });
  }
  revalidatePath("/", "layout");
  redirect("/groups");
}

// The current owner hands the group to another member and becomes a regular member.
export async function transferOwnership(fd: FormData) {
  const me = await getCurrentUser();
  if (!me) return;
  const groupId = str(fd, "groupId");
  const newOwnerId = str(fd, "userId");
  await requireOwner(groupId, me.id);
  if (newOwnerId === me.id) return;

  const [target, group] = await Promise.all([
    getMembership(groupId, newOwnerId),
    db.query.groups.findFirst({ where: eq(groups.id, groupId) }),
  ]);
  if (!target || !group) return; // the new owner must already be a member

  await db.transaction(async (tx) => {
    await tx.update(groups).set({ ownerId: newOwnerId }).where(eq(groups.id, groupId));
    await tx
      .update(groupMembers)
      .set({ role: "member" })
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, me.id)));
    await tx
      .update(groupMembers)
      .set({ role: "owner" })
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, newOwnerId)));
    await tx.insert(notifications).values({
      userId: newOwnerId,
      kind: "group_owner",
      message: `You are now the owner of the group "${group.name}".`,
    });
  });
  revalidatePath(`/groups/${groupId}`);
  revalidatePath("/groups");
  revalidatePath("/", "layout");
}

// Admin-only: put an existing user straight into a group, no invitation needed.
export async function addExistingUser(_prev: GroupState, fd: FormData): Promise<GroupState> {
  const me = await getCurrentUser();
  if (!me?.isAdmin) return { ok: false, message: "Only admins can add members directly." };

  const groupId = str(fd, "groupId");
  const userId = str(fd, "userId");
  if (!userId) return { ok: false, message: "Choose a user." };

  const [group, target] = await Promise.all([
    db.query.groups.findFirst({ where: eq(groups.id, groupId) }),
    db.query.users.findFirst({ where: eq(users.id, userId), with: { profile: true } }),
  ]);
  if (!group) return { ok: false, message: "Group not found." };
  if (!target || target.status !== "active") return { ok: false, message: "That user isn't active." };
  if (await getMembership(groupId, userId)) return { ok: false, message: "They are already in this group." };

  await db.insert(groupMembers).values({ groupId, userId });
  // Any pending invitation for the same person is now moot.
  await db
    .update(invitations)
    .set({ status: "accepted", respondedAt: new Date() })
    .where(
      and(eq(invitations.groupId, groupId), eq(invitations.inviteeEmail, target.email.toLowerCase()), eq(invitations.status, "pending")),
    );

  revalidatePath(`/groups/${groupId}`);
  return { ok: true, message: `${target.profile?.displayName ?? target.email} added to ${group.name}.` };
}

// ---- Sharing your assessment with a fellow group member ----

// Grants that member view access to your assessment and comparison. Access is per person
// (result_access_grants), not per group, so it stays if either of you leaves the group.
export async function shareWithMember(fd: FormData) {
  const me = await getCurrentUser();
  if (!me) return;
  const groupId = str(fd, "groupId");
  const userId = str(fd, "userId");
  if (!userId || userId === me.id) return;

  // You can only share from inside a group you both belong to.
  const [mine, theirs] = await Promise.all([getMembership(groupId, me.id), getMembership(groupId, userId)]);
  if (!mine || !theirs) return;

  await db.insert(resultAccessGrants).values({ ownerId: me.id, viewerId: userId }).onConflictDoNothing();
  revalidatePath(`/groups/${groupId}`);
  revalidatePath("/profile");
}

export async function stopSharingWithMember(fd: FormData) {
  const me = await getCurrentUser();
  if (!me) return;
  const groupId = str(fd, "groupId");
  // Scoped to your own grants: you can only withdraw access to your own assessment.
  await db
    .delete(resultAccessGrants)
    .where(and(eq(resultAccessGrants.ownerId, me.id), eq(resultAccessGrants.viewerId, str(fd, "userId"))));
  revalidatePath(`/groups/${groupId}`);
  revalidatePath("/profile");
}
