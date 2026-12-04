// Icônes au trait (SVG en ligne, sans dépendance) : héritent de la couleur du texte (currentColor). Décoratives (aria-hidden).
const PATHS = {
  logo: "M4 20V9l6-4v15M10 20V5l8 4v11M3 20h18M13 10h2M13 13h2M13 16h2M6 12h1M6 15h1",
  dashboard: "M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z",
  law: "M12 4v16M5 20h14M6 8h12M6 8l-3 6a3 3 0 0 0 6 0zM18 8l-3 6a3 3 0 0 0 6 0zM12 4l-2 1h4z",
  building: "M5 21V5l7-2v18M12 21V8l7 3v10M3 21h18M8 8h1M8 11h1M8 14h1M15 13h1M15 16h1",
  layers: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17l9 5 9-5",
  bolt: "M13 2L4 14h7l-1 8 9-12h-7z",
  thermo: "M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0zM12 9v7M17 6h3M17 10h2",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M8 14h2M14 14h2M8 17h2",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5",
  upload: "M12 15V4M7 9l5-5 5 5M4 15v5h16v-5",
  lock: "M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4M12 15v2",
  arrow: "M5 12h14M13 6l6 6-6 6",
  check: "M5 12.5l4.5 4.5L19 7",
  cross: "M6 6l12 12M18 6L6 18",
  alert: "M12 3l10 18H2zM12 10v5M12 18h.01",
  info: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 11v6M12 7h.01",
  file: "M6 3h8l5 5v13H6zM14 3v5h5M9 13h6M9 17h6",
  chart: "M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6",
  sensor: "M12 12h.01M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.5 5.5a9 9 0 0 0 0 13M18.5 5.5a9 9 0 0 1 0 13",
  euro: "M17 6a7 7 0 1 0 0 12M4 10h9M4 14h9",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={className}>
      <path d={PATHS[name]} />
    </svg>
  );
}
