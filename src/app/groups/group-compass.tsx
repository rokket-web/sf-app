import Link from "next/link";
import { SECTORS, type Axes } from "@/lib/brief/style";
import { CompassBoard, CompassMarker, MARKER_R, placeOnRing } from "../compare/compass-marker";

export type CompassMember = {
  id: string;
  name: string;
  isMe: boolean;
  axes: Axes;
  sector: (typeof SECTORS)[number] | "Balanced";
  photoUrl?: string | null;
};

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

export function GroupCompass({ groupId, groupType, members, notShared }: { groupId: string; groupType: "work" | "personal"; members: CompassMember[]; notShared: string[] }) {
  const dots = placeOnRing(members).map(({ item, x, y }) => ({ m: item, x, y }));
  const hrefFor = (m: CompassMember) => (m.isMe ? `/results?context=${groupType}` : `/compare/${m.id}?from=${groupId}`);

  return (
    <div className="space-y-4">
      {members.length === 0 ? (
        <p className="text-sm opacity-70">
          No one in this group has shared their assessment with you yet. Open the Manage Users tab to see who can share.
        </p>
      ) : (
        <CompassBoard label="Group compass. Select a person to compare with them.">
          {dots.map(({ m, x, y }) => (
            <Link key={m.id} href={hrefFor(m)} aria-label={m.isMe ? "You: view my results" : `Compare with ${m.name}`}>
              <title>{m.isMe ? `${m.name} (you)` : `Compare with ${m.name}`}</title>
              {/* larger invisible target for touch */}
              <circle cx={x} cy={y} r={MARKER_R + 8} fill="transparent" />
              <CompassMarker
                id={m.id}
                x={x}
                y={y}
                color={m.isMe ? "var(--you)" : "var(--them)"}
                photoUrl={m.photoUrl}
                initials={initials(m.name)}
              />
            </Link>
          ))}
        </CompassBoard>
      )}

      {members.length > 0 && (
        <ul className="flex flex-wrap justify-center gap-2">
          {members.map((m) => (
            <li key={m.id}>
              <Link
                href={hrefFor(m)}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-primary/30 px-3 text-sm no-underline hover:bg-primary-tint"
              >
                <span className="size-2.5 rounded-full" style={{ background: m.isMe ? "var(--you)" : "var(--them)" }} />
                {m.isMe ? "You" : m.name}
                <span className="opacity-60">{m.sector}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {notShared.length > 0 && (
        <p className="text-center text-sm opacity-70">Not shown (hasn&apos;t shared with you): {notShared.join(", ")}</p>
      )}
    </div>
  );
}
