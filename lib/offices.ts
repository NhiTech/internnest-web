import type { Place } from "@/lib/geo";

// Quick picks for common internship offices in each city. Coordinates are approximate (building or campus level), so
// check any you add on a map. Interns at other companies type their office address instead.
export const OFFICES: Record<string, Place[]> = {
  sf: [
    { label: "Meta (Menlo Park)", lat: 37.4848, lng: -122.1484 },
    { label: "Google (Mountain View)", lat: 37.422, lng: -122.0841 },
    { label: "Apple Park (Cupertino)", lat: 37.3349, lng: -122.009 },
    { label: "Salesforce Tower (SF)", lat: 37.7897, lng: -122.3972 },
  ],
  ny: [
    { label: "Google (Chelsea)", lat: 40.7414, lng: -74.0033 },
    { label: "Meta (Astor Place)", lat: 40.7306, lng: -73.9915 },
    { label: "Goldman Sachs (200 West St)", lat: 40.7146, lng: -74.0144 },
    { label: "JPMorgan (Midtown)", lat: 40.7553, lng: -73.9773 },
  ],
  bos: [
    { label: "Kendall Square (Cambridge)", lat: 42.3626, lng: -71.0868 },
    { label: "Back Bay", lat: 42.3503, lng: -71.0810 },
  ],
  chi: [
    { label: "Google (Fulton Market)", lat: 41.8868, lng: -87.6526 },
    { label: "The Loop", lat: 41.8818, lng: -87.6298 },
  ],
  atl: [
    { label: "Georgia Tech / Tech Square", lat: 33.7766, lng: -84.3894 },
    { label: "Midtown Atlanta", lat: 33.7838, lng: -84.3830 },
  ],
  sea: [
    { label: "Amazon (South Lake Union)", lat: 47.6156, lng: -122.3394 },
    { label: "Microsoft (Redmond)", lat: 47.6423, lng: -122.1368 },
  ],
  la: [
    { label: "Playa Vista", lat: 33.9737, lng: -118.4255 },
    { label: "Santa Monica", lat: 34.0195, lng: -118.4912 },
  ],
  dc: [
    { label: "Amazon HQ2 (Arlington)", lat: 38.8605, lng: -77.0532 },
    { label: "Downtown DC", lat: 38.9007, lng: -77.0365 },
  ],
};

export const RADIUS_CHOICES_MILES = [1, 3, 5, 10, 25];
