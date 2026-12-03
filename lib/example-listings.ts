import type { Listing } from "./fallback-data";

// Example listings shown, clearly labeled, only while a city has no real listings yet, so visitors can see how
// InternNest works. They're never marked verified, have no outside links, and can't be messaged (numeric ids and no
// poster type mark them as examples; see ListingCard). Coordinates are neighborhood centers, not real addresses.

const ex = (id: number, title: string, price: number, type: string, neighborhood: string, lat: number, lng: number,
  amenities: string[], img: string, transport: string): Listing => ({
  id, title, price, type, dates: "Jun 1 – Aug 31", amenities, poster: "Example", posterCompany: "",
  verified: false, img, transport, neighborhood, lat, lng,
});

export const EXAMPLE_LISTINGS: Record<string, Listing[]> = {
  sf: [
    ex(9001, "Sunny room in a Mission flat", 1850, "Shared Room", "Mission", 37.7599, -122.4148, ["WiFi", "Furnished", "Laundry"], "🌉", "BART"),
    ex(9002, "Studio near Caltrain in SoMa", 2400, "Studio", "SoMa", 37.7785, -122.4056, ["WiFi", "Gym", "AC"], "🏙️", "Caltrain"),
    ex(9003, "Summer sublet in Menlo Park", 2200, "1 Bedroom", "Menlo Park", 37.4529, -122.1817, ["Parking", "Furnished", "Pool"], "🌳", "Car"),
  ],
  ny: [
    ex(9011, "Furnished studio in Chelsea", 2600, "Studio", "Chelsea", 40.7465, -74.0014, ["WiFi", "Furnished", "Doorman"], "🗽", "Subway"),
    ex(9012, "Room in an East Village 3BR", 1700, "Shared Room", "East Village", 40.7265, -73.9815, ["WiFi", "Laundry"], "🌃", "Subway"),
    ex(9013, "1BR with a view in Long Island City", 2900, "1 Bedroom", "Long Island City", 40.7447, -73.9485, ["Gym", "Furnished", "AC"], "🏢", "Subway"),
  ],
  bos: [
    ex(9021, "Back Bay brownstone room", 1800, "Shared Room", "Back Bay", 42.3503, -71.081, ["WiFi", "Furnished"], "🏛️", "T"),
    ex(9022, "Studio near Kendall Square", 2300, "Studio", "Cambridge", 42.3629, -71.0901, ["WiFi", "AC", "Gym"], "🎓", "T"),
    ex(9023, "Summer 2BR share in Allston", 1500, "2 Bedroom", "Allston", 42.3539, -71.1337, ["Laundry", "Parking"], "🏠", "T"),
  ],
  chi: [
    ex(9031, "Loft room in the West Loop", 1600, "Shared Room", "West Loop", 41.8826, -87.6496, ["WiFi", "Furnished", "Gym"], "🌆", "L"),
    ex(9032, "Studio near Lincoln Park", 1450, "Studio", "Lincoln Park", 41.9214, -87.6513, ["WiFi", "Laundry"], "🌳", "L"),
    ex(9033, "River North 1BR sublet", 2100, "1 Bedroom", "River North", 41.8924, -87.6341, ["AC", "Doorman", "Gym"], "🏙️", "L"),
  ],
  atl: [
    ex(9041, "Midtown studio near the BeltLine", 1600, "Studio", "Midtown", 33.7838, -84.3703, ["WiFi", "Gym", "Pool"], "🍑", "MARTA"),
    ex(9042, "Room in an Old Fourth Ward house", 1100, "Shared Room", "Old Fourth Ward", 33.766, -84.37, ["Furnished", "Parking"], "🏡", "BeltLine"),
    ex(9043, "Buckhead 1BR summer sublet", 1750, "1 Bedroom", "Buckhead", 33.8382, -84.38, ["Pool", "Parking", "AC"], "🏢", "Car"),
  ],
  sea: [
    ex(9051, "Studio in South Lake Union", 2200, "Studio", "South Lake Union", 47.627, -122.3366, ["WiFi", "Gym", "Furnished"], "☕", "Streetcar"),
    ex(9052, "Capitol Hill room near light rail", 1500, "Shared Room", "Capitol Hill", 47.6253, -122.3222, ["WiFi", "Laundry"], "🌲", "Light rail"),
    ex(9053, "Fremont 1BR with a bike room", 1950, "1 Bedroom", "Fremont", 47.651, -122.3505, ["Bike storage", "Furnished"], "🚲", "Bus"),
  ],
  la: [
    ex(9061, "Room near campus in Westwood", 1500, "Shared Room", "Westwood", 34.0635, -118.4455, ["WiFi", "Furnished"], "🌴", "Bus"),
    ex(9062, "Culver City studio near the Expo line", 2000, "Studio", "Culver City", 34.0211, -118.3965, ["AC", "Parking", "Gym"], "🎬", "Metro"),
    ex(9063, "Santa Monica 1BR, walk to the beach", 2700, "1 Bedroom", "Santa Monica", 34.0195, -118.4912, ["Furnished", "Laundry"], "🏖️", "Metro"),
  ],
  dc: [
    ex(9071, "Dupont Circle room in a rowhouse", 1500, "Shared Room", "Dupont Circle", 38.9097, -77.0434, ["WiFi", "Furnished"], "🏛️", "Metro"),
    ex(9072, "Navy Yard studio", 2100, "Studio", "Navy Yard", 38.8764, -77.0035, ["Gym", "AC", "Rooftop"], "⚾", "Metro"),
    ex(9073, "Clarendon 1BR summer sublet", 1900, "1 Bedroom", "Arlington", 38.8869, -77.0953, ["Parking", "Pool"], "🏢", "Metro"),
  ],
};
