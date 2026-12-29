import { useRef, useState, useEffect } from 'react';
import {
  FileText,
  MapPin,
  Mic,
  MicOff,
  PhoneOff,
  Send,
  Trash2,
  ExternalLink,
  Volume2,
  ClipboardList,
} from 'lucide-react';
import { AP_DISTRICTS, QUICK_PROMPTS } from '../data/andhraPradesh';
import type {
  APDistrict,
  ConversationMessage,
  LanguagePreference,
  TrackedChecklist,
  VoicePersona,
  VoiceStatus,
} from '../types';
import { VoiceOrb } from './VoiceOrb';
import { MessageContent } from './MessageContent';
import { extractOfficialLinks } from '../lib/officialLinks';

interface VoiceDeskProps {
  language: LanguagePreference;
  onChangeLanguage: (lang: LanguagePreference) => void;
  district?: APDistrict;
  onChangeDistrictId: (id: string) => void;
  voicePersona: VoicePersona;
  onChangeVoicePersona: (v: VoicePersona) => void;
  voiceStatus: VoiceStatus;
  isVoiceActive: boolean;
  isMuted: boolean;
  hasMic: boolean;
  micNotice: string | null;
  micLevel: number;
  speakerLevel: number;
  voiceError: string | null;
  liveUserDraft: string;
  liveAssistantDraft: string;
  onStartVoice: (initialPrompt?: string) => void;
  onEndVoice: () => void;
  onToggleMute: () => void;
  onSendTextDuringCall: (text: string) => void;
  messages: ConversationMessage[];
  isSendingText: boolean;
  textError: string | null;
  onSendTextMessage: (text: string) => void;
  onClearHistory: () => void;
  activeChecklist: TrackedChecklist | null;
  isGeneratingGuide: boolean;
  onGenerateChecklistFromText: (topic: string) => void;
  onOpenChecklist: (checklistId: string) => void;
  onClearVoiceError: () => void;
}

const VOICE_OPTIONS: Array<{ id: VoicePersona; label: string }> = [
  { id: 'Kore', label: 'Kore (Warm)' },
  { id: 'Zephyr', label: 'Zephyr (Calm)' },
  { id: 'Puck', label: 'Puck (Bright)' },
  { id: 'Charon', label: 'Charon (Clear)' },
];

