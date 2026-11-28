// One brand color for every page outside the city view (the home page tints itself with the selected city's color).
export const ACCENT = "#FF6B35";
export const ACCENT_SOFT = "#FF6B3522";
export const SUCCESS = "#3ecf8e";
export const WARNING = "#f0b34a";
export const DANGER = "#ff6b6b";

export const page: React.CSSProperties = {
  minHeight: "100vh", background: "#0A0A0F", color: "#fff",
  fontFamily: "'DM Sans', sans-serif", position: "relative",
};
export const card: React.CSSProperties = {
  background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 20, padding: 24,
};
export const label: React.CSSProperties = {
  fontSize: 13, fontWeight: 600, color: "rgba(255,255,255,0.6)", marginBottom: 7, display: "block",
};
export const input: React.CSSProperties = {
  width: "100%", padding: "12px 15px", borderRadius: 12, boxSizing: "border-box",
  border: "1px solid rgba(255,255,255,0.1)", background: "rgba(255,255,255,0.04)",
  color: "#fff", fontSize: 15, fontFamily: "'DM Sans', sans-serif", outline: "none",
};
export const button: React.CSSProperties = {
  padding: "12px 24px", borderRadius: 100, border: "none", background: ACCENT, color: "#fff",
  fontSize: 15, fontWeight: 700, cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
};
export const ghostButton: React.CSSProperties = {
  padding: "10px 18px", borderRadius: 100, border: "1px solid rgba(255,255,255,0.15)", background: "transparent",
  color: "#fff", fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
};
export const chip = (on: boolean): React.CSSProperties => ({
  padding: "6px 13px", borderRadius: 100, cursor: "pointer", fontSize: 13, fontWeight: 600,
  fontFamily: "'DM Sans', sans-serif",
  border: on ? `1.5px solid ${ACCENT}` : "1px solid rgba(255,255,255,0.12)",
  background: on ? ACCENT_SOFT : "transparent", color: on ? "#fff" : "rgba(255,255,255,0.65)",
});

export const FONTS = `@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Instrument+Serif:ital@0;1&display=swap');
input:focus,select:focus,textarea:focus{border-color:${ACCENT}!important;box-shadow:0 0 0 3px ${ACCENT}22}
select option{background:#1a1a2e;color:#fff}`;

export const CITIES = [
  { id: "sf", name: "San Francisco" }, { id: "ny", name: "New York" },
  { id: "bos", name: "Boston" }, { id: "chi", name: "Chicago" },
  { id: "atl", name: "Atlanta" }, { id: "sea", name: "Seattle" },
  { id: "la", name: "Los Angeles" }, { id: "dc", name: "Washington, DC" },
];
