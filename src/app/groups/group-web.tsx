export type WebMember = { id: string; firstName: string; photoUrl: string | null; isMe: boolean };

// Members arranged in a ring around the group, each joined to the centre by a line: a "web" of profile pictures.
export function GroupWeb({ groupName, members }: { groupName: string; members: WebMember[] }) {
  if (members.length === 0) return <p className="text-sm opacity-70">No members yet.</p>;

  const n = members.length;
  // Small groups get larger pictures; the ring radius leaves room for the picture and name at the edge.
  const size = n <= 6 ? 72 : n <= 12 ? 60 : 48; // px
  const points = members.map((m, i) => {
    const angle = (2 * Math.PI * i) / n - Math.PI / 2;
    return { m, x: 50 + 38 * Math.cos(angle), y: 50 + 38 * Math.sin(angle) };
  });

  return (
    <div className="relative mx-auto aspect-square w-full max-w-xl" role="list" aria-label="Group members">
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden="true">
        <circle cx="50" cy="50" r="38" fill="none" stroke="var(--accent)" strokeOpacity="0.35" strokeWidth="0.3" />
        {points.map(({ m, x, y }) => (
          <line key={m.id} x1="50" y1="50" x2={x} y2={y} stroke="var(--accent)" strokeOpacity="0.5" strokeWidth="0.3" />
        ))}
      </svg>

      <div className="absolute left-1/2 top-1/2 flex size-20 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-primary p-2 text-center text-xs font-semibold leading-tight text-white">
        <span className="line-clamp-3">{groupName}</span>
      </div>

      {points.map(({ m, x, y }) => (
        <div
          key={m.id}
          role="listitem"
          className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
          style={{ left: `${x}%`, top: `${y}%` }}
        >
          {m.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={m.photoUrl}
              alt=""
              style={{ width: size, height: size }}
              className="rounded-full border-2 border-white object-cover shadow"
            />
          ) : (
            <div
              style={{ width: size, height: size }}
              className="flex items-center justify-center rounded-full border-2 border-white bg-primary-tint text-lg font-semibold text-primary shadow"
            >
              {m.firstName.charAt(0).toUpperCase()}
            </div>
          )}
          <span className="max-w-24 truncate rounded bg-background/80 px-1 text-sm font-medium">{m.firstName}</span>
        </div>
      ))}
    </div>
  );
}
