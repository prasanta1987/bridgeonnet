import React, { useEffect, useRef } from 'react';
import { SEATS } from '../engine/bridgeEngine';

export default function Sidebar({ visible, onClose, scores, seats, logs }) {
  const logContainerRef = useRef(null);

  useEffect(() => {
    if (visible && logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs, visible]);

  if (!visible) return null;

  let voiceCount = 0;
  SEATS.forEach((s) => {
    const v = seats?.[s]?.voice;
    if (v === 'live' || v === 'muted') voiceCount++;
  });

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="absolute inset-0 bg-black/55 backdrop-blur-[1px]"
        aria-hidden="true"
      />

      {/* Slide-over Drawer */}
      <aside
        id="game-sidebar"
        className="relative w-72 sm:w-80 max-w-[88vw] h-full bg-[#061610] border-l border-amber-500/35 flex flex-col shadow-2xl z-10"
      >
        <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-amber-300">Table Details</span>
          <button
            onClick={onClose}
            className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold transition"
          >
            Close ✕
          </button>
        </div>

        <div className="p-2.5 border-b border-slate-800">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-amber-300 mb-1.5">Match Scoreboard</h3>
          <div className="grid grid-cols-2 gap-1.5 text-center">
            <div className="bg-emerald-950/70 border border-emerald-500/30 rounded-lg p-1.5">
              <div className="text-[10px] text-emerald-300 font-semibold">North – South</div>
              <div id="side-score-ns" className="text-base sm:text-lg font-extrabold text-white">
                {scores?.NS ?? 0}
              </div>
            </div>
            <div className="bg-amber-950/40 border border-amber-500/30 rounded-lg p-1.5">
              <div className="text-[10px] text-amber-300 font-semibold">East – West</div>
              <div id="side-score-ew" className="text-base sm:text-lg font-extrabold text-white">
                {scores?.EW ?? 0}
              </div>
            </div>
          </div>
        </div>

        <div className="p-2.5 border-b border-slate-800">
          <div className="flex items-center justify-between mb-1.5">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">Voice Channels</h3>
            <span id="voice-peer-count" className="text-[10px] text-slate-400">
              {voiceCount} in voice
            </span>
          </div>
          <div id="voice-roster-list" className="space-y-1 text-xs">
            {SEATS.map((s) => {
              const info = seats?.[s];
              if (!info) return null;
              const statusLabel = info.isBot
                ? 'Bot'
                : info.voice === 'live'
                  ? 'Connected'
                  : info.voice === 'muted'
                    ? 'Muted'
                    : 'Off';
              const statusColor =
                info.voice === 'live'
                  ? 'text-emerald-400'
                  : info.voice === 'muted'
                    ? 'text-rose-400'
                    : 'text-slate-500';
              const dotColor =
                info.voice === 'live'
                  ? 'bg-emerald-400'
                  : info.voice === 'muted'
                    ? 'bg-rose-500'
                    : 'bg-slate-600';

              return (
                <div
                  key={s}
                  className="flex items-center justify-between bg-slate-900/90 px-2 py-1 rounded-md border border-slate-800"
                >
                  <div className="flex items-center gap-1.5 truncate">
                    <span className={`w-2 h-2 rounded-full ${dotColor}`} />
                    <span className="text-slate-200 font-medium truncate">{info.name}</span>
                  </div>
                  <span className={`text-[10px] font-semibold ${statusColor}`}>{statusLabel}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div ref={logContainerRef} className="flex-1 p-2.5 overflow-y-auto">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Table Log</h3>
          <div id="history-log-list" className="space-y-1 text-[11px] text-slate-300 font-mono">
            {(logs || []).slice(-40).map((line, i) => (
              <div key={i} className="py-0.5 border-b border-slate-800/70">
                {line}
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
