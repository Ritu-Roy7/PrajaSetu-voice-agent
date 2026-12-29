import { Mic, MicOff, Volume2 } from 'lucide-react';
import type { VoiceStatus } from '../types';

interface VoiceOrbProps {
  status: VoiceStatus;
  micLevel: number;
  speakerLevel: number;
  isMuted: boolean;
  hasMic?: boolean;
  onToggleCall: () => void;
}

export function VoiceOrb({
  status,
  micLevel,
  speakerLevel,
  isMuted,
  hasMic = true,
  onToggleCall,
}: VoiceOrbProps) {
  const isActive = status === 'listening' || status === 'speaking' || status === 'connecting' || status === 'thinking';
  const activeEnergy = status === 'speaking' ? speakerLevel : status === 'listening' ? micLevel : 0;
  const outerScale = isActive ? 1 + Math.min(0.28, activeEnergy * 0.34) : 1;
  const midScale = isActive ? 1 + Math.min(0.18, activeEnergy * 0.22) : 1;

  const statusLabel =
    status === 'connecting'
      ? 'Connecting live voice...'
      : status === 'speaking'
        ? 'PrajaSetu is speaking'
        : status === 'listening'
          ? !hasMic
            ? 'Live audio ready — type below to ask'
            : isMuted
              ? 'Microphone muted'
              : 'Listening — speak in Telugu or English'
          : status === 'thinking'
            ? 'Preparing guidance...'
            : status === 'error'
              ? 'Voice unavailable — try again'
              : 'Tap to start live voice call';

  const statusTelugu =
    status === 'connecting'
      ? 'కనెక్ట్ అవుతోంది...'
      : status === 'speaking'
        ? 'సమాధానం చెప్తున్నాను (మీరు మధ్యలో మాట్లాడవచ్చు)'
        : status === 'listening'
          ? !hasMic
            ? 'మైక్ అందుబాటులో లేదు — క్రింద టైప్ చేసి సమాధానం వినండి'
            : isMuted
              ? 'మైక్ మ్యూట్ చేయబడింది'
              : 'తెలుగు లేదా ఇంగ్లీష్‌లో మాట్లాడండి'
          : status === 'thinking'
            ? 'సమాధానం సిద్ధమవుతోంది...'
            : status === 'idle'
              ? 'మాట్లాడటానికి బటన్ నొక్కండి'
              : '';

  return (
    <div className="flex flex-col items-center justify-center py-3 select-none">
      <div className="relative w-32 h-32 flex items-center justify-center">
        {/* Outer acoustic ring */}
        <div
          aria-hidden="true"
          style={{
            transform: `scale(${outerScale})`,
            transition: 'transform 120ms cubic-bezier(0.16, 1, 0.3, 1), opacity 200ms ease',
          }}
          className={`absolute inset-0 rounded-full ${
            status === 'speaking'
              ? 'bg-[#c96a1b]/14'
              : status === 'listening'
                ? 'bg-[#0f5257]/12'
                : 'bg-[#e2dacb]/55'
          } ${status === 'connecting' || status === 'thinking' ? 'voice-halo-active' : ''}`}
        />

        {/* Middle ring */}
        <div
          aria-hidden="true"
          style={{
            transform: `scale(${midScale})`,
            transition: 'transform 100ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
          className={`absolute inset-3 rounded-full border ${
            status === 'speaking'
              ? 'border-[#c96a1b]/35 bg-[#fbf0e6]/70'
              : status === 'listening'
                ? 'border-[#0f5257]/30 bg-[#e8f1f1]/80'
                : 'border-[#d1c6b3] bg-[#f2ece1]/80'
          }`}
        />

        {/* Primary interactive mic sphere */}
        <button
          type="button"
          onClick={onToggleCall}
          aria-label={isActive ? 'End live voice call' : 'Start live voice call'}
          className={`relative z-10 w-20 h-20 rounded-full flex flex-col items-center justify-center gap-0.5 shadow-sm transition-transform duration-150 active:scale-95 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#c96a1b] ${
            status === 'speaking'
              ? 'bg-[#c96a1b] text-white'
              : status === 'listening'
                ? isMuted
                  ? 'bg-[#5f594f] text-white'
                  : 'bg-[#0f5257] text-white'
                : status === 'connecting'
                  ? 'bg-[#0f5257]/85 text-white'
                  : 'bg-[#0f5257] hover:bg-[#0b3d41] text-white'
          }`}
        >
          {status === 'speaking' ? (
            <Volume2 className="w-6 h-6" strokeWidth={1.75} />
          ) : isMuted && status === 'listening' ? (
            <MicOff className="w-6 h-6" strokeWidth={1.75} />
          ) : (
            <Mic className="w-6 h-6" strokeWidth={1.75} />
          )}
          <span className="text-[10px] font-semibold tracking-wide">
            {isActive ? 'LIVE' : 'SPEAK'}
          </span>
        </button>
      </div>

      <p className="mt-2.5 text-sm font-semibold text-[#1c1917] text-center">
        {statusLabel}
      </p>
      {statusTelugu ? (
        <p className="mt-0.5 text-xs text-[#5f594f] font-telugu text-center max-w-xs">
          {statusTelugu}
        </p>
      ) : null}

      {/* Minimal live bar meter only while call is connected */}
      {status === 'listening' || status === 'speaking' ? (
        <div
          aria-hidden="true"
          className="mt-2 flex items-end gap-1 h-4"
        >
          {[0.45, 0.85, 1.0, 0.72, 0.5, 0.9, 0.6].map((weight, i) => {
            const h = Math.max(
              4,
              Math.round((status === 'speaking' ? speakerLevel : micLevel) * 16 * weight)
            );
            return (
              <span
                key={i}
                style={{
                  transform: `scaleY(${Math.max(0.25, h / 16)})`,
                  transition: 'transform 90ms linear',
                }}
                className={`w-1 h-4 origin-bottom rounded-full ${
                  status === 'speaking' ? 'bg-[#c96a1b]' : 'bg-[#0f5257]'
                }`}
              />
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
