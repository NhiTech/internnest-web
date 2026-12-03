"use client";
import { useState, useEffect, useRef } from "react";
import dynamic from "next/dynamic";

const ApartmentMap = dynamic(() => import("./components/ApartmentMap"), { ssr: false });

import {
  FALLBACK_CITIES as CITIES,
  FALLBACK_LISTINGS as LISTINGS,
  FALLBACK_TRANSPORT as TRANSPORT,
  FALLBACK_INTEREST_GROUPS as INTEREST_GROUPS,
  FALLBACK_NEIGHBORHOODS as NEIGHBORHOODS,
} from "./lib/fallback-data";
import { getCities, getListings, getTransport, getInterestGroups } from "./lib/data";
import { EXAMPLE_LISTINGS } from "./lib/example-listings";
import { OFFICES, RADIUS_CHOICES_MILES } from "./lib/offices";
import { estimateCommute, bestCommuteLabel, formatMiles, directionsUrl, geocode, milesBetween } from "./lib/geo";
import { messageListingOwner, canMessageListing, QUICK_QUESTIONS } from "./lib/conversations";
import { supabase, isSupabaseConfigured } from "./lib/supabase";
import { myAccountKind } from "./lib/profiles";
import WaitlistForm from "./components/WaitlistForm";
import { loadSaved, setSaved } from "./lib/listings";
import { HeroPreview, HowItWorks, WhyInternNest, LandlordBand, SectionTitle } from "./components/LandingSections";

const DISCORD_INVITE = "https://discord.gg/PF74Mzh9A";

// Sub-components use CSS vars (var(--*)) for all neutral colors.
// Variables are injected by the main component's <style> block and cascade through the DOM.


// From customer-discovery interviews. No company names: the quotes are about the cities, not the employers.
const QUOTES = [
  { text: "Good public transit dropped me off right at the door of my office — it let me actually live in the city.", company: "Summer intern", city: "Seattle", color: "#8a8a8a" },
  { text: "The hardest part is finding a place. Once you find it, it's pretty much smooth sailing.", company: "Summer intern", city: "", color: "#8a8a8a" },
  { text: "Moving around in Austin was much more complicated due to having to Uber everywhere.", company: "Summer intern", city: "Austin", color: "#8a8a8a" },
  { text: "There's no clear manual for where to live in LA — people commute from many different areas depending on preferences and budget.", company: "Summer intern", city: "Los Angeles", color: "#8a8a8a" },
  { text: "In LA, I feel like I have a life outside of work, which has made the internship more balanced and fulfilling.", company: "Summer intern", city: "Los Angeles", color: "#8a8a8a" },
  { text: "Adjusting to a new city where I didn't have close friends initially required starting over socially.", company: "Summer intern", city: "Los Angeles", color: "#8a8a8a" },
  { text: "The most stressful part was finding affordable housing in a good location. It took a while.", company: "Summer intern", city: "New York", color: "#8a8a8a" },
  { text: "I ended up in NYU summer housing — big room, pretty nice. Just be prepared: the whole process moves fast.", company: "Summer intern", city: "New York", color: "#8a8a8a" },
  { text: "Stressful part was finding where to stay in 2 months and finding a car — I had no car at the time.", company: "Summer intern", city: "New York", color: "#8a8a8a" },
];

const TRANSIT_STOPS = {
  atl: [
    { name: "Five Points", lat: 33.7540, lng: -84.3912 },
    { name: "Peachtree Center", lat: 33.7581, lng: -84.3864 },
    { name: "Civic Center", lat: 33.7677, lng: -84.3874 },
    { name: "North Avenue", lat: 33.7718, lng: -84.3872 },
    { name: "Midtown", lat: 33.7814, lng: -84.3840 },
    { name: "Arts Center", lat: 33.7897, lng: -84.3882 },
  ],
  ny: [
    { name: "14th St – 8th Ave (A/C/E/L)", lat: 40.7404, lng: -74.0019 },
    { name: "23rd St (C/E)", lat: 40.7443, lng: -74.0001 },
    { name: "23rd St (1)", lat: 40.7427, lng: -74.0002 },
    { name: "14th St (1/2/3)", lat: 40.7382, lng: -74.0001 },
    { name: "34th St – Penn Station", lat: 40.7506, lng: -73.9971 },
    { name: "Times Sq – 42nd St", lat: 40.7557, lng: -73.9870 },
    { name: "Grand Central – 42nd St", lat: 40.7527, lng: -73.9772 },
    { name: "Union Square – 14th St", lat: 40.7353, lng: -73.9903 },
    { name: "Fulton St", lat: 40.7092, lng: -74.0079 },
    { name: "Wall St (2/3)", lat: 40.7075, lng: -74.0115 },
    { name: "Chambers St (1/2/3)", lat: 40.7152, lng: -74.0090 },
    { name: "Canal St (A/C/E)", lat: 40.7226, lng: -74.0051 },
    { name: "Houston St (1)", lat: 40.7282, lng: -74.0050 },
    { name: "Christopher St (1)", lat: 40.7332, lng: -74.0027 },
    { name: "50th St (1/2)", lat: 40.7617, lng: -73.9837 },
    { name: "Columbus Circle (A/B/C/D)", lat: 40.7681, lng: -73.9820 },
    { name: "72nd St (1/2/3)", lat: 40.7785, lng: -73.9820 },
    { name: "86th St (4/5/6)", lat: 40.7773, lng: -73.9557 },
  ],
  sf: [
    { name: "SF 4th & King (Caltrain)", lat: 37.7764, lng: -122.3952 },
    { name: "South SF (Caltrain)", lat: 37.6545, lng: -122.4016 },
    { name: "San Mateo (Caltrain)", lat: 37.5674, lng: -122.3233 },
    { name: "Redwood City (Caltrain)", lat: 37.4855, lng: -122.2317 },
    { name: "Menlo Park (Caltrain)", lat: 37.4548, lng: -122.1827 },
    { name: "Palo Alto (Caltrain)", lat: 37.4432, lng: -122.1648 },
  ],
  bos: [
    { name: "Harvard", lat: 42.3734, lng: -71.1189 },
    { name: "Porter", lat: 42.3884, lng: -71.1193 },
    { name: "Kendall/MIT", lat: 42.3625, lng: -71.0863 },
    { name: "Central", lat: 42.3651, lng: -71.1031 },
    { name: "Downtown Crossing", lat: 42.3553, lng: -71.0602 },
    { name: "Back Bay", lat: 42.3474, lng: -71.0753 },
  ],
  chi: [
    { name: "Clark/Lake", lat: 41.8858, lng: -87.6324 },
    { name: "State/Lake", lat: 41.8858, lng: -87.6281 },
    { name: "Grand (Red)", lat: 41.8917, lng: -87.6282 },
    { name: "Chicago (Red)", lat: 41.8967, lng: -87.6282 },
    { name: "Fullerton", lat: 41.9250, lng: -87.6532 },
    { name: "Belmont", lat: 41.9396, lng: -87.6534 },
  ],
  sea: [
    { name: "Westlake", lat: 47.6114, lng: -122.3370 },
    { name: "Capitol Hill", lat: 47.6198, lng: -122.3200 },
    { name: "U District", lat: 47.6498, lng: -122.3042 },
    { name: "Pioneer Square", lat: 47.6017, lng: -122.3335 },
    { name: "ID/Chinatown", lat: 47.5984, lng: -122.3249 },
  ],
  la: [
    { name: "Union Station", lat: 34.0561, lng: -118.2365 },
    { name: "7th St/Metro Center", lat: 34.0486, lng: -118.2590 },
    { name: "Wilshire/Vermont", lat: 34.0630, lng: -118.2923 },
    { name: "Hollywood/Vine", lat: 34.1018, lng: -118.3267 },
    { name: "Culver City (Expo)", lat: 34.0101, lng: -118.3957 },
  ],
  dc: [
    { name: "Union Station", lat: 38.8975, lng: -77.0062 },
    { name: "Gallery Place", lat: 38.8983, lng: -77.0220 },
    { name: "Metro Center", lat: 38.8984, lng: -77.0282 },
    { name: "L'Enfant Plaza", lat: 38.8845, lng: -77.0212 },
    { name: "Foggy Bottom", lat: 38.9002, lng: -77.0505 },
    { name: "Dupont Circle", lat: 38.9097, lng: -77.0436 },
  ],
};

const ScoreBar = ({ label, score, maxScore, color }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
    <span style={{ fontSize: 11, color: "var(--text-subtle)", width: 64, flexShrink: 0, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</span>
    <div style={{ flex: 1, height: 6, borderRadius: 100, background: "var(--surface-hover)", overflow: "hidden" }}>
      <div style={{ width: `${(score / maxScore) * 100}%`, height: "100%", borderRadius: 100, background: color, transition: "width 0.6s ease" }} />
    </div>
    <span style={{ fontSize: 12, fontWeight: 700, color, width: 28, textAlign: "right" }}>{score}</span>
  </div>
);

const neighborhoodSlug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

const NeighborhoodCard = ({ n, index, cityColor, isHighlighted }) => {
  const color = n.color || cityColor;
  return (
    <div
      id={`neighborhood-${neighborhoodSlug(n.name)}`}
      style={{
        background: isHighlighted ? `${color}08` : "var(--surface)",
        borderRadius: 20, padding: 24,
        border: isHighlighted ? `2px solid ${color}` : "1px solid var(--border)",
        boxShadow: isHighlighted ? `0 4px 20px ${color}20` : "none",
        animation: `fadeSlideUp 0.5s ease ${index * 0.08}s both`,
        transition: "all 0.3s ease",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <div style={{ width: 10, height: 10, borderRadius: "50%", background: color, flexShrink: 0 }} />
            <div style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 20, color: "var(--text)" }}>{n.name}</div>
          </div>
          <div style={{ fontSize: 13, color: "var(--text-muted)", fontFamily: "'DM Sans', sans-serif" }}>{n.vibe}</div>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div style={{ fontSize: 22, fontWeight: 700, color, fontFamily: "'DM Sans', sans-serif" }}>${n.avgRent.toLocaleString()}</div>
          <div style={{ fontSize: 12, color: "var(--text-subtle)" }}>/month avg</div>
        </div>
      </div>

      <div style={{ padding: "10px 14px", borderRadius: 10, background: `${color}12`, marginBottom: 16, fontSize: 13, color: "var(--text-med)", fontStyle: "italic" }}>
        ✨ {n.highlight}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
        <ScoreBar label="Commute" score={n.commuteScore} maxScore={10} color={color} />
        <ScoreBar label="Safety" score={n.safetyScore} maxScore={10} color={color} />
        <ScoreBar label="Cost" score={n.costScore} maxScore={10} color={color} />
        <ScoreBar label="Walk" score={n.walkability} maxScore={100} color={color} />
      </div>

      <div style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 14, display: "flex", gap: 6, alignItems: "flex-start" }}>
        <span>🚇</span><span>{n.transitNotes}</span>
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
        {n.bestFor.map(b => (
          <span key={b} style={{ padding: "4px 12px", borderRadius: 100, background: `${color}15`, color, fontSize: 12, fontWeight: 600, fontFamily: "'DM Sans', sans-serif" }}>{b}</span>
        ))}
      </div>

      <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 14 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-subtle)", textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 8 }}>Popular Buildings</div>
        {n.buildings.map(b => (
          <div key={b} style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 3 }}>· {b}</div>
        ))}
      </div>
    </div>
  );
};

