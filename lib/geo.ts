// Distances and commute estimates between a listing and the intern's office, plus address lookup.
//
// Commute times are rough estimates from straight-line distance, not routed directions: they're for comparing listings
// at a glance. Each card links to Google Maps for real transit directions.

export type Point = { lat: number; lng: number };
export type Place = Point & { label: string };

const EARTH_RADIUS_MILES = 3958.8;

/** Straight-line ("as the crow flies") distance in miles. */
export function milesBetween(a: Point, b: Point): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(h));
}

// Streets aren't straight lines, so real routes run about 30% longer than the straight-line distance.
const ROUTE_FACTOR = 1.3;
const WALK_MPH = 3;
const BIKE_MPH = 10;
// Longer trips use faster roads and lines (highways, commuter rail), so average speed grows with distance, up to a cap.
const driveMph = (miles: number) => Math.min(45, 18 + 2 * miles);
const transitMph = (miles: number) => Math.min(25, 9 + 0.8 * miles);
// Time to walk to the stop and wait.
const TRANSIT_OVERHEAD_MIN = 10;

export type Commute = { miles: number; walkMin: number; bikeMin: number; transitMin: number; driveMin: number };

export function estimateCommute(home: Point, office: Point): Commute {
  const miles = milesBetween(home, office);
  const route = miles * ROUTE_FACTOR;
  const minutes = (mph: number) => Math.max(1, Math.round((route / mph) * 60));
  return {
    miles,
    walkMin: minutes(WALK_MPH),
    bikeMin: minutes(BIKE_MPH),
    transitMin: minutes(transitMph(miles)) + TRANSIT_OVERHEAD_MIN,
    driveMin: minutes(driveMph(miles)),
  };
}

/** The quickest sensible way to get there, as a short label like "~12 min walk". */
export function bestCommuteLabel(c: Commute): string {
  if (c.walkMin <= 20) return `~${c.walkMin} min walk`;
  if (c.miles <= 6) return `~${c.bikeMin} min bike · ~${c.transitMin} min transit`;
  return `~${c.transitMin} min transit · ~${c.driveMin} min drive`;
}

export function formatMiles(miles: number): string {
  return miles < 0.1 ? "< 0.1 mi" : `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi`;
}

/** Google Maps transit directions between two points. */
export function directionsUrl(from: Point, to: Point): string {
  const p = (x: Point) => `${x.lat},${x.lng}`;
  return `https://www.google.com/maps/dir/?api=1&origin=${p(from)}&destination=${p(to)}&travelmode=transit`;
}

/** Rounds to 3 decimal places (about 100 m), so a public map shows the area, not the door. */
export function approximate(p: Point): Point {
  return { lat: Math.round(p.lat * 1000) / 1000, lng: Math.round(p.lng * 1000) / 1000 };
}

// Address lookup with OpenStreetMap's Nominatim. Its usage policy allows light use like this (one search after the
// user stops typing, results cached) and requires the OpenStreetMap credit, which the map already shows.
const cache = new Map<string, Place | null>();

export async function geocode(query: string, near?: string): Promise<Place | null> {
  const q = near ? `${query.trim()}, ${near}` : query.trim();
  if (q.length < 3) return null;
  if (cache.has(q)) return cache.get(q) ?? null;
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=1&countrycodes=us`,
      { headers: { "Accept-Language": "en-US" } },
    );
    if (!res.ok) return null;
    const data = await res.json();
    const hit = Array.isArray(data) && data[0]
      ? { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon), label: query.trim() }
      : null;
    cache.set(q, hit);
    return hit;
  } catch {
    return null;
  }
}
