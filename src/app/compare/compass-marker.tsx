import { SECTORS, type Axes } from "@/lib/brief/style";

// Compass geometry (SVG viewBox 440 x 340).
export const CX = 220;
export const CY = 170;
export const R = 120;
export const RING_R = R / 2; // people are plotted on the ring half way from the centre to the edge
export const MARKER_R = 16;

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