const CityCard = ({ city, isSelected, onClick, index, sidebar }) => (
  <div
    onClick={onClick}
    style={{
      padding: "14px 18px",
      borderRadius: 14,
      cursor: "pointer",
      background: isSelected ? city.color : "var(--surface)",
      border: isSelected ? "2px solid transparent" : "2px solid var(--border)",
      transition: "all 0.3s cubic-bezier(0.4,0,0.2,1)",
      transform: isSelected ? "scale(1.02)" : "scale(1)",
      display: "flex",
      alignItems: "center",
      gap: 12,
      color: isSelected ? "#fff" : "var(--text-muted)",
      animation: `fadeSlideUp 0.5s ease ${index * 0.06}s both`,
      width: sidebar ? "100%" : undefined,
      minWidth: sidebar ? undefined : "fit-content",
    }}
  >
    <span style={{ fontSize: 24 }}>{city.emoji}</span>
    <div>
      <div style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 18, fontWeight: 400, color: isSelected ? "#fff" : "var(--text)" }}>
        {city.name}
      </div>
      <div style={{ fontSize: 12, opacity: 0.65, marginTop: 2, fontFamily: "'DM Sans', sans-serif" }}>
        {typeof city.listings === "number" ? `${city.listings} listings` : city.state}
      </div>
    </div>
  </div>
);

const ListingCard = ({ listing, cityColor, index, isHighlighted, onSelect, isSaved, onToggleSave, onNeighborhoodClick, onContact, office }) => {
  // Built-in sample listings (numeric ids, no poster type) are examples, not verified places.
  const isExample = typeof listing.id === "number" && listing.posterType === undefined;
  return (
  <div
    style={{
      background: isHighlighted ? `${cityColor}08` : "var(--surface)",
      borderRadius: 20,
      padding: 24,
      border: isHighlighted ? `2px solid ${cityColor}` : "1px solid var(--border)",
      boxShadow: isHighlighted ? `0 4px 20px ${cityColor}20` : "none",
      animation: `fadeSlideUp 0.5s ease ${index * 0.08}s both`,
      transition: "all 0.3s ease",
      display: "flex",
      flexDirection: "column",
      gap: 14,
      cursor: listing.lat && listing.lng ? "pointer" : "default",
    }}
    onClick={() => listing.lat && listing.lng && onSelect && onSelect(isHighlighted ? null : listing.id)}
    onMouseEnter={(e) => {
      if (isHighlighted) return;
      e.currentTarget.style.border = `1px solid ${cityColor}40`;
      e.currentTarget.style.background = "var(--surface-hover)";
    }}
    onMouseLeave={(e) => {
      if (isHighlighted) return;
      e.currentTarget.style.border = "1px solid var(--border)";
      e.currentTarget.style.background = "var(--surface)";
    }}
  >
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
      <div style={{ display: "flex", gap: 14, alignItems: "center", flex: 1, minWidth: 0 }}>
        <div style={{
          width: listing.photo || listing.tourThumbnail ? 72 : 52, height: 52, borderRadius: 14, background: `${cityColor}20`, overflow: "hidden",
          display: "flex", alignItems: "center", justifyContent: "center", fontSize: 26, flexShrink: 0, position: "relative",
        }}>
          {listing.photo || listing.tourThumbnail
            // A photo first; without one, the tour's thumbnail with a play mark.
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={listing.photo || listing.tourThumbnail} alt={`${listing.photo ? "Photo" : "Video tour"} of ${listing.title}`} style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 14 }} />
            : listing.img}
          {!listing.photo && listing.tourThumbnail && (
            <span aria-hidden="true" style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 18, textShadow: "0 1px 4px rgba(0,0,0,0.6)" }}>▶</span>
          )}
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 19, color: "var(--text)" }}>
            {listing.title}
          </div>
          <div style={{ fontSize: 13, color: "var(--text-muted)", fontFamily: "'DM Sans', sans-serif", marginTop: 3 }}>
            {listing.type} · {listing.dates}
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
            <span style={{ display: "inline-block", padding: "2px 10px", borderRadius: 100, background: `${cityColor}18`, color: cityColor, fontSize: 11, fontWeight: 700, fontFamily: "'DM Sans', sans-serif" }}>
              🗓️ Month-to-month
            </span>
            {!isExample && (
              <span style={{ display: "inline-block", padding: "2px 10px", borderRadius: 100, background: "rgba(255,255,255,0.06)", color: "var(--text-muted)", fontSize: 11, fontWeight: 700, fontFamily: "'DM Sans', sans-serif" }}>
                {listing.posterType === "landlord" ? "🏠 Landlord" : "🎓 Intern sublet"}
              </span>
            )}
          </div>
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 8, flexShrink: 0 }}>
        <button
          onClick={(e) => { e.stopPropagation(); onToggleSave && onToggleSave(listing.id); }}
          style={{
            width: 34, height: 34, borderRadius: "50%", border: "none", flexShrink: 0,
            background: isSaved ? `${cityColor}20` : "var(--surface-hover)",
            color: isSaved ? cityColor : "var(--text-subtle)",
            fontSize: 17, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
            transition: "all 0.2s ease",
          }}
          title={isSaved ? "Remove from saved" : "Save listing"}
        >
          {isSaved ? "♥" : "♡"}
        </button>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontFamily: "'DM Sans', sans-serif", fontSize: 24, fontWeight: 700, color: cityColor }}>
            ${listing.price}
          </div>
          <div style={{ fontSize: 12, color: "var(--text-subtle)" }}>/month</div>
        </div>
      </div>
    </div>

    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {listing.amenities.map((a) => (
        <span key={a} style={{
          padding: "5px 12px", borderRadius: 100, background: "var(--surface-hover)",
          fontSize: 12, color: "var(--text-muted)", fontFamily: "'DM Sans', sans-serif",
        }}>
          {a}
        </span>
      ))}
    </div>

    {office && listing.commute && (
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 13, fontFamily: "'DM Sans', sans-serif" }}>
        <span style={{ fontWeight: 700, color: "var(--text)" }}>🏢 {formatMiles(listing.commute.miles)} to {office.label}</span>
        <span style={{ color: "var(--text-muted)" }}>{bestCommuteLabel(listing.commute)}</span>
        <a href={directionsUrl(listing, office)} target="_blank" rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          style={{ color: cityColor, fontWeight: 600, textDecoration: "none" }}>Directions ↗</a>
      </div>
    )}
    {office && !listing.commute && (
      <div style={{ fontSize: 12, color: "var(--text-subtle)", fontFamily: "'DM Sans', sans-serif" }}>📍 No map location yet, so distance is unknown</div>
    )}

    {listing.neighborhood && onNeighborhoodClick && (
      <button
        onClick={(e) => { e.stopPropagation(); onNeighborhoodClick(listing.neighborhood); }}
        style={{
          background: "none", border: "none", padding: 0, cursor: "pointer",
          fontSize: 12, color: cityColor, fontWeight: 600, fontFamily: "'DM Sans', sans-serif",
          display: "flex", alignItems: "center", gap: 4, opacity: 0.8,
          transition: "opacity 0.2s",
        }}
        onMouseEnter={(e) => { e.currentTarget.style.opacity = "1"; }}
        onMouseLeave={(e) => { e.currentTarget.style.opacity = "0.8"; }}
      >
        📍 {listing.neighborhood} · View neighborhood guide →
      </button>
    )}

    <div style={{
      display: "flex", justifyContent: "space-between", alignItems: "center",
      borderTop: "1px solid var(--border-subtle)", paddingTop: 14, marginTop: 2,
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div style={{
          width: 30, height: 30, borderRadius: "50%", background: `${cityColor}30`,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 13, fontWeight: 600, color: cityColor,
        }}>
          {listing.poster.charAt(0)}
        </div>
        <div>
          <span style={{ fontSize: 13, color: "var(--text)", fontFamily: "'DM Sans', sans-serif" }}>
            {listing.poster}
          </span>
          {listing.posterCompany && (
            <span style={{ fontSize: 12, color: "var(--text-subtle)", marginLeft: 6 }}>
              @ {listing.posterCompany}
            </span>
          )}
        </div>
        {isExample && (
          <span title="A sample to show how InternNest works. Real, verified listings are coming." style={{
            padding: "2px 8px", borderRadius: 100, background: "rgba(255,255,255,0.08)",
            color: "var(--text-muted)", fontSize: 11, fontWeight: 600,
          }}>
            Example listing
          </span>
        )}
        {!isExample && listing.verified && (
          <span style={{
            padding: "2px 8px", borderRadius: 100, background: "#22c55e20",
            color: "#22c55e", fontSize: 11, fontWeight: 600,
          }}>
            ✓ Verified
          </span>
        )}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        {/* Examples aren't real places, so there's no one to contact. */}
        {!isExample && <button
          onClick={(e) => { e.stopPropagation(); onContact && onContact(listing); }}
          style={{
            padding: "8px 20px", borderRadius: 100, border: `1px solid ${cityColor}40`,
            background: "transparent", color: cityColor, fontSize: 13, fontWeight: 600,
            cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
          }}
        >
          Contact
        </button>}
        {typeof listing.id === "string" && (
          <a href={`/listing?id=${listing.id}`} onClick={(e) => e.stopPropagation()}
            style={{ padding: "8px 18px", borderRadius: 100, background: `${cityColor}20`, color: cityColor, fontSize: 13, fontWeight: 600, textDecoration: "none", fontFamily: "'DM Sans', sans-serif" }}>
            Details →
          </a>
        )}
        {listing.tourVideo && (
          <a href={listing.tourVideo} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
            style={{ padding: "8px 16px", borderRadius: 100, background: cityColor, color: "#fff", fontSize: 13, fontWeight: 600, textDecoration: "none", fontFamily: "'DM Sans', sans-serif" }}>
            ▶ Tour
          </a>
        )}
        {listing.link && /^https:\/\//i.test(listing.link) && (
          <a
            href={listing.link}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              padding: "8px 20px", borderRadius: 100, border: "none",
              background: `${cityColor}20`, color: cityColor, fontSize: 13, fontWeight: 600,
              cursor: "pointer", fontFamily: "'DM Sans', sans-serif", transition: "all 0.2s ease",
              textDecoration: "none", display: "inline-flex", alignItems: "center",
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = `${cityColor}40`; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = `${cityColor}20`; }}
          >
            View ↗
          </a>
        )}
      </div>
    </div>
  </div>
  );
};

