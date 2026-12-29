import type { ActiveView, VoiceStatus } from '../types';

interface HeaderProps {
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  voiceStatus: VoiceStatus;
  isVoiceActive: boolean;
  onPrimaryVoiceAction: () => void;
  savedChecklistsCount: number;
}

const NAV_ITEMS: Array<{ id: ActiveView; label: string }> = [
  { id: 'voice', label: 'Voice Desk' },
  { id: 'services', label: 'Services' },
  { id: 'portals', label: 'Portals' },
  { id: 'checklist', label: 'Checklist' },
];

export function Header({
  activeView,
  onSelectView,
  voiceStatus,
  isVoiceActive,
  onPrimaryVoiceAction,
  savedChecklistsCount,
}: HeaderProps) {
  return (
    <header className="no-print sticky top-0 z-30 bg-[#faf7f1]/95 backdrop-blur-sm border-b border-[#e2dacb]">
      <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
        {/* Zone 1: Single wordmark text element */}
        <button
          type="button"
          onClick={() => onSelectView('voice')}
          className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[#0f5257] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#c96a1b]"
        >
          PrajaSetu
        </button>

        {/* Zone 2: Clean single-line nav links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-5 text-sm font-medium text-[#5f594f]"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            const showCount = item.id === 'checklist' && savedChecklistsCount > 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#c96a1b] ${
                  isActive ? 'text-[#0f5257]' : 'hover:text-[#1c1917]'
                }`}
              >
                {item.label}
                {showCount ? (
                  <span className="ml-1 font-mono text-[11px] tabular-nums text-[#c96a1b]">
                    ({savedChecklistsCount})
                  </span>
                ) : null}
                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 -bottom-0.5 h-[1.5px] bg-[#0f5257]"
                  />
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action button */}
        <button
          type="button"
          onClick={onPrimaryVoiceAction}
          className={`px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f5257] ${
            isVoiceActive
              ? 'bg-[#8c2f27] hover:bg-[#73251e] text-white'
              : 'bg-[#c96a1b] hover:bg-[#a95412] text-white'
          }`}
        >
          {voiceStatus === 'connecting'
            ? 'Connecting...'
            : isVoiceActive
              ? 'End Call'
              : 'Start Live Call'}
        </button>
      </div>

      {/* Compact mobile view switch row */}
      <nav
        aria-label="Mobile navigation"
        className="flex md:hidden items-center justify-around border-t border-[#e2dacb]/80 px-2 py-1.5 bg-[#faf7f1]"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                isActive ? 'text-[#0f5257] bg-[#e8f1f1]' : 'text-[#5f594f]'
              }`}
            >
              {item.label}
              {item.id === 'checklist' && savedChecklistsCount > 0 ? ` (${savedChecklistsCount})` : ''}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