export function VoiceDesk({
  language,
  onChangeLanguage,
  district,
  onChangeDistrictId,
  voicePersona,
  onChangeVoicePersona,
  voiceStatus,
  isVoiceActive,
  isMuted,
  hasMic,
  micNotice,
  micLevel,
  speakerLevel,
  voiceError,
  liveUserDraft,
  liveAssistantDraft,
  onStartVoice,
  onEndVoice,
  onToggleMute,
  onSendTextDuringCall,
  messages,
  isSendingText,
  textError,
  onSendTextMessage,
  onClearHistory,
  activeChecklist,
  isGeneratingGuide,
  onGenerateChecklistFromText,
  onOpenChecklist,
  onClearVoiceError,
}: VoiceDeskProps) {
  const [deskMode, setDeskMode] = useState<'voice' | 'text'>('voice');
  const [inputText, setInputText] = useState('');
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length, liveUserDraft, liveAssistantDraft, isSendingText]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = inputText.trim();
    if (!clean) return;
    if (isVoiceActive) {
      onSendTextDuringCall(clean);
    } else {
      setDeskMode('text');
      onSendTextMessage(clean);
    }
    setInputText('');
  };

  const handleStarterPrompt = (prompt: string) => {
    if (deskMode === 'voice' && !isVoiceActive) {
      onStartVoice(prompt);
    } else if (isVoiceActive) {
      onSendTextDuringCall(prompt);
    } else if (!isSendingText) {
      onSendTextMessage(prompt);
    }
  };

  const visibleHistory = messages.slice(-24);

  return (
    <div className="max-w-3xl mx-auto px-4 py-5 sm:py-6 space-y-5">
      {/* Compact Heading */}
      <div className="text-center space-y-1">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#0f5257]">
          Andhra Pradesh Citizen Helpdesk
        </h1>
        <p className="text-xs sm:text-sm text-[#5f594f]">
          Ask in <span className="font-telugu text-[#1c1917]">తెలుగు</span>, English, or both for departments, documents, and official links.
        </p>
      </div>

      {/* Main Compact Helpdesk Card */}
      <section className="bg-[#fffdf9] border border-[#e2dacb] rounded-2xl overflow-hidden flex flex-col shadow-xs">
        {/* Controls Toolbar */}
        <div className="px-3.5 py-2.5 border-b border-[#e2dacb] bg-[#faf7f1]/80 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Language toggle */}
            <div
              role="group"
              aria-label="Response language preference"
              className="inline-flex items-center p-0.5 bg-[#f2ece1] border border-[#e2dacb] rounded-lg"
            >
              {(
                [
                  { id: 'auto', label: 'తెలుగు + English' },
                  { id: 'te', label: 'తెలుగు' },
                  { id: 'en', label: 'English' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeLanguage(item.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                    language === item.id
                      ? 'bg-[#0f5257] text-white'
                      : 'text-[#5f594f] hover:text-[#1c1917]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Mode switch */}
            <div className="flex items-center gap-2">
              <div
                role="group"
                aria-label="Helpdesk mode"
                className="inline-flex items-center p-0.5 bg-[#f2ece1] border border-[#e2dacb] rounded-lg"
              >
                <button
                  type="button"
                  onClick={() => setDeskMode('voice')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                    deskMode === 'voice'
                      ? 'bg-[#c96a1b] text-white'
                      : 'text-[#5f594f] hover:text-[#1c1917]'
                  }`}
                >
                  <Mic className="w-3 h-3" />
                  Voice
                </button>
                <button
                  type="button"
                  onClick={() => setDeskMode('text')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                    deskMode === 'text'
                      ? 'bg-[#0f5257] text-white'
                      : 'text-[#5f594f] hover:text-[#1c1917]'
                  }`}
                >
                  <FileText className="w-3 h-3" />
                  Text
                </button>
              </div>

              {visibleHistory.length > 0 ? (
                <button
                  type="button"
                  onClick={onClearHistory}
                  title="Clear saved conversation history"
                  aria-label="Clear history"
                  className="p-1.5 text-[#5f594f] hover:text-[#8c2f27] rounded-md border border-transparent hover:border-[#e2dacb] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              ) : null}
            </div>
          </div>

          {/* District + Voice row */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex-1 min-w-[200px] flex items-center gap-1.5 bg-[#fffdf9] border border-[#e2dacb] rounded-lg px-2.5 py-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#0f5257] shrink-0" />
              <label htmlFor="ap-district-select" className="sr-only">
                AP District
              </label>
              <select
                id="ap-district-select"
                value={district?.id || ''}
                onChange={(e) => onChangeDistrictId(e.target.value)}
                className="w-full min-w-0 bg-transparent text-xs text-[#1c1917] focus:outline-none"
              >
                <option value="">All AP Districts (Select for DISCOM)</option>
                {AP_DISTRICTS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} — {d.teluguName} ({d.discom})
                  </option>
                ))}
              </select>
            </div>

            {deskMode === 'voice' && !isVoiceActive ? (
              <select
                aria-label="Assistant voice tone"
                value={voicePersona}
                onChange={(e) => onChangeVoicePersona(e.target.value as VoicePersona)}
                className="text-xs bg-[#fffdf9] border border-[#e2dacb] rounded-lg px-2.5 py-1.5 text-[#1c1917] focus:outline-none focus:border-[#0f5257]"
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            ) : null}

            {district ? (
              <a
                href={district.discomUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0f5257] hover:text-[#c96a1b] whitespace-nowrap shrink-0"
              >
                {district.discom}
                <ExternalLink className="w-3 h-3" />
              </a>
            ) : null}
          </div>
        </div>

        {/* Live Voice Orb Area */}
        {deskMode === 'voice' ? (
          <div className="px-4 py-2 border-b border-[#e2dacb] bg-gradient-to-b from-[#faf7f1]/60 to-[#fffdf9]">
            <VoiceOrb
              status={voiceStatus}
              micLevel={micLevel}
              speakerLevel={speakerLevel}
              isMuted={isMuted}
              hasMic={hasMic}
              onToggleCall={() => (isVoiceActive ? onEndVoice() : onStartVoice())}
            />

            {isVoiceActive ? (
              <div className="pb-2 flex items-center justify-center gap-2">
                {hasMic ? (
                  <button
                    type="button"
                    onClick={onToggleMute}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      isMuted
                        ? 'bg-[#fbf0e6] border-[#c96a1b]/40 text-[#a95412]'
                        : 'bg-[#faf7f1] border-[#e2dacb] text-[#1c1917] hover:border-[#0f5257]/40'
                    }`}
                  >
                    {isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                    {isMuted ? 'Unmute' : 'Mute'}
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={onEndVoice}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#8c2f27] hover:bg-[#73251e] text-white transition-colors cursor-pointer"
                >
                  <PhoneOff className="w-3.5 h-3.5" />
                  End Call
                </button>
              </div>
            ) : null}

            {micNotice && !voiceError ? (
              <div className="mb-2 p-2.5 rounded-lg bg-[#e8f1f1]/75 border border-[#0f5257]/20 text-xs text-[#0b3d41] flex flex-wrap items-center justify-between gap-2">
                <span>{micNotice}</span>
                <button
                  type="button"
                  onClick={() => setDeskMode('text')}
                  className="font-semibold text-[#0f5257] underline underline-offset-2 whitespace-nowrap cursor-pointer"
                >
                  Use Text
                </button>
              </div>
            ) : null}

            {voiceError ? (
              <div className="mb-2 p-2.5 rounded-lg bg-[#fbf0e6] border border-[#c96a1b]/30 text-xs text-[#7a3706] flex flex-wrap items-center justify-between gap-2">
                <span>{voiceError}</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearVoiceError();
                    setDeskMode('text');
                  }}
                  className="font-semibold text-[#0f5257] underline underline-offset-2 cursor-pointer"
                >
                  Use Text
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Conversation Transcript Stream */}
        <div className="px-4 py-4 space-y-4 max-h-[380px] min-h-[160px] overflow-y-auto">
          {visibleHistory.length === 0 && !liveUserDraft && !liveAssistantDraft ? (
            <div className="py-4 text-center space-y-1">
              <p className="text-xs text-[#5f594f] font-telugu">
                ఉదాహరణ: “ఆదాయ ధృవీకరణ పత్రం ఎలా తీసుకోవాలి?” లేదా “Birth certificate documents”
              </p>
            </div>
          ) : null}

          {visibleHistory.map((msg, idx) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <p className="text-[10px] text-[#5f594f] mb-1">
                {msg.role === 'user' ? 'You' : 'PrajaSetu'} · {msg.mode === 'voice' ? 'Voice' : 'Text'}
              </p>

              <div
                className={`rounded-xl px-3.5 py-2.5 max-w-[92%] sm:max-w-[88%] ${
                  msg.role === 'user'
                    ? 'bg-[#e8f1f1] text-[#0b3d41] text-sm leading-relaxed'
                    : 'bg-[#faf7f1] border border-[#e2dacb] text-[#1c1917] text-sm'
                }`}
              >
                {msg.role === 'user' ? (
                  <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                ) : (
                  <>
                    <MessageContent text={msg.text} />
                    {msg.isStreaming ? (
                      <span className="inline-block mt-1 text-xs text-[#5f594f]">Writing...</span>
                    ) : null}
                    {(() => {
                      const directLinks = extractOfficialLinks(msg.text, msg.citations ?? []);
                      if (directLinks.length === 0) return null;
                      return (
                        <div className="mt-2.5 pt-2 border-t border-[#e2dacb] flex flex-wrap gap-1.5">
                          {directLinks.map((link) => (
                            <a
                              key={link.url}
                              href={link.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[#e8f1f1] hover:bg-[#0f5257] text-[#0f5257] hover:text-white border border-[#0f5257]/20 transition-colors max-w-full"
                            >
                              <span className="truncate max-w-[180px]">{link.name}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ))}
                        </div>
                      );
                    })()}
                    {!msg.isStreaming && msg.text.length > 40 ? (
                      <button
                        type="button"
                        onClick={() => {
                          const fullIdx = messages.findIndex((m) => m.id === msg.id);
                          const searchSlice = fullIdx >= 0 ? messages.slice(0, fullIdx) : visibleHistory.slice(0, idx);
                          const prevUser = [...searchSlice]
                            .reverse()
                            .find((m) => m.role === 'user' && m.text.trim().length > 0);
                          onGenerateChecklistFromText(
                            (prevUser?.text || msg.text).slice(0, 260)
                          );
                        }}
                        disabled={isGeneratingGuide}
                        className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#0f5257] hover:text-[#c96a1b] cursor-pointer disabled:opacity-50"
                      >
                        <ClipboardList className="w-3 h-3" />
                        {isGeneratingGuide ? 'Adding to checklist...' : 'Add to checklist'}
                      </button>
                    ) : null}
                  </>
                )}
              </div>
            </div>
          ))}

          {liveUserDraft ? (
            <div className="flex flex-col items-end">
              <p className="text-[10px] text-[#5f594f] mb-1">You · Speaking</p>
              <div className="rounded-xl px-3.5 py-2.5 max-w-[88%] bg-[#e8f1f1]/70 border border-[#0f5257]/20 text-sm text-[#0b3d41]">
                {liveUserDraft}
              </div>
            </div>
          ) : null}

          {liveAssistantDraft ? (
            <div className="flex flex-col items-start">
              <p className="text-[10px] text-[#c96a1b] mb-1 inline-flex items-center gap-1">
                <Volume2 className="w-3 h-3" />
                PrajaSetu · Speaking
              </p>
              <div className="rounded-xl px-3.5 py-2.5 max-w-[88%] bg-[#fbf0e6]/70 border border-[#c96a1b]/25 text-sm text-[#1c1917] leading-relaxed">
                {liveAssistantDraft}
              </div>
            </div>
          ) : null}

          {textError ? (
            <div className="p-2.5 rounded-lg bg-[#fbf0e6] border border-[#c96a1b]/30 text-xs text-[#7a3706]">
              {textError}
            </div>
          ) : null}

          <div ref={transcriptEndRef} />
        </div>

        {/* Input composer */}
        <form onSubmit={handleSubmit} className="p-3 border-t border-[#e2dacb] bg-[#faf7f1]/75">
          <div className="flex items-end gap-2">
            <textarea
              rows={1}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  handleSubmit(e);
                }
              }}
              placeholder={
                isVoiceActive
                  ? !hasMic
                    ? 'Type in తెలుగు or English...'
                    : 'Type a follow-up...'
                  : 'Ask in తెలుగు, English, or mixed...'
              }
              className="flex-1 resize-none bg-[#fffdf9] border border-[#e2dacb] rounded-lg px-3 py-2 text-sm text-[#1c1917] placeholder:text-[#5f594f]/70 focus:outline-none focus:border-[#0f5257] min-h-[40px]"
            />
            <button
              type="submit"
              disabled={!inputText.trim() || (!isVoiceActive && isSendingText)}
              className="h-[40px] px-3.5 rounded-lg bg-[#0f5257] hover:bg-[#0b3d41] disabled:bg-[#d1c6b3] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <Send className="w-3.5 h-3.5" />
              Send
            </button>
          </div>
        </form>
      </section>

      {/* Compact Quick Questions */}
      <section className="space-y-2">
        <p className="text-xs font-medium text-[#5f594f]">Quick questions</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q.id}
              type="button"
              onClick={() => handleStarterPrompt(q.prompt)}
              className="px-3.5 py-2.5 text-left rounded-xl bg-[#fffdf9] border border-[#e2dacb] hover:border-[#0f5257]/40 transition-colors flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="text-xs font-medium text-[#1c1917] truncate">{q.label}</span>
              <span className="text-xs text-[#c96a1b] shrink-0">→</span>
            </button>
          ))}
        </div>
      </section>

      {/* Compact link to the tracked checklist */}
      {isGeneratingGuide ? (
        <div className="bg-[#fffdf9] border border-[#e2dacb] rounded-xl px-4 py-3 flex items-center gap-2 text-xs font-medium text-[#0f5257]">
          <ClipboardList className="w-4 h-4 shrink-0" />
          <span>Creating progress checklist...</span>
        </div>
      ) : activeChecklist ? (
        <button
          type="button"
          onClick={() => onOpenChecklist(activeChecklist.id)}
          className="w-full bg-[#fffdf9] border border-[#e2dacb] hover:border-[#0f5257]/50 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ClipboardList className="w-4 h-4 text-[#0f5257] shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#1c1917] truncate">
                {activeChecklist.title}
              </p>
              <p className="text-[11px] text-[#5f594f] font-mono tabular-nums">
                {activeChecklist.status === 'submitted'
                  ? 'Submitted'
                  : `${activeChecklist.items.filter((i) => i.checked).length}/${activeChecklist.items.length} done`}{' '}
                · Open tracker
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold text-[#c96a1b] shrink-0">→</span>
        </button>
      ) : null}

      {/* Minimal Helplines Strip */}
      <div className="px-4 py-2.5 rounded-xl bg-[#f2ece1]/60 border border-[#e2dacb] flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] text-[#5f594f]">
        <span className="font-medium text-[#1c1917]">AP Helplines</span>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
          <span>PGRS <strong className="text-[#0f5257]">1100</strong></span>
          <span>Power <strong className="text-[#0f5257]">1912</strong></span>
          <span>Ration <strong className="text-[#0f5257]">1967</strong></span>
          <span>Emergency <strong className="text-[#8c2f27]">112</strong></span>
        </div>
      </div>
    </div>
  );
}