const TransportCard = ({ t, index, cityColor }) => (
  <div
    style={{
      background: "var(--surface)",
      borderRadius: 16,
      padding: 20,
      border: "1px solid var(--border)",
      animation: `fadeSlideUp 0.4s ease ${index * 0.07}s both`,
      display: "flex",
      gap: 16,
      alignItems: "flex-start",
      transition: "all 0.2s ease",
    }}
    onMouseEnter={(e) => e.currentTarget.style.background = "var(--surface-hover)"}
    onMouseLeave={(e) => e.currentTarget.style.background = "var(--surface)"}
  >
    <div style={{
      width: 48, height: 48, borderRadius: 14, background: `${cityColor}18`,
      display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, flexShrink: 0,
    }}>
      {t.icon}
    </div>
    <div style={{ flex: 1 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 18, color: "var(--text)" }}>{t.mode}</span>
        <span style={{
          padding: "4px 12px", borderRadius: 100, background: `${cityColor}20`,
          color: cityColor, fontSize: 13, fontWeight: 600, fontFamily: "'DM Sans', sans-serif",
        }}>
          {t.cost}
        </span>
      </div>
      <div style={{ fontSize: 14, color: "var(--text-muted)", lineHeight: 1.5, marginTop: 6, fontFamily: "'DM Sans', sans-serif" }}>
        {t.desc}
      </div>
      <div style={{
        fontSize: 13, color: cityColor, marginTop: 8, fontFamily: "'DM Sans', sans-serif",
        fontStyle: "italic", opacity: 0.85,
      }}>
        💡 {t.tip}
      </div>
    </div>
  </div>
);

const GroupCard = ({ g, index, cityColor, joined, onJoin }) => (
  <div
    style={{
      background: "var(--surface)",
      borderRadius: 16,
      padding: 18,
      border: "1px solid var(--border)",
      animation: `fadeSlideUp 0.4s ease ${index * 0.07}s both`,
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      transition: "all 0.2s ease",
      cursor: "pointer",
    }}
    onMouseEnter={(e) => e.currentTarget.style.background = "var(--surface-hover)"}
    onMouseLeave={(e) => e.currentTarget.style.background = "var(--surface)"}
  >
    <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
      <div style={{
        width: 44, height: 44, borderRadius: 12, background: `${cityColor}18`,
        display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22,
      }}>
        {g.emoji}
      </div>
      <div>
        <div style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 17, color: "var(--text)" }}>{g.name}</div>
        <div style={{ fontSize: 13, color: "var(--text-subtle)", fontFamily: "'DM Sans', sans-serif", marginTop: 2 }}>
          {g.example ? "Example group" : `${g.members} member${g.members === 1 ? "" : "s"}`} · {g.category}
        </div>
      </div>
    </div>
    {g.id && !joined ? (
      <button
        onClick={(e) => { e.stopPropagation(); onJoin && onJoin(g); }}
        style={{
          padding: "7px 18px", borderRadius: 100, border: "none", background: cityColor, color: "#fff",
          fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
        }}
      >
        Join
      </button>
    ) : g.id && joined && !g.link ? (
      <span style={{ fontSize: 13, fontWeight: 600, color: cityColor, fontFamily: "'DM Sans', sans-serif" }}>✓ Joined</span>
    ) : g.link && /^https:\/\//i.test(g.link) && (!g.id || joined) ? (
      <a
        href={g.link}
        target="_blank"
        rel="noopener noreferrer"
        style={{
          padding: "7px 18px", borderRadius: 100, border: "none",
          background: `${cityColor}20`, color: cityColor, fontSize: 13,
          fontWeight: 600, cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
          textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 4,
          transition: "all 0.2s ease",
        }}
        onMouseEnter={(e) => { e.currentTarget.style.background = cityColor; e.currentTarget.style.color = "#fff"; }}
        onMouseLeave={(e) => { e.currentTarget.style.background = `${cityColor}20`; e.currentTarget.style.color = cityColor; }}
      >
        Join ↗
      </a>
    ) : (
      <span style={{ fontSize: 12, color: "var(--text-subtle)", fontFamily: "'DM Sans', sans-serif" }}>Sample</span>
    )}
  </div>
);

// --- Main App ---

