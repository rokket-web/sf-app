import { SECTORS, type Axes } from "@/lib/brief/style";

// The OXYGEN compass picture (public/report/compass/base-figures-color.png, 588 x 600) is the board people are plotted on.
// It is the report's compass with the centre (the compass points) greyed, no point highlighted, and the eight
// surrounding figures in colour.
export const BOARD_W = 588;
export const BOARD_H = 600;
export const CX = 294; // centre of the compass disc in the picture
export const CY = 300;
export const R = 120; // radius of the disc
export const RING_R = R / 2; // people are plotted on the ring half way from the centre to the edge
export const MARKER_R = 18;

// The greyed compass picture. Children (people markers) are drawn on top, in colour.
export function CompassBoard({
  children,
  label,
  className = "mx-auto w-full max-w-[460px]",
}: {
  children?: React.ReactNode;
  label: string;
  className?: string;
}) {
  return (
    <svg viewBox={`0 0 ${BOARD_W} ${BOARD_H}`} className={className} role="group" aria-label={label}>
      <image href="/report/compass/base-figures-color.png" x="0" y="0" width={BOARD_W} height={BOARD_H} />
      {children}
    </svg>
  );
}

type Plotted = { sector: (typeof SECTORS)[number] | "Balanced"; axes: Axes };

// Direction (degrees clockwise from "up") that the person's style points in, kept within their compass sector.
function bearingOf({ sector, axes }: Plotted) {
  const raw = ((Math.atan2(axes.x, axes.y) * 180) / Math.PI + 360) % 360;
  const idx = sector === "Balanced" ? -1 : SECTORS.indexOf(sector);
  if (idx < 0) return raw;
  const centre = idx * 45;
  const off = ((raw - centre + 540) % 360) - 180;
  return centre + Math.max(-18, Math.min(18, off));
}

// Puts everyone on the half-way ring. Markers that would overlap are slid apart along the ring.
export function placeOnRing<T extends Plotted>(items: T[]): { item: T; x: number; y: number }[] {
  const bearings = items.map(bearingOf);
  const minGapDeg = (((2 * MARKER_R + 4) / RING_R) * 180) / Math.PI;
  for (let pass = 0; pass < 60; pass++) {
    let moved = false;
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const diff = ((bearings[j] - bearings[i] + 540) % 360) - 180; // signed shortest angle i -> j
        if (Math.abs(diff) < minGapDeg) {
          const push = (minGapDeg - Math.abs(diff)) / 2;
          const dir = diff >= 0 ? 1 : -1; // exact ties: j goes clockwise
          bearings[i] -= dir * push;
          bearings[j] += dir * push;
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  return items.map((item, i) => {
    const rad = (bearings[i] * Math.PI) / 180;
    return { item, x: CX + Math.sin(rad) * RING_R, y: CY - Math.cos(rad) * RING_R };
  });
}

// A person on the compass: their profile photo in a coloured circle, or a coloured dot with initials.
export function CompassMarker({
  id,
  x,
  y,
  color,
  photoUrl,
  initials,
}: {
  id: string;
  x: number;
  y: number;
  color: string;
  photoUrl?: string | null;
  initials?: string;
}) {
  const clip = `marker-clip-${id}`;
  return (
    <>
      <circle cx={x} cy={y} r={MARKER_R} fill={color} stroke="white" strokeWidth="1.5" />
      {photoUrl ? (
        <>
          <clipPath id={clip}>
            <circle cx={x} cy={y} r={MARKER_R - 2} />
          </clipPath>
          <image
            href={photoUrl}
            x={x - MARKER_R + 2}
            y={y - MARKER_R + 2}
            width={2 * (MARKER_R - 2)}
            height={2 * (MARKER_R - 2)}
            preserveAspectRatio="xMidYMid slice"
            clipPath={`url(#${clip})`}
          />
        </>
      ) : (
        initials && (
          <text x={x} y={y + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="white" pointerEvents="none">
            {initials}
          </text>
        )
      )}
    </>
  );
}

// Small key marker for legends and lists: the person's profile photo in a coloured ring, or a coloured dot.
export function KeyDot({ color, photoUrl }: { color: string; photoUrl?: string | null }) {
  return photoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={photoUrl} alt="" className="size-6 shrink-0 rounded-full border-2 object-cover" style={{ borderColor: color }} />
  ) : (
    <span className="size-2.5 shrink-0 rounded-full" style={{ background: color }} />
  );
}
