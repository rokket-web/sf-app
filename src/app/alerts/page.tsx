import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import { getAlerts } from "@/lib/alerts";
import { respondToInvitation } from "../groups/actions";
import { dismissNotice, markAlertsSeen, openAlert } from "./actions";

const when = (d: Date) => d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

export default async function AlertsPage() {
  const me = await getCurrentUser();
  if (!me) redirect("/sign-in");

  const { invites, shares, added, notices, count } = await getAlerts(me);
  const informational = shares.length + added.length + notices.length;

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 space-y-8 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Alerts</h1>
        {informational > 0 && (
          <form action={markAlertsSeen}>
            <button className="rounded border border-black/20 px-3 py-1 text-sm dark:border-white/30">Mark all as seen</button>
          </form>
        )}
      </div>

      {count === 0 && <p className="opacity-70">You&apos;re all caught up. No new alerts.</p>}

      {invites.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-medium">Group invitations</h2>
          <ul className="divide-y divide-black/10 dark:divide-white/20">
            {invites.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span>
                  <strong>{i.group.name}</strong>{" "}
                  <span className="text-sm opacity-70">
                    ({i.group.type}) · invited by {i.invitedBy.profile?.displayName ?? i.invitedBy.email} · {when(i.createdAt)}
                  </span>
                </span>
                <form action={respondToInvitation} className="flex gap-2">
                  <input type="hidden" name="invitationId" value={i.id} />
                  <button name="decision" value="accept" className="rounded bg-primary px-3 py-1 text-sm text-white hover:brightness-110">
                    Accept
                  </button>
                  <button name="decision" value="decline" className="rounded border border-black/20 px-3 py-1 text-sm dark:border-white/30">
                    Decline
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}

      {notices.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-medium">Notices</h2>
          <ul className="divide-y divide-black/10 dark:divide-white/20">
            {notices.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span>
                  {n.message} <span className="text-sm opacity-70">· {when(n.createdAt)}</span>
                </span>
                <form action={dismissNotice}>
                  <input type="hidden" name="id" value={n.id} />
                  <button className="rounded border border-black/20 px-3 py-1 text-sm dark:border-white/30">Dismiss</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}

      {shares.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-medium">Assessments shared with you</h2>
          <ul className="divide-y divide-black/10 dark:divide-white/20">
            {shares.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span>
                  <strong>{s.owner.profile?.displayName ?? s.owner.email}</strong> shared their assessment with you{" "}
                  <span className="text-sm opacity-70">· {when(s.grantedAt)}</span>
                </span>
                <form action={openAlert}>
                  <input type="hidden" name="kind" value="share" />
                  <input type="hidden" name="id" value={s.id} />
                  <button className="rounded bg-primary px-3 py-1 text-sm text-white hover:brightness-110">View Assessment</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}

      {added.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-medium">Added to groups</h2>
          <ul className="divide-y divide-black/10 dark:divide-white/20">
            {added.map((a) => (
              <li key={a.groupId} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span>
                  You were added to <strong>{a.group.name}</strong> <span className="text-sm opacity-70">· {when(a.joinedAt)}</span>
                </span>
                <form action={openAlert}>
                  <input type="hidden" name="kind" value="group" />
                  <input type="hidden" name="id" value={a.groupId} />
                  <button className="rounded bg-primary px-3 py-1 text-sm text-white hover:brightness-110">Open group</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