export default function InternHub() {
  const [citiesData, setCitiesData] = useState(CITIES);
  // Sample listings only without a database (local development). Live, a city starts empty until its real listings load.
  const [listingsData, setListingsData] = useState(isSupabaseConfigured ? {} : LISTINGS);
  // Per city: undefined while loading, "loaded" after a successful read, "error" if it failed. Examples show only once
  // we know a city is empty, so they never flash before real listings or pose as a city's listings when offline.
  const [listingStatus, setListingStatus] = useState({});
  const [transportData, setTransportData] = useState(TRANSPORT);
  const [interestGroupsData, setInterestGroupsData] = useState(INTEREST_GROUPS);

  const [selectedCity, setSelectedCity] = useState(citiesData[0]);

  useEffect(() => {
    async function loadCities() {
      const fetchedCities = await getCities();
      if (fetchedCities.length > 0) {
        setCitiesData(fetchedCities);
        setSelectedCity(prev => fetchedCities.find(c => c.id === prev.id) || fetchedCities[0]);
      }
    }
    loadCities();
  }, []);

  useEffect(() => {
    if (!selectedCity) return;
    async function loadCityData() {
      const cid = selectedCity.id;
      // Listings first, on their own, so they don't wait for transit and groups.
      try {
        const lData = await getListings(cid);
        setListingsData(prev => ({ ...prev, [cid]: lData }));
        setListingStatus(prev => ({ ...prev, [cid]: "loaded" }));
      } catch {
        setListingStatus(prev => ({ ...prev, [cid]: "error" }));
      }
      const tData = await getTransport(cid);
      const gData = await getInterestGroups(cid);

      setTransportData(prev => ({ ...prev, [cid]: tData.length > 0 ? tData : prev[cid] }));
      setInterestGroupsData(prev => ({ ...prev, [cid]: gData.length > 0 ? gData : prev[cid] }));
    }
    loadCityData();
  }, [selectedCity.id]);

  const [activeTab, setActiveTab] = useState("housing");
  const [filter, setFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [priceFilter, setPriceFilter] = useState("");
  const [neighborhoodFilter, setNeighborhoodFilter] = useState("All");
  const [highlightedListingId, setHighlightedListingId] = useState(null);
  const [searchPin, setSearchPin] = useState(null);
  const [office, setOffice] = useState(null);
  const [officeQuery, setOfficeQuery] = useState("");
  const [officeBusy, setOfficeBusy] = useState(false);
  const [officeError, setOfficeError] = useState("");
  const [radiusMiles, setRadiusMiles] = useState(5);
  const [showOutside, setShowOutside] = useState(false);
  const [heroQuery, setHeroQuery] = useState("");
  const [heroBusy, setHeroBusy] = useState(false);
  const [heroError, setHeroError] = useState("");
  const [darkMode, setDarkMode] = useState(true); // defaults to dark
  const [showAddListing, setShowAddListing] = useState(false);
  const [showComingSoon, setShowComingSoon] = useState(false);
  const [localListings, setLocalListings] = useState([]);
  const [addForm, setAddForm] = useState({ title: "", type: "Studio", price: "", dates: "Jun 1 – Aug 31", neighborhood: "", link: "", poster: "", posterCompany: "", amenities: "" });
  const [localGroups, setLocalGroups] = useState([]);
  const [showAddGroup, setShowAddGroup] = useState(false);
  const [accountKind, setAccountKind] = useState(null);
  const [joinedGroupIds, setJoinedGroupIds] = useState([]);
  const isVerifiedIntern = accountKind === "student";
  const [addGroupForm, setAddGroupForm] = useState({ name: "", category: "Social", emoji: "👥", link: "", creator: "", creatorCompany: "" });
  const [savedListingIds, setSavedListingIds] = useState([]);
  const [contactFor, setContactFor] = useState(null);
  const [contactError, setContactError] = useState("");
  const [contactMsg, setContactMsg] = useState("");
  const [contactSent, setContactSent] = useState(false);
  const [activeNeighborhood, setActiveNeighborhood] = useState(null);
  const [me, setMe] = useState(null);
  useEffect(() => {
    try { setMe(JSON.parse(localStorage.getItem("internnest_user") || "null")); } catch {}
  }, []);

  // Load listings posted via /list (persisted in the browser) so they show up.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("internnest_local_listings") || "[]");
      if (Array.isArray(saved) && saved.length) setLocalListings(saved);
    } catch {}
  }, []);

  // Saved listings live in the account when signed in (and in this browser otherwise).
  useEffect(() => { loadSaved().then(setSavedListingIds).catch(() => {}); }, []);

  useEffect(() => {
    setActiveNeighborhood(null);
  }, [selectedCity.id]);

  useEffect(() => {
    if (!activeNeighborhood || activeTab !== "neighborhoods") return;
    const slug = neighborhoodSlug(activeNeighborhood);
    const t = setTimeout(() => {
      const el = document.getElementById(`neighborhood-${slug}`);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
    return () => clearTimeout(t);
  }, [activeNeighborhood, activeTab]);

  useEffect(() => {
    if (!supabase) return;
    myAccountKind().then(setAccountKind).catch(() => {});
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      const { data: rows } = await supabase.from("group_members").select("group_id").eq("user_id", data.user.id);
      setJoinedGroupIds((rows || []).map(r => r.group_id));
    }).catch(() => {}); // joined groups are optional: the page works without them
  }, []);

  const reloadGroups = async () => {
    const gData = await getInterestGroups(selectedCity.id);
    setInterestGroupsData(prev => ({ ...prev, [selectedCity.id]: gData }));
  };

  const joinGroup = async (g) => {
    if (!supabase) return;
    if (!isVerifiedIntern) { window.location.href = "/signup"; return; }
    const { error } = await supabase.from("group_members").insert({ group_id: g.id });
    if (error && error.code !== "23505") { window.alert(error.message); return; }
    setJoinedGroupIds(ids => [...ids, g.id]);
    reloadGroups();
  };

  const toggleSaved = (id) => setSavedListingIds(prev => {
    const saving = !prev.includes(id);
    const next = saving ? [...prev, id] : prev.filter(x => x !== id);
    setSaved(id, saving, next).catch(() => {});
    return next;
  });
  const neighborhoodKey = (id) => id === "ny" ? "nyc" : id;
  const handleNeighborhoodClick = (name) => { setActiveTab("neighborhoods"); setActiveNeighborhood(name); };

  useEffect(() => {
    if (!searchQuery || searchQuery.trim().length < 4) { setSearchPin(null); return; }
    const t = setTimeout(async () => {
      try {
        const q = encodeURIComponent(`${searchQuery.trim()}, ${selectedCity.name}`);
        const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${q}&format=json&limit=1&countrycodes=us`, { headers: { "Accept-Language": "en-US" } });
        const data = await res.json();
        if (data.length > 0) setSearchPin({ lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon), label: searchQuery.trim() });
        else setSearchPin(null);
      } catch { setSearchPin(null); }
    }, 700);
    return () => clearTimeout(t);
  }, [searchQuery, selectedCity.id]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(`internnest_office_${selectedCity.id}`) || "null");
      setOffice(saved && typeof saved.lat === "number" && typeof saved.lng === "number" ? saved : null);
    } catch { setOffice(null); }
    setOfficeQuery("");
    setOfficeError("");
  }, [selectedCity.id]);

  const chooseOffice = (place) => {
    setOffice(place);
    setOfficeError("");
    setShowOutside(false);
    try {
      if (place) localStorage.setItem(`internnest_office_${selectedCity.id}`, JSON.stringify(place));
      else localStorage.removeItem(`internnest_office_${selectedCity.id}`);
    } catch {}
  };

  // The hero search: find the office anywhere, switch to the nearest city we cover, and show housing around it.
  const searchFromHero = async (e) => {
    e.preventDefault();
    if (heroQuery.trim().length < 3) return;
    setHeroBusy(true); setHeroError("");
    const place = await geocode(heroQuery);
    setHeroBusy(false);
    if (!place) { setHeroError("Couldn't find that address. Try adding the city."); return; }
    const nearest = citiesData
      .map((c) => ({ c, miles: milesBetween(place, c) }))
      .sort((a, b) => a.miles - b.miles)[0];
    if (!nearest || nearest.miles > 75) { setHeroError("We don't cover that area yet. Pick a city below to join its waitlist."); return; }
    try { localStorage.setItem(`internnest_office_${nearest.c.id}`, JSON.stringify(place)); } catch {}
    if (nearest.c.id === selectedCity.id) chooseOffice(place); else setSelectedCity(nearest.c);
    setActiveTab("housing");
    setTimeout(() => document.getElementById("housing-section")?.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
  };

  const lookUpOffice = async (e) => {
    e.preventDefault();
    if (officeQuery.trim().length < 3) return;
    setOfficeBusy(true);
    setOfficeError("");
    const place = await geocode(officeQuery, selectedCity.name);
    setOfficeBusy(false);
    if (place) chooseOffice(place);
    else setOfficeError("Couldn't find that address. Try adding the street number or zip code.");
  };

  const tabs = [
    { id: "housing", label: "Housing", icon: "🏠" },
    { id: "neighborhoods", label: "Neighborhoods", icon: "🏙️" },
    { id: "transport", label: "Transit", icon: "🚇" },
    { id: "community", label: "Community", icon: "👥" },
  ];

  const realListings = [
    ...(listingsData[selectedCity.id] || []),
    ...localListings.filter(l => l.cityId === selectedCity.id),
  ];
  // Until a city has real listings, show a few clearly labeled examples so visitors can see how it works. Without a
  // database (local demo) the built-in samples are the listings, so status counts as loaded.
  const cityStatus = isSupabaseConfigured ? listingStatus[selectedCity.id] : "loaded";
  const listingsLoading = cityStatus === undefined && realListings.length === 0;
  const listingsFailed = cityStatus === "error" && realListings.length === 0;
  const showingExamples = !listingsLoading && realListings.length === 0;
  const listings = showingExamples ? (EXAMPLE_LISTINGS[selectedCity.id] || []) : realListings;
  const neighborhoods = [...new Set(listings.map(l => l.neighborhood).filter(Boolean))];
  const searchMatchesAnyListing = !searchQuery || listings.some(l => l.title.toLowerCase().includes(searchQuery.toLowerCase()));
  const filteredListings = listings.filter((l) => {
    const matchesType = filter === "All" || l.type === filter;
    const matchesSearch = !searchQuery || !searchMatchesAnyListing || l.title.toLowerCase().includes(searchQuery.toLowerCase());
    const maxPrice = parseInt(priceFilter);
    const matchesPrice = !priceFilter || isNaN(maxPrice) || l.price <= maxPrice;
    const matchesNeighborhood = neighborhoodFilter === "All" || l.neighborhood === neighborhoodFilter;
    return matchesType && matchesSearch && matchesPrice && matchesNeighborhood;
  });
  // With an office chosen, each listing gets a commute estimate, the closest come first, and listings beyond the radius
  // are hidden unless the intern asks to see them. Listings without a map location stay, at the end.
  const withCommute = filteredListings.map(l => ({
    ...l,
    commute: office && l.lat && l.lng ? estimateCommute(l, office) : null,
  }));
  const outsideCount = office ? withCommute.filter(l => l.commute && l.commute.miles > radiusMiles).length : 0;
  const nearbyListings = !office ? withCommute : withCommute
    .filter(l => showOutside || !l.commute || l.commute.miles <= radiusMiles)
    .sort((a, b) => (a.commute ? a.commute.miles : Infinity) - (b.commute ? b.commute.miles : Infinity));
  const hasMapData = nearbyListings.some(l => l.lat && l.lng) || !!searchPin || !!office || (TRANSIT_STOPS[selectedCity.id] || []).length > 0;
  const displayListings = highlightedListingId && nearbyListings.some(l => l.id === highlightedListingId)
    ? [nearbyListings.find(l => l.id === highlightedListingId), ...nearbyListings.filter(l => l.id !== highlightedListingId)]
    : nearbyListings;

  return (
    <div style={{
      minHeight: "100vh",
      background: "var(--bg)",
      color: "var(--text)",
      fontFamily: "'DM Sans', sans-serif",
      position: "relative",
      overflow: "hidden",
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600;700&family=Instrument+Serif:ital@0;1&display=swap');

        :root {
          --bg: ${darkMode ? "#0A0A0F" : "#F2F2F8"};
          --text: ${darkMode ? "#ffffff" : "#111111"};
          --text-med: ${darkMode ? "rgba(255,255,255,0.8)" : "rgba(0,0,0,0.75)"};
          --text-muted: ${darkMode ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.5)"};
          --text-subtle: ${darkMode ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.4)"};
          --surface: ${darkMode ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.05)"};
          --surface-hover: ${darkMode ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.09)"};
          --border: ${darkMode ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.1)"};
          --border-subtle: ${darkMode ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.07)"};
          --input-bg: ${darkMode ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.04)"};
          --input-border: ${darkMode ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.13)"};
        }

        @keyframes fadeSlideUp {
          from { opacity: 0; transform: translateY(16px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes pulseGlow {
          0%, 100% { opacity: 0.4; }
          50% { opacity: 0.7; }
        }
        @keyframes slideDown {
          from { opacity: 0; transform: translateY(-20px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes heroText {
          from { opacity: 0; transform: translateY(30px) scale(0.97); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes floatA { 0%, 100% { translate: 0 0; } 50% { translate: 0 -10px; } }
        @keyframes floatB { 0%, 100% { translate: 0 0; } 50% { translate: 0 8px; } }
        @keyframes blob { 0%, 100% { transform: translate(0, 0) scale(1); } 50% { transform: translate(30px, -20px) scale(1.08); } }
        @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
        @keyframes marquee {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }

        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: ${darkMode ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.2)"}; border-radius: 10px; }

        * { box-sizing: border-box; margin: 0; padding: 0; }
        input::placeholder { color: var(--text-muted); }
        input[type=number]::-webkit-inner-spin-button,
        input[type=number]::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
        input[type=number] { -moz-appearance: textfield; }
        @media (max-width: 768px) {
          .inn-container { padding: 0 16px !important; }
          .inn-header { flex-wrap: wrap !important; gap: 10px !important; }
          .inn-cols { flex-direction: column !important; gap: 24px !important; }
          .inn-map { width: 100% !important; }
          .inn-grid { grid-template-columns: 1fr !important; }
          .inn-layout { flex-direction: column !important; gap: 16px !important; }
          .inn-sidebar { width: 100% !important; }
          .inn-sidebar-inner { position: static !important; }
          .inn-citylist { flex-direction: row !important; overflow-x: auto; padding-bottom: 6px; }
          .inn-citylist > div { width: auto !important; min-width: 150px; flex-shrink: 0; }
          .inn-tabs { width: 100% !important; overflow-x: auto; }
          .inn-tabs > button { flex-shrink: 0; }
          .inn-preview { display: none; }
          .inn-grid3, .inn-grid2 { grid-template-columns: 1fr !important; }
          .inn-filters { padding: 14px !important; }
          .inn-filters div { min-width: 0; flex-wrap: wrap; }
          .inn-filters form { flex-direction: column; }
        }
      `}</style>

      {/* Ambient background */}
      <div style={{
        position: "fixed", top: 0, left: 0, right: 0, bottom: 0, pointerEvents: "none", zIndex: 0,
      }}>
        <div style={{
          position: "absolute", top: "-30%", right: "-10%", width: 600, height: 600,
          borderRadius: "50%", background: `radial-gradient(circle, ${selectedCity.color}12 0%, transparent 70%)`,
          transition: "background 0.8s ease", animation: "pulseGlow 6s ease-in-out infinite",
        }} />
        <div style={{
          position: "absolute", bottom: "-20%", left: "-10%", width: 500, height: 500,
          borderRadius: "50%", background: `radial-gradient(circle, ${selectedCity.color}08 0%, transparent 70%)`,
          transition: "background 0.8s ease",
        }} />
      </div>

      <div className="inn-container" style={{ position: "relative", zIndex: 1, maxWidth: 1440, margin: "0 auto", padding: "0 32px" }}>

        {/* Header */}
        <header className="inn-header" style={{
          display: "flex", justifyContent: "space-between", alignItems: "center",
          padding: "24px 0", animation: "slideDown 0.6s ease",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{
              width: 40, height: 40, borderRadius: 12,
              background: `linear-gradient(135deg, ${selectedCity.color}, ${selectedCity.color}80)`,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 20, transition: "background 0.5s ease",
            }}>
              ⌂
            </div>
            <span style={{
              fontFamily: "'Instrument Serif', Georgia, serif",
              fontSize: 24, letterSpacing: "-0.02em", color: "var(--text)",
            }}>
              InternNest
            </span>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            {[["Roommates", "/connect"], ["Inbox", "/inbox"], ["For landlords", "/pricing"], ["How it's built", "/built"]].map(([text, href]) => (
              <a key={href} href={href} style={{ padding: "8px 12px", fontSize: 14, fontWeight: 600, color: "var(--text-muted)", textDecoration: "none", fontFamily: "'DM Sans', sans-serif" }}>{text}</a>
            ))}
            <button
              onClick={() => setDarkMode(!darkMode)}
              title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
              aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
              style={{
                width: 38, height: 38, borderRadius: 100,
                border: "1px solid var(--border)", background: "var(--surface)",
                fontSize: 17, cursor: "pointer", display: "flex",
                alignItems: "center", justifyContent: "center", transition: "all 0.2s ease",
              }}
            >
              {darkMode ? "☀️" : "🌙"}
            </button>
            {me ? (
              <>
                <button onClick={() => (window.location.href = "/profile")} style={{
                  display: "flex", alignItems: "center", gap: 8, padding: "5px 14px 5px 5px", borderRadius: 100,
                  border: "1px solid var(--border)", background: "transparent", color: "var(--text)",
                  fontSize: 14, fontWeight: 500, cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
                }}>
                  <span style={{ width: 28, height: 28, borderRadius: "50%", background: `linear-gradient(135deg, ${selectedCity.color}, ${selectedCity.color}80)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700, color: "#fff" }}>
                    {(me.name || "?").charAt(0).toUpperCase()}
                  </span>
                  {(me.name || "Profile").split(" ")[0]}
                </button>
                <button onClick={async () => { localStorage.removeItem("internnest_user"); if (supabase) await supabase.auth.signOut(); window.location.reload(); }} style={{
                  padding: "10px 18px", borderRadius: 100, border: "1px solid var(--border)",
                  background: "transparent", color: "var(--text-muted)", fontSize: 14, cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
                }}>
                  Log out
                </button>
              </>
            ) : (
              <>
                <button onClick={() => (window.location.href = "/login")} style={{
                  padding: "10px 22px", borderRadius: 100, border: "1px solid var(--border)",
                  background: "transparent", color: "var(--text)", fontSize: 14, fontWeight: 500,
                  cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
                }}>
                  Log in
                </button>
                <button onClick={() => (window.location.href = "/signup")} style={{
                  padding: "10px 22px", borderRadius: 100, border: "none",
                  background: selectedCity.color, color: "#fff", fontSize: 14, fontWeight: 600,
                  cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
                  transition: "background 0.3s ease",
                }}>
                  Sign up
                </button>
              </>
            )}
          </div>
        </header>

        {/* Hero */}
        <section style={{
          textAlign: "center", padding: "64px 0 40px", position: "relative",
          animation: "heroText 0.8s ease",
        }}>
          <div aria-hidden style={{ position: "absolute", inset: "-40px 10% auto", height: 420, zIndex: -1, pointerEvents: "none",
            background: `radial-gradient(closest-side, ${selectedCity.color}38, transparent)`, filter: "blur(40px)", animation: "blob 14s ease-in-out infinite" }} />
          <div style={{
            fontSize: 13, fontWeight: 600, color: selectedCity.color,
            letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 16,
            transition: "color 0.5s ease",
          }}>
            Internship Housing &amp; Community
          </div>
          <h1 style={{
            fontFamily: "'Instrument Serif', Georgia, serif",
            fontSize: "clamp(42px, 6.5vw, 84px)",
            fontWeight: 400,
            lineHeight: 1.1,
            letterSpacing: "-0.02em",
            maxWidth: 900,
            margin: "0 auto",
            color: "var(--text)",
          }}>
            Your city.{" "}
            <span style={{
              fontStyle: "italic",
              color: selectedCity.color,
              transition: "color 0.5s ease",
            }}>
              Your internship.
            </span>
            <br />Your people.
          </h1>
          <p style={{
            fontSize: 17, color: "var(--text-muted)", marginTop: 20,
            maxWidth: 500, margin: "20px auto 0", lineHeight: 1.6,
          }}>
            Verified short-term housing near your office, roommates who match your vibe, and a community of interns in your city.
          </p>
          <form onSubmit={searchFromHero} style={{ display: "flex", gap: 8, maxWidth: 560, margin: "28px auto 0", padding: 6, borderRadius: 100, background: "var(--surface)", border: "1px solid var(--border)" }}>
            <input
              value={heroQuery}
              onChange={(e) => setHeroQuery(e.target.value)}
              placeholder="🏢 Where's your internship? e.g. 1 Hacker Way, Menlo Park"
              aria-label="Your internship office address"
              style={{ flex: 1, minWidth: 0, padding: "12px 18px", border: "none", background: "transparent", color: "var(--text)", fontSize: 15, fontFamily: "'DM Sans', sans-serif", outline: "none" }}
            />
            <button type="submit" disabled={heroBusy} style={{ padding: "12px 22px", borderRadius: 100, border: "none", background: selectedCity.color, color: "#fff", fontSize: 15, fontWeight: 700, cursor: "pointer", fontFamily: "'DM Sans', sans-serif", whiteSpace: "nowrap" }}>
              {heroBusy ? "Finding…" : "Find housing"}
            </button>
          </form>
          {heroError && <div style={{ marginTop: 10, fontSize: 13, color: "#f0b34a" }}>{heroError}</div>}
          <div style={{ display: "flex", justifyContent: "center", gap: 18, flexWrap: "wrap", marginTop: 22, fontSize: 13, color: "var(--text-muted)", fontFamily: "'DM Sans', sans-serif" }}>
            <span>✓ Every listing reviewed</span>
            <span>🔒 Addresses stay private</span>
            <span>🗺️ Sorted by your commute</span>
            <span>🤝 Roommates who fit</span>
          </div>
          <HeroPreview color={selectedCity.color} />
        </section>

        {/* Testimonials Marquee */}
        <div style={{ marginBottom: 44, marginTop: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-subtle)", letterSpacing: "0.12em", textTransform: "uppercase", textAlign: "center", marginBottom: 18 }}>
            Born from the struggles of previous interns
          </div>
          <div style={{ position: "relative", overflow: "hidden" }}>
            {/* fade masks */}
            <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 80, zIndex: 2, background: `linear-gradient(to right, var(--bg), transparent)`, pointerEvents: "none" }} />
            <div style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 80, zIndex: 2, background: `linear-gradient(to left, var(--bg), transparent)`, pointerEvents: "none" }} />
            <div
              style={{ display: "flex", gap: 14, width: "max-content", animation: "marquee 55s linear infinite" }}
              onMouseEnter={(e) => { e.currentTarget.style.animationPlayState = "paused"; }}
              onMouseLeave={(e) => { e.currentTarget.style.animationPlayState = "running"; }}
            >
              {[...QUOTES, ...QUOTES].map((q, i) => (
                <div key={i} style={{
                  flexShrink: 0, width: 290,
                  background: "var(--surface)",
                  border: "1px solid var(--border)",
                  borderRadius: 18, padding: "18px 22px",
                  display: "flex", flexDirection: "column", gap: 14,
                }}>
                  <div style={{
                    fontFamily: "'Instrument Serif', Georgia, serif",
                    fontSize: 15, fontStyle: "italic",
                    color: "var(--text-med)", lineHeight: 1.6,
                    flex: 1,
                  }}>
                    "{q.text}"
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{
                      padding: "3px 10px", borderRadius: 100,
                      background: `${q.color}18`, color: q.color,
                      fontSize: 11, fontWeight: 700, fontFamily: "'DM Sans', sans-serif",
                      border: `1px solid ${q.color}30`,
                    }}>
                      {q.company}
                    </span>
                    {q.city && (
                      <span style={{ fontSize: 12, color: "var(--text-subtle)", fontFamily: "'DM Sans', sans-serif" }}>
                        📍 {q.city}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <HowItWorks color={selectedCity.color} />
        <WhyInternNest color={selectedCity.color} />
        <div style={{ margin: "72px 0 28px" }}>
          <SectionTitle color={selectedCity.color} eyebrow="Explore" title={`Housing, neighborhoods & people in ${selectedCity.name}`} />
        </div>

        {/* Two-column layout: sidebar + content */}
        <div className="inn-layout" style={{ display: "flex", gap: 24, alignItems: "flex-start" }}>

          {/* Left: City Sidebar (a scrollable row of cities on phones) */}
          <div className="inn-sidebar" style={{ width: 210, flexShrink: 0 }}>
            <div className="inn-sidebar-inner" style={{ position: "sticky", top: 24 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-subtle)", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 12, paddingLeft: 2 }}>
                Select City
              </div>
              <div className="inn-citylist" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {citiesData.map((city, i) => (
                  <CityCard
                    key={city.id}
                    city={city}
                    isSelected={selectedCity.id === city.id}
                    onClick={() => {
                      setSelectedCity(city);
                      setFilter("All");
                      setSearchQuery("");
                      setPriceFilter("");
                      setTransportFilter("All");
                      setNeighborhoodFilter("All");
                      setHighlightedListingId(null);
                      setSearchPin(null);
                    }}
                    index={i}
                    sidebar
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Right: Main content */}
          <div style={{ flex: 1, minWidth: 0, width: "100%" }}>

        {/* City Stats Bar */}
        <div style={{
          display: "flex", gap: 16, marginBottom: 32, flexWrap: "wrap",
          animation: "fadeSlideUp 0.5s ease 0.2s both",
        }}>
          {[
            { label: "Avg Rent", value: `$${selectedCity.avgRent}/mo`, icon: "💰" },
            { label: "Listings", value: listingsLoading ? "…" : listingsFailed ? "—" : showingExamples ? "Opening soon" : filteredListings.length, icon: "🏠" },
            { label: "Groups", value: (interestGroupsData[selectedCity.id] || []).length, icon: "👥" },
          ].map((stat) => (
            <div key={stat.label} style={{
              flex: 1, minWidth: 140, background: "var(--surface)", borderRadius: 16,
              padding: "16px 20px", border: "1px solid var(--border-subtle)",
              display: "flex", alignItems: "center", gap: 12,
            }}>
              <span style={{ fontSize: 22 }}>{stat.icon}</span>
              <div>
                <div style={{ fontSize: 12, color: "var(--text-subtle)", marginBottom: 2 }}>{stat.label}</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: selectedCity.color, transition: "color 0.5s ease" }}>{stat.value}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="inn-tabs" style={{
          display: "flex", gap: 6, marginBottom: 28,
          background: "var(--surface)", borderRadius: 16, padding: 5,
          border: "1px solid var(--border-subtle)", width: "fit-content",
        }}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: "10px 22px", borderRadius: 12, border: "none",
                background: activeTab === tab.id ? selectedCity.color : "transparent",
                color: activeTab === tab.id ? "#fff" : "var(--text-muted)",
                fontSize: 14, fontWeight: 600, cursor: "pointer",
                fontFamily: "'DM Sans', sans-serif",
                transition: "all 0.3s ease",
                display: "flex", alignItems: "center", gap: 8,
              }}
            >
              <span>{tab.icon}</span> {tab.label}
              {tab.id === "housing" && savedListingIds.length > 0 && (
                <span style={{
                  background: activeTab === "housing" ? "rgba(255,255,255,0.25)" : `${selectedCity.color}20`,
                  color: activeTab === "housing" ? "#fff" : selectedCity.color,
                  borderRadius: 100, fontSize: 11, fontWeight: 700,
                  padding: "1px 7px", lineHeight: "18px",
                }}>
                  {savedListingIds.length}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* === HOUSING TAB === */}
        {activeTab === "housing" && (
          <section key={selectedCity.id + "-housing"} id="housing-section" style={{ scrollMarginTop: 20 }}>
            {/* Filter panel */}
            <div className="inn-filters" style={{
              background: "var(--surface)", border: "1px solid var(--border-subtle)",
              borderRadius: 18, padding: "16px 20px", marginBottom: 20,
            }}>
              {/* Office: the starting point for everything below */}
              <div style={{ marginBottom: 16, paddingBottom: 16, borderBottom: "1px solid var(--border-subtle)" }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text)", fontFamily: "'DM Sans', sans-serif", marginBottom: 4 }}>
                  🏢 Where&apos;s your internship?
                </div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 10 }}>
                  We&apos;ll show the places closest to your office first, with commute estimates.
                </div>
                <form onSubmit={lookUpOffice} style={{ display: "flex", gap: 8 }}>
                  <input
                    type="text"
                    placeholder="Office address or company, e.g. 1 Hacker Way"
                    value={officeQuery}
                    onChange={(e) => setOfficeQuery(e.target.value)}
                    style={{
                      flex: 1, padding: "10px 16px", borderRadius: 12,
                      border: "1px solid var(--input-border)", background: "var(--input-bg)",
                      color: "var(--text)", fontSize: 14, fontFamily: "'DM Sans', sans-serif", outline: "none", minWidth: 0,
                    }}
                  />
                  <button type="submit" disabled={officeBusy || officeQuery.trim().length < 3} style={{
                    padding: "10px 18px", borderRadius: 12, border: "none", background: selectedCity.color, color: "#fff",
                    fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
                    opacity: officeBusy || officeQuery.trim().length < 3 ? 0.6 : 1,
                  }}>{officeBusy ? "Finding…" : "Set office"}</button>
                </form>
                {officeError && <div style={{ fontSize: 12, color: "#f0b34a", marginTop: 8 }}>{officeError}</div>}
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
                  {(OFFICES[selectedCity.id] || []).map((o) => (
                    <button key={o.label} onClick={() => chooseOffice(o)} style={{
                      padding: "5px 12px", borderRadius: 100, cursor: "pointer",
                      border: office?.label === o.label ? "none" : "1px solid var(--input-border)",
                      background: office?.label === o.label ? `${selectedCity.color}22` : "transparent",
                      color: office?.label === o.label ? selectedCity.color : "var(--text-muted)",
                      fontSize: 12, fontWeight: 600, fontFamily: "'DM Sans', sans-serif",
                    }}>{o.label}</button>
                  ))}
                </div>
                {office && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: selectedCity.color }}>📍 {office.label}</span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-subtle)", letterSpacing: "0.08em", textTransform: "uppercase", marginLeft: 6 }}>Within</span>
                    {RADIUS_CHOICES_MILES.map((r) => (
                      <button key={r} onClick={() => setRadiusMiles(r)} style={{
                        padding: "4px 11px", borderRadius: 100, cursor: "pointer",
                        border: radiusMiles === r ? "none" : "1px solid var(--input-border)",
                        background: radiusMiles === r ? `${selectedCity.color}22` : "transparent",
                        color: radiusMiles === r ? selectedCity.color : "var(--text-muted)",
                        fontSize: 12, fontWeight: 600, fontFamily: "'DM Sans', sans-serif",
                      }}>{r} mi</button>
                    ))}
                    <button onClick={() => chooseOffice(null)} style={{
                      background: "none", border: "none", color: "var(--text-subtle)", fontSize: 12, cursor: "pointer",
                      fontFamily: "'DM Sans', sans-serif", textDecoration: "underline",
                    }}>Clear</button>
                  </div>
                )}
              </div>

              {/* Search */}
              <input
                type="text"
                placeholder={`Search listings or address in ${selectedCity.name}…`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  width: "100%", padding: "10px 16px", borderRadius: 12,
                  border: "1px solid var(--input-border)", background: "var(--input-bg)",
                  color: "var(--text)", fontSize: 14, fontFamily: "'DM Sans', sans-serif",
                  outline: "none", marginBottom: 14, boxSizing: "border-box",
                }}
              />
              {searchPin && (
                <div style={{ marginBottom: 10, fontSize: 12, color: selectedCity.color, fontWeight: 600, fontFamily: "'DM Sans', sans-serif" }}>
                  📍 Showing "{searchPin.label}" on map
                </div>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {/* Size */}
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-subtle)", letterSpacing: "0.08em", textTransform: "uppercase", width: 56, flexShrink: 0 }}>Size</span>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {["All", "Studio", "1 Bedroom", "2 Bedroom", "Shared Room"].map((f) => (
                      <button key={f} onClick={() => setFilter(f)} style={{
                        padding: "6px 14px", borderRadius: 100, cursor: "pointer",
                        border: filter === f ? "none" : "1px solid var(--input-border)",
                        background: filter === f ? `${selectedCity.color}22` : "transparent",
                        color: filter === f ? selectedCity.color : "var(--text-muted)",
                        fontSize: 12, fontWeight: 600, fontFamily: "'DM Sans', sans-serif", transition: "all 0.15s ease",
                      }}>{f === "All" ? "Any" : f}</button>
                    ))}
                  </div>
                </div>

                {/* Area */}
                {neighborhoods.length > 1 && (
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-subtle)", letterSpacing: "0.08em", textTransform: "uppercase", width: 56, flexShrink: 0 }}>Area</span>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {["All", ...neighborhoods].map((n) => (
                        <button key={n} onClick={() => setNeighborhoodFilter(n)} style={{
                          padding: "6px 14px", borderRadius: 100, cursor: "pointer",
                          border: neighborhoodFilter === n ? "none" : "1px solid var(--input-border)",
                          background: neighborhoodFilter === n ? `${selectedCity.color}22` : "transparent",
                          color: neighborhoodFilter === n ? selectedCity.color : "var(--text-muted)",
                          fontSize: 12, fontWeight: 600, fontFamily: "'DM Sans', sans-serif", transition: "all 0.15s ease",
                        }}>{n === "All" ? "Any" : n}</button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Budget */}
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-subtle)", letterSpacing: "0.08em", textTransform: "uppercase", width: 56, flexShrink: 0 }}>Budget</span>
                  <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                    <span style={{ position: "absolute", left: 12, fontSize: 12, fontWeight: 600, color: priceFilter ? selectedCity.color : "var(--text-muted)", pointerEvents: "none" }}>$</span>
                    <input type="number" min="0" step="50" placeholder="Max /mo" value={priceFilter} onChange={(e) => setPriceFilter(e.target.value)} style={{
                      padding: "6px 32px 6px 22px", borderRadius: 100, width: 150, outline: "none",
                      border: priceFilter ? "none" : "1px solid var(--input-border)",
                      background: priceFilter ? `${selectedCity.color}22` : "transparent",
                      color: priceFilter ? selectedCity.color : "var(--text-muted)",
                      fontSize: 12, fontWeight: 600, fontFamily: "'DM Sans', sans-serif",
                    }} />
                    {priceFilter && (
                      <button onClick={() => setPriceFilter("")} style={{ position: "absolute", right: 10, background: "none", border: "none", color: selectedCity.color, fontSize: 14, cursor: "pointer", lineHeight: 1, padding: 0 }}>×</button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Listing count + clear highlight */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
              <span style={{ fontSize: 13, color: "var(--text-subtle)", fontFamily: "'DM Sans', sans-serif" }}>
                {nearbyListings.length} {showingExamples ? "example" : "listing"}{nearbyListings.length !== 1 ? "s" : ""}{office ? ` near ${office.label}` : ""}
              </span>
              {office && outsideCount > 0 && (
                <button onClick={() => setShowOutside(v => !v)} style={{
                  background: "none", border: "none", color: selectedCity.color, fontSize: 12, fontWeight: 600,
                  cursor: "pointer", fontFamily: "'DM Sans', sans-serif", textDecoration: "underline",
                }}>{showOutside ? `Hide ${outsideCount} farther than ${radiusMiles} mi` : `Show ${outsideCount} farther than ${radiusMiles} mi`}</button>
              )}
              {highlightedListingId && (
                <button
                  onClick={() => setHighlightedListingId(null)}
                  style={{
                    background: `${selectedCity.color}18`, border: `1px solid ${selectedCity.color}30`,
                    color: selectedCity.color, borderRadius: 100, padding: "3px 10px",
                    fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
                  }}
                >
                  Clear selection ×
                </button>
              )}
            </div>

            {/* Listings + Map side by side */}
            <div className="inn-cols" style={{ display: "flex", gap: 20, alignItems: "flex-start" }}>

              {/* Listings column */}
              <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }}>
                {(() => {
                  const guideNames = new Set(
                    ((NEIGHBORHOODS[neighborhoodKey(selectedCity.id)] || {}).neighborhoods || []).map(n => n.name)
                  );
                  const examplesNote = showingExamples && displayListings.length > 0 && (
                    <div key="examples-note" role="note" style={{ padding: "18px 20px", borderRadius: 18, border: `1px solid ${selectedCity.color}40`, background: `${selectedCity.color}0d`, color: "var(--text)", fontSize: 14, lineHeight: 1.55 }}>
                      {listingsFailed
                        ? <><b>We couldn&apos;t load listings right now.</b> Check your connection and refresh. Meanwhile, these examples show what a listing looks like; they aren&apos;t real places.</>
                        : <><b>Preview:</b> real listings in {selectedCity.name} open soon. These examples show what a listing looks like; they aren&apos;t real places.</>}
                      <WaitlistForm cityId={selectedCity.id} cityName={selectedCity.name} color={selectedCity.color} />
                    </div>
                  );
                  return displayListings.length > 0 ? [examplesNote, ...displayListings.map((l, i) => (
                    <ListingCard key={l.id} listing={l} cityColor={selectedCity.color} index={i} isHighlighted={l.id === highlightedListingId} onSelect={setHighlightedListingId} isSaved={savedListingIds.includes(l.id)} onToggleSave={toggleSaved} onNeighborhoodClick={l.neighborhood && guideNames.has(l.neighborhood) ? handleNeighborhoodClick : undefined} onContact={setContactFor} office={office} />
                  ))] : (
                    <div style={{
                      textAlign: "center", padding: 60, color: "var(--text-muted)",
                      fontSize: 16, borderRadius: 20, border: "1px dashed var(--border)",
                    }}>
                      {listingsLoading
                        ? <span role="status">Loading listings…</span>
                        : office && outsideCount > 0
                        ? `No listings within ${radiusMiles} mi of ${office.label}. Try a bigger radius.`
                        : `No listings in ${selectedCity.name} yet. Get notified when it opens, or be the first to list your place.`}
                      {!listingsLoading && !(office && outsideCount > 0) && <WaitlistForm cityId={selectedCity.id} cityName={selectedCity.name} color={selectedCity.color} />}
                    </div>
                  );
                })()}

                {/* Post CTA */}
                <div style={{
                  marginTop: 8, padding: 28, borderRadius: 20,
                  background: `linear-gradient(135deg, ${selectedCity.color}15, ${selectedCity.color}05)`,
                  border: `1px solid ${selectedCity.color}25`,
                  textAlign: "center",
                }}>
                  <div style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 22, marginBottom: 8, color: "var(--text)" }}>
                    Subleasing your place?
                  </div>
                  <div style={{ fontSize: 14, color: "var(--text-muted)", marginBottom: 18 }}>
                    Help fellow interns find housing in {selectedCity.name}
                  </div>
                  <button onClick={() => (window.location.href = "/list")} style={{
                    padding: "12px 32px", borderRadius: 100, border: "none",
                    background: selectedCity.color, color: "#fff", fontSize: 15,
                    fontWeight: 600, cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
                  }}>
                    + List your place
                  </button>
                </div>
              </div>

              {/* Map column — sticky, only for cities with coordinates */}
              {hasMapData && (
                <div className="inn-map" style={{ width: 400, flexShrink: 0 }}>
                  <div style={{ position: "sticky", top: 24 }}>
                    <ApartmentMap
                      listings={nearbyListings}
                      cityColor={selectedCity.color}
                      darkMode={darkMode}
                      cityId={selectedCity.id}
                      onSelectListing={setHighlightedListingId}
                      highlightedListingId={highlightedListingId}
                      searchPin={searchPin}
                      transitStops={TRANSIT_STOPS[selectedCity.id] || []}
                      cityCenter={[selectedCity.lat, selectedCity.lng]}
                      office={office}
                      radiusMiles={radiusMiles}
                    />
                  </div>
                </div>
              )}

            </div>
          </section>
        )}

        {/* === NEIGHBORHOODS TAB === */}
        {activeTab === "neighborhoods" && (() => {
          const cityNeighborhoods = (NEIGHBORHOODS[neighborhoodKey(selectedCity.id)] || {}).neighborhoods || [];
          return (
            <section key={selectedCity.id + "-neighborhoods"}>
              <div style={{
                marginBottom: 24, padding: 20, borderRadius: 16,
                background: `${selectedCity.color}10`, border: `1px solid ${selectedCity.color}20`,
                display: "flex", justifyContent: "space-between", alignItems: "center",
              }}>
                <span style={{ fontSize: 15, color: "var(--text-med)" }}>
                  🏙️ Neighborhood guide for <strong style={{ color: selectedCity.color }}>{selectedCity.name}</strong> — scored by commute, safety, cost & walkability
                </span>
                {activeNeighborhood && (
                  <button
                    onClick={() => setActiveNeighborhood(null)}
                    style={{
                      background: `${selectedCity.color}18`, border: `1px solid ${selectedCity.color}30`,
                      color: selectedCity.color, borderRadius: 100, padding: "3px 10px",
                      fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "'DM Sans', sans-serif", flexShrink: 0,
                    }}
                  >
                    Clear ×
                  </button>
                )}
              </div>

              {cityNeighborhoods.length === 0 ? (
                <div style={{ textAlign: "center", padding: 60, color: "var(--text-muted)", fontSize: 16, borderRadius: 20, border: "1px dashed var(--border)" }}>
                  Neighborhood guide coming soon for {selectedCity.name}.
                </div>
              ) : (
                <div className="inn-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))", gap: 20 }}>
                  {cityNeighborhoods.map((n, i) => (
                    <NeighborhoodCard
                      key={n.name}
                      n={n}
                      index={i}
                      cityColor={selectedCity.color}
                      isHighlighted={activeNeighborhood === n.name}
                    />
                  ))}
                </div>
              )}
            </section>
          );
        })()}

        {/* === TRANSPORT TAB === */}
        {activeTab === "transport" && (
          <section key={selectedCity.id + "-transport"}>
            <div style={{
              marginBottom: 24, padding: 20, borderRadius: 16,
              background: `${selectedCity.color}10`, border: `1px solid ${selectedCity.color}20`,
            }}>
              <span style={{ fontSize: 15, color: "var(--text-med)" }}>
                🗺️ Getting around <strong style={{ color: selectedCity.color }}>{selectedCity.name}</strong> — curated transit tips from past interns
              </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {(transportData[selectedCity.id] || []).map((t, i) => (
                <TransportCard key={t.mode} t={t} index={i} cityColor={selectedCity.color} />
              ))}
            </div>
          </section>
        )}

        {/* === COMMUNITY TAB === */}
        {activeTab === "community" && (
          <section key={selectedCity.id + "-community"}>
            <div style={{
              marginBottom: 24, padding: 20, borderRadius: 16,
              background: `${selectedCity.color}10`, border: `1px solid ${selectedCity.color}20`,
            }}>
              <span style={{ fontSize: 15, color: "var(--text-med)" }}>
                🎉 Connect with other interns in <strong style={{ color: selectedCity.color }}>{selectedCity.name}</strong>
              </span>
            </div>

            {isVerifiedIntern || (!supabase && me) ? (
              <a href={process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID ? "/profile#discord" : DISCORD_INVITE} target={process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID ? undefined : "_blank"} rel="noreferrer" style={{
                display: "flex", alignItems: "center", gap: 16, textDecoration: "none",
                marginBottom: 24, padding: 22, borderRadius: 18,
                background: "linear-gradient(135deg, rgba(88,101,242,0.18), rgba(88,101,242,0.06))",
                border: "1px solid rgba(88,101,242,0.4)",
              }}>
                <span style={{ fontSize: 34 }}>💬</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 20, color: "var(--text)" }}>
                    Join the InternNest Discord
                  </div>
                  <div style={{ fontSize: 14, color: "var(--text-muted)", marginTop: 2 }}>
                    {selectedCity.name} channels for housing, roommates, transit &amp; meetups.
                  </div>
                </div>
                <span style={{ padding: "10px 22px", borderRadius: 100, background: "#5865F2", color: "#fff", fontSize: 14, fontWeight: 600, whiteSpace: "nowrap", flexShrink: 0 }}>
                  Join →
                </span>
              </a>
            ) : (
              <a href="/signup" style={{
                display: "flex", alignItems: "center", gap: 16, textDecoration: "none",
                marginBottom: 24, padding: 22, borderRadius: 18,
                background: "var(--surface)", border: "1px solid var(--border)",
              }}>
                <span style={{ fontSize: 34 }}>🔒</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 20, color: "var(--text)" }}>
                    Discord: students only
                  </div>
                  <div style={{ fontSize: 14, color: "var(--text-muted)", marginTop: 2 }}>
                    Sign up with your school email to unlock your city&apos;s channels.
                  </div>
                </div>
                <span style={{ padding: "10px 22px", borderRadius: 100, background: selectedCity.color, color: "#fff", fontSize: 14, fontWeight: 600, whiteSpace: "nowrap", flexShrink: 0 }}>
                  Verify →
                </span>
              </a>
            )}

            <a href="/connect" style={{
              display: "flex", alignItems: "center", gap: 16, textDecoration: "none",
              marginBottom: 24, padding: 22, borderRadius: 18,
              background: `linear-gradient(135deg, ${selectedCity.color}18, ${selectedCity.color}06)`,
              border: `1px solid ${selectedCity.color}30`,
            }}>
              <span style={{ fontSize: 34 }}>🤝</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 20, color: "var(--text)" }}>
                  Find your people
                </div>
                <div style={{ fontSize: 14, color: "var(--text-muted)", marginTop: 2 }}>
                  Meet other students interning at your company &amp; in {selectedCity.name}.
                </div>
              </div>
              <span style={{ padding: "10px 22px", borderRadius: 100, background: selectedCity.color, color: "#fff", fontSize: 14, fontWeight: 600, whiteSpace: "nowrap", flexShrink: 0 }}>
                Browse →
              </span>
            </a>

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {[...(interestGroupsData[selectedCity.id] || []), ...localGroups.filter(g => g.cityId === selectedCity.id)].map((g, i) => (
                <GroupCard key={(g.id || g.name) + i} g={g} index={i} cityColor={selectedCity.color} joined={!!g.id && joinedGroupIds.includes(g.id)} onJoin={joinGroup} />
              ))}
            </div>

            <div style={{
              marginTop: 32, padding: 28, borderRadius: 20,
              background: `linear-gradient(135deg, ${selectedCity.color}15, ${selectedCity.color}05)`,
              border: `1px solid ${selectedCity.color}25`,
              textAlign: "center",
            }}>
              <div style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 22, marginBottom: 8, color: "var(--text)" }}>
                Don't see your vibe?
              </div>
              <div style={{ fontSize: 14, color: "var(--text-muted)", marginBottom: 18 }}>
                Start a new group and find your people
              </div>
              <button onClick={() => setShowAddGroup(true)} style={{
                padding: "12px 32px", borderRadius: 100, border: "none",
                background: selectedCity.color, color: "#fff", fontSize: 15,
                fontWeight: 600, cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
              }}>
                + Create a Group
              </button>
            </div>
          </section>
        )}

          </div>{/* end right content */}
        </div>{/* end two-column layout */}

        {/* Footer */}
        <LandlordBand color={selectedCity.color} />

        <footer style={{
          marginTop: 64, paddingTop: 32, paddingBottom: 40,
          borderTop: "1px solid var(--border-subtle)",
          display: "flex", justifyContent: "space-between", alignItems: "center",
          flexWrap: "wrap", gap: 16,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{
              width: 32, height: 32, borderRadius: 10,
              background: `linear-gradient(135deg, ${selectedCity.color}, ${selectedCity.color}80)`,
              display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16,
            }}>
              ⌂
            </div>
            <span style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 18, color: "var(--text)" }}>InternNest</span>
          </div>
          <div style={{ fontSize: 13, color: "var(--text-subtle)", display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
            <a href="/connect" style={{ color: "var(--text-subtle)", textDecoration: "none" }}>Roommates</a>
            <a href="/pricing" style={{ color: "var(--text-subtle)", textDecoration: "none" }}>For landlords</a>
            <a href="/list" style={{ color: "var(--text-subtle)", textDecoration: "none" }}>List your place</a>
            <a href="/built" style={{ color: "var(--text-subtle)", textDecoration: "none" }}>How it's built</a>
            <a href="/terms" style={{ color: "var(--text-subtle)", textDecoration: "none" }}>Terms</a>
            <a href="/privacy" style={{ color: "var(--text-subtle)", textDecoration: "none" }}>Privacy</a>
            <span>© 2026 InternNest · Built for interns, by interns</span>
          </div>
        </footer>
      </div>

      {/* Contact Modal */}
      {contactFor && (
        <div onClick={() => { setContactFor(null); setContactSent(false); setContactMsg(""); setContactError(""); }} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: "#141420", border: "1px solid var(--border)", borderRadius: 22, padding: 28, maxWidth: 420, width: "100%", color: "var(--text)" }}>
            {contactSent ? (
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: 36 }}>✅</div>
                <div style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 22, marginTop: 8 }}>Message sent!</div>
                <div style={{ fontSize: 14, color: "var(--text-muted)", marginTop: 8, lineHeight: 1.5 }}>
                  {contactFor.poster} will see your message and can reply in your InternNest inbox.
                </div>
                <button onClick={() => { setContactFor(null); setContactSent(false); setContactMsg(""); setContactError(""); }} style={{ marginTop: 18, padding: "10px 24px", borderRadius: 100, border: "none", background: selectedCity.color, color: "#fff", fontWeight: 600, cursor: "pointer", fontFamily: "'DM Sans', sans-serif" }}>Done</button>
              </div>
            ) : (
              <>
                <div style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 22, marginBottom: 4 }}>Contact {contactFor.poster}</div>
                <div style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 16 }}>About &ldquo;{contactFor.title}&rdquo;{contactFor.posterCompany ? ` · ${contactFor.posterCompany}` : ""}</div>
                {canMessageListing(contactFor.id) && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
                    {QUICK_QUESTIONS.slice(0, 4).map((q) => (
                      <button key={q} type="button" onClick={() => setContactMsg((m) => (m.includes(q) ? m : `${m.trim()}\n${q}`.trim()))}
                        style={{ padding: "5px 10px", borderRadius: 100, border: "1px solid var(--border)", background: "transparent", color: "var(--text-muted)", fontSize: 12, cursor: "pointer", fontFamily: "'DM Sans', sans-serif" }}>
                        + {q}
                      </button>
                    ))}
                  </div>
                )}
                <textarea value={contactMsg} onChange={e => setContactMsg(e.target.value)} placeholder="Hi! I'm an intern interested in your place — is it still available?" style={{ width: "100%", minHeight: 100, padding: 14, borderRadius: 12, background: "var(--input-bg)", border: "1px solid var(--input-border)", color: "var(--text)", fontFamily: "'DM Sans', sans-serif", fontSize: 14, resize: "vertical", outline: "none" }} />
                {!canMessageListing(contactFor.id) && (
                  <div style={{ fontSize: 13, color: "#f0b34a", marginBottom: 10, lineHeight: 1.5 }}>
                    {contactFor.link
                      ? "This is an external listing. Contact the poster through its original site."
                      : "Messaging isn't available for this sample listing."}
                  </div>
                )}
                {contactError && <div style={{ fontSize: 13, color: "#ff6b6b", marginTop: 10, lineHeight: 1.5 }}>{contactError}</div>}
                <button
                  onClick={async () => {
                    setContactError("");
                    try {
                      const result = await messageListingOwner(contactFor.id, contactMsg);
                      if (result.ok) window.location.href = `/inbox?c=${result.conversationId}`;
                      else if (result.reason === "sign_in") window.location.href = "/signup";
                      else setContactError(result.message ?? "Couldn't send your message.");
                    } catch (err) {
                      setContactError(err instanceof Error ? err.message : "Couldn't send your message. Please try again.");
                    }
                  }}
                  disabled={!contactMsg.trim() || !canMessageListing(contactFor.id)}
                  style={{ marginTop: 14, width: "100%", padding: 13, borderRadius: 100, border: "none", background: selectedCity.color, color: "#fff", fontSize: 15, fontWeight: 700, cursor: contactMsg.trim() && canMessageListing(contactFor.id) ? "pointer" : "not-allowed", opacity: contactMsg.trim() && canMessageListing(contactFor.id) ? 1 : 0.5, fontFamily: "'DM Sans', sans-serif" }}
                >
                  Send message
                </button>
                <div style={{ fontSize: 12, color: "var(--text-subtle)", marginTop: 10, textAlign: "center", lineHeight: 1.5 }}>
                  Students only. ⚠️ Never send money (Zelle/Venmo/wire) before seeing and verifying the place in person.
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Coming Soon Modal */}
      {showComingSoon && (
        <div onClick={() => setShowComingSoon(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 24, padding: "40px 36px", maxWidth: 380, width: "100%", textAlign: "center", boxShadow: "0 24px 60px rgba(0,0,0,0.15)" }}>
            <div style={{ fontSize: 40, marginBottom: 16 }}>🚀</div>
            <div style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 24, color: "#111", marginBottom: 10 }}>Coming Soon</div>
            <div style={{ fontSize: 15, color: "#6b7280", lineHeight: 1.6, marginBottom: 28 }}>We'll have this feature ready shortly! Stay tuned.</div>
            <button onClick={() => setShowComingSoon(false)} style={{ padding: "11px 32px", borderRadius: 100, border: "none", background: selectedCity.color, color: "#fff", fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "'DM Sans', sans-serif" }}>Got it</button>
          </div>
        </div>
      )}

      {/* Add Listing Modal */}
      {/* Add Group Modal */}
      {showAddGroup && (() => {
        const inputStyle = { padding: "9px 14px", borderRadius: 10, border: "1px solid #e2e5ea", background: "#f7f8fa", color: "#111", fontSize: 14, fontFamily: "'DM Sans', sans-serif", outline: "none", width: "100%", boxSizing: "border-box" };
        const field = (label, key, type = "text", opts = {}) => (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: "#6b7280", textTransform: "uppercase", letterSpacing: "0.07em" }}>{label}</label>
            {opts.select ? (
              <select value={addGroupForm[key]} onChange={e => setAddGroupForm(f => ({ ...f, [key]: e.target.value }))} style={inputStyle}>
                {opts.select.map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : (
              <input type={type} value={addGroupForm[key]} onChange={e => setAddGroupForm(f => ({ ...f, [key]: e.target.value }))} placeholder={opts.placeholder || ""} style={inputStyle} />
            )}
          </div>
        );
        const EMOJI_OPTIONS = ["👥", "🏀", "🎮", "🍕", "🎵", "🏋️", "🚴", "🎨", "📚", "🧳", "🌮", "🎯", "🏖️", "🎲", "💻", "🌿"];
        const handleSubmit = async (e) => {
          e.preventDefault();
          if (supabase) {
            if (!isVerifiedIntern) { window.location.href = "/signup"; return; }
            if (addGroupForm.name.trim().length < 3) return;
            if (addGroupForm.link && !addGroupForm.link.startsWith("https://")) { window.alert("Group links must start with https://"); return; }
            const { data: created, error } = await supabase.from("community_groups").insert({
              city_id: selectedCity.id, name: addGroupForm.name.trim(), category: addGroupForm.category,
              emoji: addGroupForm.emoji, link: addGroupForm.link || null,
            }).select("id").single();
            if (error) { window.alert(error.message); return; }
            await supabase.from("group_members").insert({ group_id: created.id });
            setJoinedGroupIds(ids => [...ids, created.id]);
            await reloadGroups();
            setShowAddGroup(false);
            setAddGroupForm({ name: "", category: "Social", emoji: "👥", link: "", creator: "", creatorCompany: "" });
            return;
          }
          if (!addGroupForm.name || !addGroupForm.creator) return;
          const newGroup = {
            cityId: selectedCity.id,
            name: addGroupForm.name,
            category: addGroupForm.category,
            emoji: addGroupForm.emoji,
            link: addGroupForm.link || undefined,
            members: 1,
            creator: addGroupForm.creator,
          };
          setLocalGroups(prev => [...prev, newGroup]);
          setShowAddGroup(false);
          setAddGroupForm({ name: "", category: "Social", emoji: "👥", link: "", creator: "", creatorCompany: "" });
        };
        return (
          <div onClick={e => e.target === e.currentTarget && setShowAddGroup(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
            <div style={{ background: "#fff", borderRadius: 24, padding: 32, width: "100%", maxWidth: 460, maxHeight: "90vh", overflowY: "auto", boxShadow: "0 24px 60px rgba(0,0,0,0.18)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
                <div style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 22, color: "#111" }}>Create a Group in {selectedCity.name}</div>
                <button onClick={() => setShowAddGroup(false)} style={{ background: "none", border: "none", fontSize: 22, cursor: "pointer", color: "#9ca3af", lineHeight: 1, padding: 4 }}>×</button>
              </div>
              <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                {field("Group Name *", "name", "text", { placeholder: "e.g. SF Hiking Crew" })}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  {field("Category", "category", "text", { select: ["Social", "Sports", "Tech", "Food & Drink", "Arts", "Fitness", "Gaming", "Music", "Professional", "Other"] })}
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <label style={{ fontSize: 11, fontWeight: 700, color: "#6b7280", textTransform: "uppercase", letterSpacing: "0.07em" }}>Emoji</label>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {EMOJI_OPTIONS.map(em => (
                        <button key={em} type="button" onClick={() => setAddGroupForm(f => ({ ...f, emoji: em }))} style={{
                          width: 36, height: 36, borderRadius: 8, border: addGroupForm.emoji === em ? `2px solid ${selectedCity.color}` : "1px solid #e2e5ea",
                          background: addGroupForm.emoji === em ? `${selectedCity.color}15` : "#f7f8fa",
                          fontSize: 18, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
                        }}>{em}</button>
                      ))}
                    </div>
                  </div>
                </div>
                {field("Group Link (Discord, Slack, WhatsApp…)", "link", "url", { placeholder: "https://discord.gg/..." })}
                {!supabase && (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    {field("Your Name *", "creator", "text", { placeholder: "Alex R." })}
                    {field("Company / Employer", "creatorCompany", "text", { placeholder: "Google" })}
                  </div>
                )}
                <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
                  <button type="button" onClick={() => setShowAddGroup(false)} style={{ flex: 1, padding: "12px 0", borderRadius: 100, border: "1px solid #e2e5ea", background: "#f7f8fa", color: "#6b7280", fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "'DM Sans', sans-serif" }}>Cancel</button>
                  <button type="submit" style={{ flex: 2, padding: "12px 0", borderRadius: 100, border: "none", background: selectedCity.color, color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer", fontFamily: "'DM Sans', sans-serif" }}>Create Group</button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {showAddListing && (() => {
        const inputStyle = { padding: "9px 14px", borderRadius: 10, border: "1px solid #e2e5ea", background: "#f7f8fa", color: "#111", fontSize: 14, fontFamily: "'DM Sans', sans-serif", outline: "none", width: "100%", boxSizing: "border-box" };
        const field = (label, key, type = "text", opts = {}) => (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: "#6b7280", textTransform: "uppercase", letterSpacing: "0.07em" }}>{label}</label>
            {opts.select ? (
              <select value={addForm[key]} onChange={e => setAddForm(f => ({ ...f, [key]: e.target.value }))} style={inputStyle}>
                {opts.select.map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : (
              <input type={type} value={addForm[key]} onChange={e => setAddForm(f => ({ ...f, [key]: e.target.value }))} placeholder={opts.placeholder || ""} style={inputStyle} />
            )}
          </div>
        );
        const handleSubmit = (e) => {
          e.preventDefault();
          if (!addForm.title || !addForm.price || !addForm.poster) return;
          const newListing = {
            id: Date.now(),
            cityId: selectedCity.id,
            title: addForm.title,
            type: addForm.type,
            price: parseInt(addForm.price) || 0,
            dates: addForm.dates || "Jun 1 – Aug 31",
            neighborhood: addForm.neighborhood || undefined,
            link: addForm.link || undefined,
            poster: addForm.poster,
            posterCompany: addForm.posterCompany || "",
            amenities: addForm.amenities ? addForm.amenities.split(",").map(s => s.trim()).filter(Boolean) : [],
            verified: false,
            img: "🏠",
          };
          setLocalListings(prev => [...prev, newListing]);
          setShowAddListing(false);
          setAddForm({ title: "", type: "Studio", price: "", dates: "Jun 1 – Aug 31", neighborhood: "", link: "", poster: "", posterCompany: "", amenities: "" });
        };
        return (
          <div onClick={e => e.target === e.currentTarget && setShowAddListing(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
            <div style={{ background: "#fff", borderRadius: 24, padding: 32, width: "100%", maxWidth: 500, maxHeight: "90vh", overflowY: "auto", boxShadow: "0 24px 60px rgba(0,0,0,0.18)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
                <div style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 22, color: "#111" }}>Post a Listing in {selectedCity.name}</div>
                <button onClick={() => setShowAddListing(false)} style={{ background: "none", border: "none", fontSize: 22, cursor: "pointer", color: "#9ca3af", lineHeight: 1, padding: 4 }}>×</button>
              </div>
              <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                {field("Title *", "title", "text", { placeholder: "e.g. Chelsea Studio near Google" })}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  {field("Type", "type", "text", { select: ["Studio", "1 Bedroom", "2 Bedroom", "Shared Room"] })}
                  {field("Price / mo *", "price", "number", { placeholder: "2500" })}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  {field("Dates", "dates", "text", { placeholder: "Jun 1 – Aug 31" })}
                  {field("Neighborhood", "neighborhood", "text", { placeholder: "e.g. Chelsea" })}
                </div>
                {field("Listing URL (optional)", "link", "url", { placeholder: "https://..." })}
                {field("Amenities (comma-separated)", "amenities", "text", { placeholder: "WiFi, AC, Gym, 5 min to office" })}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  {field("Your Name *", "poster", "text", { placeholder: "Alex R." })}
                  {field("Company / Employer", "posterCompany", "text", { placeholder: "Google" })}
                </div>
                <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
                  <button type="button" onClick={() => setShowAddListing(false)} style={{ flex: 1, padding: "12px 0", borderRadius: 100, border: "1px solid #e2e5ea", background: "#f7f8fa", color: "#6b7280", fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "'DM Sans', sans-serif" }}>Cancel</button>
                  <button type="submit" style={{ flex: 2, padding: "12px 0", borderRadius: 100, border: "none", background: selectedCity.color, color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer", fontFamily: "'DM Sans', sans-serif" }}>Post Listing</button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
