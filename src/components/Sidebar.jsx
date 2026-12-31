import React, { useEffect, useRef } from 'react';
import { formatPairNames, SEAT_NAMES, SEATS } from '../engine/bridgeEngine';
import { formatCallBreakScore } from '../engine/callBreakEngine';
import VoiceRouteBadge from './VoiceRouteBadge';

export default function Sidebar({
  visible,
  onClose,
  gameType = 'BRIDGE',
  scores,
  seats,
  peerRouteByUid = {},
  logs,
  onLeaveMatch
}) {
  const logContainerRef = useRef(null);

  useEffect(() => {
    if (visible && logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs, visible]);

  if (!visible) return null;

  return (
    <div id="info-drawer" className="fixed inset-0 bg-black/70 z-50 flex items-end justify-center">
      <div onClick={onClose} className="absolute inset-0" aria-hidden="true" />
      <div className="wood-panel relative w-full max-w-md rounded-t-3xl p-4 max-h-[75dvh] flex flex-col z-10">
        <div className="flex items-center justify-between border-b border-white/15 pb-2 mb-3">
          <h3 className="text-sm font-black uppercase tracking-wider text-amber-300">Match Scoreboard &amp; Voice</h3>
          <button
            id="btn-close-drawer"
            onClick={onClose}
            className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-white text-xs font-bold transition"
          >
            Close
          </button>
        </div>

        {gameType === 'HEARTS' || gameType === 'CALLBREAK' ? (
          <div className="grid grid-cols-2 gap-1.5 text-center mb-3">
            {SEATS.map((s) => {
              const info = seats?.[s];
              const rawName = info?.name || SEAT_NAMES[s];
              const name = info?.isBot ? rawName.replace(/\s*\(Bot\)$/i, '') : rawName;
              const isCB = gameType === 'CALLBREAK';
              return (
                <div
                  key={s}
                  className={`bg-black/45 border ${
                    isCB ? 'border-sky-400/35' : 'border-rose-400/35'
                  } rounded-xl p-1.5 min-w-0`}
                >
                  <div className={`text-[10px] ${isCB ? 'text-sky-300' : 'text-rose-300'} font-bold truncate`}>
                    {SEAT_NAMES[s]} · {name}
                  </div>
                  <div className="text-base font-black text-white">
                    {isCB ? `${formatCallBreakScore(scores?.[s] ?? 0)} pts` : `${scores?.[s] ?? 0} pts`}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 text-center mb-3">
            <div className="bg-black/45 border border-emerald-500/35 rounded-xl p-2 min-w-0">
              <div className="text-[10px] text-emerald-300 font-bold">North – South</div>
              <div className="text-[10px] text-stone-300 font-semibold truncate">
                {formatPairNames(seats?.N, seats?.S)}
              </div>
              <div id="side-score-ns" className="text-lg font-black text-white">
                {scores?.NS ?? 0}
              </div>
            </div>
            <div className="bg-black/45 border border-amber-500/35 rounded-xl p-2 min-w-0">
              <div className="text-[10px] text-amber-300 font-bold">East – West</div>
              <div className="text-[10px] text-stone-300 font-semibold truncate">
                {formatPairNames(seats?.E, seats?.W)}
              </div>
              <div id="side-score-ew" className="text-lg font-black text-white">
                {scores?.EW ?? 0}
              </div>
            </div>
          </div>
        )}

        <div className="mb-3">
          <div className="text-[10px] font-black uppercase text-emerald-300 mb-1">Table Voice Channels</div>
          <div id="voice-roster-list" className="space-y-1 text-xs">
            {SEATS.map((s) => {
              const info = seats?.[s];
              if (!info) return null;
              const statusLabel = info.isBot
                ? 'BOT'
                : info.voice === 'live'
                  ? 'LIVE'
                  : info.voice === 'muted'
                    ? 'MUTED'
                    : 'OFF';
              const statusColor =
                info.voice === 'live'
                  ? 'text-emerald-400'
                  : info.voice === 'muted'
                    ? 'text-rose-400'
                    : 'text-stone-400';

              return (
                <div
                  key={s}
                  className="flex items-center justify-between bg-black/40 px-2.5 py-1 rounded-lg border border-white/10"
                >
                  <span className="font-bold text-stone-200 truncate">
                    {SEAT_NAMES[s]}: {info.name}
                  </span>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {!info.isBot && info.uid && <VoiceRouteBadge route={peerRouteByUid?.[info.uid]} showLabel />}
                    <span className={`text-[10px] font-black ${statusColor}`}>{statusLabel}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div ref={logContainerRef} className="flex-1 overflow-y-auto">
          <div className="text-[10px] font-black uppercase text-stone-400 mb-1">Table Log</div>
          <div id="history-log-list" className="space-y-1 text-[11px] text-stone-200 font-mono">
            {(logs || []).slice(-40).map((line, i) => (
              <div key={i} className="py-0.5 border-b border-white/10">
                {line}
              </div>
            ))}
          </div>
        </div>

        {onLeaveMatch && (
          <button
            id="btn-sidebar-leave-match"
            type="button"
            onClick={onLeaveMatch}
            className="mt-3 w-full py-2.5 rounded-xl bg-gradient-to-b from-rose-600 to-rose-800 hover:from-rose-500 hover:to-rose-700 border border-rose-300/70 text-white text-xs font-black uppercase tracking-wide shadow-md active:scale-95 transition flex-shrink-0"
          >
            Leave Match
          </button>
        )}
      </div>
    </div>
  );
}
