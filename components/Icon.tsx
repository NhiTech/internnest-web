// One consistent line-icon set (24×24, round strokes) used instead of emoji across the site, so icons match in weight,
// size and color everywhere. Shapes follow the common open-source "feather/lucide" style, drawn by hand here.

export type IconName =
  | "home" | "building" | "pin" | "shield" | "video" | "users" | "message" | "lock" | "map" | "check" | "play"
  | "camera" | "compass" | "alert" | "eyeOff" | "image" | "code" | "checkCircle" | "train" | "search" | "arrowRight" | "sun" | "moon" | "calendar" | "dollar" | "info";

const PATHS: Record<IconName, React.ReactNode> = {
  home: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  building: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1M10 21v-3h4v3" /></>,
  pin: <><path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z" /><circle cx="12" cy="9" r="2.5" /></>,
  shield: <><path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6z" /><path d="m9 12 2 2 4-4" /></>,
  video: <><rect x="3" y="6" width="13" height="12" rx="2" /><path d="m16 10 5-3v10l-5-3" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.3 3.4-5 6.5-5s5.7 1.7 6.5 5M16 4.5a3.5 3.5 0 0 1 0 7M18 15c2 .6 3.2 2.3 3.5 5" /></>,
  message: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
  map: <><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z" /><path d="M9 4v14M15 6v14" /></>,
  check: <path d="m5 12 4.5 4.5L19 7" />,
  play: <path d="M8 5v14l11-7z" />,
  camera: <><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="3.5" /></>,
  compass: <><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></>,
  alert: <><path d="M12 3 2 20h20z" /><path d="M12 10v4M12 17h.01" /></>,
  eyeOff: <path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c6 0 9.5 6 9.5 6a17 17 0 0 1-3 3.6M6.6 6.6C4 8.3 2.5 12 2.5 12S6 18 12 18c1.5 0 2.9-.4 4.1-1" />,
  image: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9.5" r="1.5" /><path d="m21 16-5-5L5 20" /></>,
  code: <path d="m8 8-4 4 4 4M16 8l4 4-4 4" />,
  checkCircle: <><circle cx="12" cy="12" r="9" /><path d="m8.5 12 2.5 2.5 4.5-5" /></>,
  train: <><rect x="5" y="3" width="14" height="14" rx="3" /><path d="M5 11h14M9 21l1.5-4M15 21l-1.5-4M9 14h.01M15 14h.01" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  moon: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  dollar: <path d="M12 3v18M16.5 7.5C16 6 14.3 5 12 5c-2.8 0-4.5 1.4-4.5 3.3 0 4.4 9 2.5 9 7 0 2-1.9 3.4-4.5 3.4-2.5 0-4.3-1.1-4.8-2.8" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
};

export default function Icon({ name, size = 20, color = "currentColor", strokeWidth = 1.75, title }: {
  name: IconName; size?: number; color?: string; strokeWidth?: number; title?: string;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round" role={title ? "img" : undefined} aria-label={title}
      aria-hidden={title ? undefined : true} style={{ flexShrink: 0, display: "block" }}>
      {title && <title>{title}</title>}
      {PATHS[name]}
    </svg>
  );
}

/** An icon in a soft square tile, the one way feature icons are shown across the site. */
export function IconTile({ name, color, size = 44 }: { name: IconName; color: string; size?: number }) {
  return (
    <div aria-hidden="true" style={{
      width: size, height: size, borderRadius: 12, background: `${color}14`, border: `1px solid ${color}33`,
      display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
    }}>
      <Icon name={name} size={Math.round(size * 0.48)} color={color} />
    </div>
  );
}

/** The InternNest mark: the house from the app icon, in a rounded orange square. */
export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <span aria-hidden="true" style={{
      width: size, height: size, borderRadius: size * 0.3, background: "linear-gradient(135deg, #FF8A57, #E5531F)",
      display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
    }}>
      <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 512 512" fill="none" stroke="#fff" strokeWidth={34} strokeLinejoin="round" strokeLinecap="round">
        <path d="M256 128 L392 244 V384 a16 16 0 0 1 -16 16 H304 V304 H208 V400 H136 a16 16 0 0 1 -16 -16 V244 Z" />
      </svg>
    </span>
  );
}
