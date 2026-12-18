import React from 'react';

const ROUTE_META = {
  LAN: {
    label: 'LAN',
    title: 'LAN Direct (same local network)',
    cls: 'text-emerald-300 border-emerald-400/70 bg-emerald-950/85'
  },
  STUN: {
    label: 'STUN',
    title: 'STUN P2P (direct over internet)',
    cls: 'text-sky-300 border-sky-400/70 bg-sky-950/85'
  },
  TURN: {
    label: 'TURN',
    title: 'TURN Relay Server',
    cls: 'text-amber-300 border-amber-400/70 bg-amber-950/85'
  }
};

function RouteIcon({ route }) {
  if (route === 'LAN') {
    return (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" className="w-3 h-3 flex-shrink-0" aria-hidden="true">
        <rect x="6" y="1.5" width="4" height="3" rx="0.7" />
        <rect x="1.5" y="11" width="4" height="3" rx="0.7" />
        <rect x="10.5" y="11" width="4" height="3" rx="0.7" />
        <path d="M8 4.5V8M3.5 11V8h9v3" />
      </svg>
    );
  }
  if (route === 'STUN') {
    return (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" className="w-3 h-3 flex-shrink-0" aria-hidden="true">
        <circle cx="8" cy="8" r="6" />
        <ellipse cx="8" cy="8" rx="2.7" ry="6" />
        <path d="M2.4 6h11.2M2.4 10h11.2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" className="w-3 h-3 flex-shrink-0" aria-hidden="true">
      <path d="M12.5 5.5A5 5 0 0 0 4 4.5M3.5 10.5A5 5 0 0 0 12 11.5" strokeLinecap="round" />
      <path d="M10.5 5.5h2.5V3M5.5 10.5H3V13" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="8" cy="8" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

export default function VoiceRouteBadge({ route, showLabel = false }) {
  const meta = route ? ROUTE_META[route] : null;
  if (!meta) return null;

  return (
    <span
      title={meta.title}
      aria-label={meta.title}
      className={`inline-flex items-center justify-center ${
        showLabel ? 'gap-1 px-1.5 py-[1px] rounded' : 'p-[2px] rounded-full'
      } border text-[8px] font-black leading-none flex-shrink-0 ${meta.cls}`}
    >
      <RouteIcon route={route} />
      {showLabel && <span>{meta.label}</span>}
    </span>
  );
}
