import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AP_DISTRICTS } from './data/andhraPradesh';
import { useLiveVoice } from './hooks/useLiveVoice';
import {
  computeChecklistStatus,
  dedupeChecklists,
  extractChecklistMatchKey,
  guideToChecklist,
  storage,
} from './lib/storage';
import type {
  ActiveView,
  ActivityEntry,
  ChecklistItemKind,
  CitationSource,
  ConversationMessage,
  LanguagePreference,
  ServiceGuide,
  TrackedChecklist,
  VoicePersona,
} from './types';
import { Header } from './components/Header';
import { VoiceDesk } from './components/VoiceDesk';
import { ServicesExplorer } from './components/ServicesExplorer';
import { PortalsDirectory } from './components/PortalsDirectory';
import { ChecklistView } from './components/ChecklistView';

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('voice');
  const [language, setLanguage] = useState<LanguagePreference>(() => storage.loadLanguage());
  const [districtId, setDistrictId] = useState<string>(() => storage.loadDistrictId());
  const [voicePersona, setVoicePersona] = useState<VoicePersona>(() => storage.loadVoicePersona());
  const [messages, setMessages] = useState<ConversationMessage[]>(() => storage.loadMessages());
  const [initialChecklists] = useState<TrackedChecklist[]>(() => storage.loadChecklists());
  const [checklists, setChecklists] = useState<TrackedChecklist[]>(initialChecklists);
  const [selectedChecklistId, setSelectedChecklistId] = useState<string | null>(
    initialChecklists[0]?.id ?? null
  );
  const [activity, setActivity] = useState<ActivityEntry[]>(() => storage.loadActivity());

  const [isSendingText, setIsSendingText] = useState(false);
  const [textError, setTextError] = useState<string | null>(null);
  const [isGeneratingGuide, setIsGeneratingGuide] = useState(false);
  const [guideError, setGuideError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const selectedDistrict = useMemo(
    () => AP_DISTRICTS.find((d) => d.id === districtId),
    [districtId]
  );

  const activeChecklist = useMemo(
    () => checklists.find((c) => c.id === selectedChecklistId) ?? checklists[0] ?? null,
    [checklists, selectedChecklistId]
  );

  const activeChecklistsCount = useMemo(
    () => checklists.filter((c) => c.status !== 'submitted').length,
    [checklists]
  );

  const toastTimerRef = useRef<number | null>(null);
  const checklistsRef = useRef<TrackedChecklist[]>(checklists);
  checklistsRef.current = checklists;
  const noteLogTimerRef = useRef<number | null>(null);
  const pendingNoteRef = useRef<{
    checklistId: string;
    title: string;
    patch: { referenceNumber?: string; notes?: string };
  } | null>(null);

  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev === text ? null : prev));
      toastTimerRef.current = null;
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (noteLogTimerRef.current) window.clearTimeout(noteLogTimerRef.current);
    };
  }, []);

  // Persist user preferences, checklists, and activity log in localStorage
  useEffect(() => {
    storage.saveLanguage(language);
  }, [language]);

  useEffect(() => {
    storage.saveDistrictId(districtId);
  }, [districtId]);

  useEffect(() => {
    storage.saveVoicePersona(voicePersona);
  }, [voicePersona]);

  useEffect(() => {
    storage.saveMessages(messages);
  }, [messages]);

  useEffect(() => {
    storage.saveChecklists(checklists);
  }, [checklists]);

  useEffect(() => {
    storage.saveActivity(activity);
  }, [activity]);

  const logActivity = useCallback(
    (entry: Omit<ActivityEntry, 'id' | 'timestamp'>) => {
      const record: ActivityEntry = {
        ...entry,
        id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
      };
      setActivity((prev) => [record, ...prev].slice(0, 100));
    },
    []
  );

  const appendMessage = useCallback(
    (msg: Omit<ConversationMessage, 'id' | 'timestamp'>) => {
      const entry: ConversationMessage = {
        ...msg,
        id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev.slice(-59), entry]);
      return entry.id;
    },
    []
  );

  const upsertChecklistFromGuide = useCallback(
    (guide: ServiceGuide, source: TrackedChecklist['source']) => {
      const incoming = guideToChecklist(guide, source);
      const matchKey = extractChecklistMatchKey(incoming);
      const hadExisting = checklistsRef.current.some(
        (c) => extractChecklistMatchKey(c) === matchKey
      );
      const merged = dedupeChecklists([incoming, ...checklistsRef.current]).slice(0, 30);
      const target = merged[0] ?? incoming;
      checklistsRef.current = merged;
      setChecklists(merged);
      setSelectedChecklistId(target.id);
      logActivity({
        type: hadExisting ? 'note' : 'created',
        title: target.title,
        detail: `${hadExisting ? 'Updated' : 'Added'} ${target.items.length} items from ${source === 'voice' ? 'Voice Desk' : source === 'services' ? 'Services' : 'Checklist'}`,
        checklistId: target.id,
      });
      return target;
    },
    [logActivity]
  );

  const liveVoice = useLiveVoice({
    language,
    district: selectedDistrict,
    voicePersona,
    onUserTranscript: (text) => {
      appendMessage({ mode: 'voice', role: 'user', text });
      logActivity({
        type: 'question',
        title: text.slice(0, 100),
        detail: 'Voice Desk',
      });
    },
    onAssistantTranscript: (text) => {
      appendMessage({ mode: 'voice', role: 'assistant', text });
    },
    onServiceGuide: (guide) => {
      const saved = upsertChecklistFromGuide(guide, 'voice');
      showToast(`Added to checklist: ${saved.title}`);
    },
  });

  // Grounded streaming text chat via Express -> Gemini Interactions API
  const handleSendTextMessage = useCallback(
    async (text: string) => {
      setTextError(null);
      const historySnapshot = messages
        .filter((m) => !m.isStreaming && m.text.trim().length > 0)
        .slice(-6)
        .map((m) => ({ role: m.role, text: m.text }));

      appendMessage({ mode: 'text', role: 'user', text });
      logActivity({
        type: 'question',
        title: text.slice(0, 100),
        detail: 'Text Desk',
      });

      const assistantId = `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setMessages((prev) => [
        ...prev.slice(-59),
        {
          id: assistantId,
          mode: 'text',
          role: 'assistant',
          text: '',
          timestamp: new Date().toISOString(),
          isStreaming: true,
        },
      ]);

      setIsSendingText(true);
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 50_000);
      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            message: text,
            history: historySnapshot,
            language,
            district: selectedDistrict
              ? {
                  name: selectedDistrict.name,
                  teluguName: selectedDistrict.teluguName,
                  discom: selectedDistrict.discom,
                  discomUrl: selectedDistrict.discomUrl,
                  discomHelpline: selectedDistrict.discomHelpline,
                }
              : undefined,
          }),
        });

        if (!response.ok) {
          const errPayload = await response.json().catch(() => ({ error: 'Request failed' }));
          throw new Error(errPayload.error || `Server error (${response.status})`);
        }

        const reader = response.body?.getReader();
        if (!reader) {
          throw new Error('Streaming response unavailable.');
        }

        const decoder = new TextDecoder();
        let buffer = '';
        let fullText = '';
        let citations: CitationSource[] = [];

        const processChunk = (chunk: string) => {
          const line = chunk.trim();
          if (!line.startsWith('data:')) return;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) return;
          let payload: {
            type: string;
            text?: string;
            citations?: CitationSource[];
            message?: string;
          };
          try {
            payload = JSON.parse(jsonStr);
          } catch {
            return;
          }

          if (payload.type === 'delta' && payload.text) {
            fullText += payload.text;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, text: fullText } : m))
            );
          } else if (payload.type === 'done') {
            citations = payload.citations ?? [];
          } else if (payload.type === 'error') {
            throw new Error(payload.message || 'Unable to complete response.');
          }
        };

        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            const lines = buffer.split(/\r?\n\r?\n/);
            buffer = lines.pop() ?? '';

            for (const chunk of lines) {
              processChunk(chunk);
            }
          }

          if (buffer.trim()) {
            processChunk(buffer);
          }
        } finally {
          reader.cancel().catch(() => undefined);
        }

        setMessages((prev) =>
          prev
            .map((m) =>
              m.id === assistantId
                ? { ...m, text: fullText || m.text, citations, isStreaming: false }
                : m
            )
            .filter((m) => m.id !== assistantId || m.text.trim().length > 0)
        );
      } catch (err) {
        const isAbort = err instanceof DOMException && err.name === 'AbortError';
        const message = isAbort
          ? 'This answer took too long. Please try asking again.'
          : err instanceof Error
            ? err.message
            : 'Could not reach PrajaSetu.';
        setTextError(message);
        setMessages((prev) =>
          prev
            .filter((m) => m.id !== assistantId || m.text.length > 0)
            .map((m) => (m.id === assistantId ? { ...m, isStreaming: false } : m))
        );
      } finally {
        window.clearTimeout(timeoutId);
        setIsSendingText(false);
      }
    },
    [appendMessage, language, logActivity, messages, selectedDistrict]
  );

  // Build tracked checklist via Express -> Gemini JSON Schema
  const handleBuildChecklist = useCallback(
    async (
      topic: string,
      source: TrackedChecklist['source'] = 'manual',
      navigateToChecklist = true
    ) => {
      setGuideError(null);
      setIsGeneratingGuide(true);
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 35_000);
      try {
        const response = await fetch('/api/guide', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            topic,
            language,
            district: selectedDistrict
              ? {
                  name: selectedDistrict.name,
                  teluguName: selectedDistrict.teluguName,
                  discom: selectedDistrict.discom,
                  discomUrl: selectedDistrict.discomUrl,
                  discomHelpline: selectedDistrict.discomHelpline,
                }
              : undefined,
          }),
        });

        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || 'Could not generate checklist.');
        }

        if (data.guide) {
          const saved = upsertChecklistFromGuide(data.guide as ServiceGuide, source);
          showToast(`Checklist ready: ${saved.title}`);
          if (navigateToChecklist) {
            setActiveView('checklist');
          }
        }
      } catch (err) {
        const isAbort = err instanceof DOMException && err.name === 'AbortError';
        const msg = isAbort
          ? 'Checklist generation took too long. Please try again.'
          : err instanceof Error
            ? err.message
            : 'Unable to build checklist right now.';
        setGuideError(msg);
        showToast(msg);
      } finally {
        window.clearTimeout(timeoutId);
        setIsGeneratingGuide(false);
      }
    },
    [language, selectedDistrict, showToast, upsertChecklistFromGuide]
  );

  const handleCreateBlankChecklist = useCallback(
    (title: string) => {
      setGuideError(null);
      const now = new Date().toISOString();
      const hasTelugu = /[\u0C00-\u0C7F]/.test(title);
      const entry: TrackedChecklist = {
        id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title,
        language: hasTelugu ? 'te' : 'en',
        districtName: selectedDistrict?.name,
        status: 'not_started',
        source: 'manual',
        items: [],
        createdAt: now,
        updatedAt: now,
      };
      const key = extractChecklistMatchKey(entry);
      const existing = checklistsRef.current.find(
        (c) => extractChecklistMatchKey(c) === key
      );
      if (existing) {
        setSelectedChecklistId(existing.id);
        showToast(`Opened existing checklist: ${existing.title}`);
        return;
      }
      const next = [entry, ...checklistsRef.current].slice(0, 30);
      checklistsRef.current = next;
      setChecklists(next);
      setSelectedChecklistId(entry.id);
      logActivity({
        type: 'created',
        title,
        detail: 'Blank checklist',
        checklistId: entry.id,
      });
      showToast(`Created checklist: ${title}`);
    },
    [logActivity, selectedDistrict, showToast]
  );

  const handleToggleChecklistItem = useCallback(
    (checklistId: string, itemId: string) => {
      const now = new Date().toISOString();
      const current = checklistsRef.current.find((c) => c.id === checklistId);
      const item = current?.items.find((i) => i.id === itemId);
      if (!current || !item) return;

      const nextChecked = !item.checked;
      const next = checklistsRef.current.map((c) => {
        if (c.id !== checklistId) return c;
        const items = c.items.map((i) =>
          i.id === itemId
            ? { ...i, checked: nextChecked, completedAt: nextChecked ? now : undefined }
            : i
        );
        return {
          ...c,
          items,
          status: computeChecklistStatus(items, c.status),
          updatedAt: now,
        };
      });
      checklistsRef.current = next;
      setChecklists(next);
      logActivity({
        type: nextChecked ? 'checked' : 'unchecked',
        title: item.text,
        detail: current.title,
        checklistId,
      });
    },
    [logActivity]
  );

  const handleAddChecklistItem = useCallback(
    (checklistId: string, text: string, kind: ChecklistItemKind) => {
      const now = new Date().toISOString();
      const current = checklistsRef.current.find((c) => c.id === checklistId);
      if (!current) return;
      const clean = text.trim();
      if (!clean) return;
      if (current.items.some((i) => i.text.toLowerCase().trim() === clean.toLowerCase())) {
        showToast('Already on this checklist');
        return;
      }

      const newItem = {
        id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text: clean,
        kind,
        checked: false,
        userAdded: true,
      };
      const next = checklistsRef.current.map((c) => {
        if (c.id !== checklistId) return c;
        const items = [...c.items, newItem];
        return {
          ...c,
          items,
          status: computeChecklistStatus(items, c.status),
          updatedAt: now,
        };
      });
      checklistsRef.current = next;
      setChecklists(next);
      logActivity({
        type: 'added_item',
        title: clean,
        detail: current.title,
        checklistId,
      });
    },
    [logActivity, showToast]
  );

  const handleRemoveChecklistItem = useCallback(
    (checklistId: string, itemId: string) => {
      const now = new Date().toISOString();
      const current = checklistsRef.current.find((c) => c.id === checklistId);
      const item = current?.items.find((i) => i.id === itemId);
      if (!current || !item) return;

      const next = checklistsRef.current.map((c) => {
        if (c.id !== checklistId) return c;
        const items = c.items.filter((i) => i.id !== itemId);
        return {
          ...c,
          items,
          status: computeChecklistStatus(items, c.status),
          updatedAt: now,
        };
      });
      checklistsRef.current = next;
      setChecklists(next);
      logActivity({
        type: 'removed_item',
        title: item.text,
        detail: current.title,
        checklistId,
      });
    },
    [logActivity]
  );

  const handleToggleSubmitted = useCallback(
    (checklistId: string) => {
      const now = new Date().toISOString();
      const current = checklistsRef.current.find((c) => c.id === checklistId);
      if (!current) return;

      const markSubmitted = current.status !== 'submitted';
      const next = checklistsRef.current.map((c) => {
        if (c.id !== checklistId) return c;
        return {
          ...c,
          status: markSubmitted
            ? ('submitted' as const)
            : computeChecklistStatus(c.items, 'in_progress'),
          submittedAt: markSubmitted ? now : undefined,
          updatedAt: now,
        };
      });
      checklistsRef.current = next;
      setChecklists(next);
      logActivity({
        type: markSubmitted ? 'submitted' : 'reopened',
        title: current.title,
        detail: current.referenceNumber ? `Ref: ${current.referenceNumber}` : undefined,
        checklistId,
      });
      showToast(markSubmitted ? `Marked submitted: ${current.title}` : `Reopened: ${current.title}`);
    },
    [logActivity, showToast]
  );

  const handleUpdateChecklistMeta = useCallback(
    (checklistId: string, patch: { referenceNumber?: string; notes?: string }) => {
      const now = new Date().toISOString();
      const current = checklistsRef.current.find((c) => c.id === checklistId);
      if (!current) return;

      const next = checklistsRef.current.map((c) =>
        c.id === checklistId ? { ...c, ...patch, updatedAt: now } : c
      );
      checklistsRef.current = next;
      setChecklists(next);

      const flushPendingNote = () => {
        const pending = pendingNoteRef.current;
        pendingNoteRef.current = null;
        if (!pending) return;
        const parts: string[] = [];
        if ('referenceNumber' in pending.patch) {
          parts.push(
            pending.patch.referenceNumber?.trim()
              ? `Saved receipt #${pending.patch.referenceNumber.trim()}`
              : 'Cleared receipt number'
          );
        }
        if ('notes' in pending.patch) {
          parts.push(pending.patch.notes?.trim() ? 'Updated notes' : 'Cleared notes');
        }
        logActivity({
          type: 'note',
          title: pending.title,
          detail: parts.join(' · ') || 'Updated notes',
          checklistId: pending.checklistId,
        });
      };

      if (pendingNoteRef.current && pendingNoteRef.current.checklistId !== checklistId) {
        if (noteLogTimerRef.current) window.clearTimeout(noteLogTimerRef.current);
        flushPendingNote();
      }

      const mergedPatch =
        pendingNoteRef.current?.checklistId === checklistId
          ? { ...pendingNoteRef.current.patch, ...patch }
          : { ...patch };
      pendingNoteRef.current = { checklistId, title: current.title, patch: mergedPatch };

      if (noteLogTimerRef.current) window.clearTimeout(noteLogTimerRef.current);
      noteLogTimerRef.current = window.setTimeout(() => {
        noteLogTimerRef.current = null;
        flushPendingNote();
      }, 900);
    },
    [logActivity]
  );

  const handleDeleteChecklist = useCallback(
    (checklistId: string) => {
      setGuideError(null);
      if (pendingNoteRef.current?.checklistId === checklistId && noteLogTimerRef.current) {
        window.clearTimeout(noteLogTimerRef.current);
        noteLogTimerRef.current = null;
        pendingNoteRef.current = null;
      }
      const current = checklistsRef.current.find((c) => c.id === checklistId);
      const next = checklistsRef.current.filter((c) => c.id !== checklistId);
      checklistsRef.current = next;
      setChecklists(next);
      setSelectedChecklistId((prev) => (prev === checklistId ? next[0]?.id ?? null : prev));
      if (current) {
        logActivity({
          type: 'deleted',
          title: current.title,
        });
      }
      showToast('Checklist removed');
    },
    [logActivity, showToast]
  );

  const handleClearActivity = useCallback(() => {
    setActivity([]);
    showToast('Activity log cleared');
  }, [showToast]);

  const handleOpenChecklist = useCallback((checklistId: string) => {
    setSelectedChecklistId(checklistId);
    setActiveView('checklist');
  }, []);

  const handleAskByVoice = useCallback(
    (prompt: string) => {
      setActiveView('voice');
      if (liveVoice.isActive) {
        liveVoice.sendTextDuringCall(prompt);
      } else {
        liveVoice.startCall(prompt);
      }
    },
    [liveVoice]
  );

  const handlePrimaryVoiceAction = useCallback(() => {
    if (liveVoice.isActive) {
      liveVoice.endCall();
    } else {
      setActiveView('voice');
      liveVoice.startCall();
    }
  }, [liveVoice]);

  const handleClearHistory = useCallback(() => {
    storage.clearHistory();
    setMessages([]);
    showToast('Conversation history cleared');
  }, [showToast]);

  return (
    <div className="min-h-screen flex flex-col bg-[#faf7f1] text-[#1c1917]">
      <Header
        activeView={activeView}
        onSelectView={setActiveView}
        voiceStatus={liveVoice.status}
        isVoiceActive={liveVoice.isActive}
        onPrimaryVoiceAction={handlePrimaryVoiceAction}
        savedChecklistsCount={activeChecklistsCount}
      />

      <main className="flex-1">
        {activeView === 'voice' ? (
          <VoiceDesk
            language={language}
            onChangeLanguage={setLanguage}
            district={selectedDistrict}
            onChangeDistrictId={setDistrictId}
            voicePersona={voicePersona}
            onChangeVoicePersona={setVoicePersona}
            voiceStatus={liveVoice.status}
            isVoiceActive={liveVoice.isActive}
            isMuted={liveVoice.isMuted}
            hasMic={liveVoice.hasMic}
            micNotice={liveVoice.micNotice}
            micLevel={liveVoice.micLevel}
            speakerLevel={liveVoice.speakerLevel}
            voiceError={liveVoice.errorMessage}
            liveUserDraft={liveVoice.liveUserDraft}
            liveAssistantDraft={liveVoice.liveAssistantDraft}
            onStartVoice={liveVoice.startCall}
            onEndVoice={liveVoice.endCall}
            onToggleMute={liveVoice.toggleMute}
            onSendTextDuringCall={liveVoice.sendTextDuringCall}
            messages={messages}
            isSendingText={isSendingText}
            textError={textError}
            onSendTextMessage={handleSendTextMessage}
            onClearHistory={handleClearHistory}
            activeChecklist={activeChecklist}
            isGeneratingGuide={isGeneratingGuide}
            onGenerateChecklistFromText={(topic) => handleBuildChecklist(topic, 'text', true)}
            onOpenChecklist={handleOpenChecklist}
            onClearVoiceError={liveVoice.clearError}
          />
        ) : activeView === 'services' ? (
          <ServicesExplorer
            language={language}
            district={selectedDistrict}
            isGeneratingGuide={isGeneratingGuide}
            onAskByVoice={handleAskByVoice}
            onBuildChecklist={(topic) => handleBuildChecklist(topic, 'services', true)}
          />
        ) : activeView === 'portals' ? (
          <PortalsDirectory
            language={language}
            district={selectedDistrict}
            onChangeDistrictId={setDistrictId}
          />
        ) : (
          <ChecklistView
            checklists={checklists}
            selectedChecklistId={selectedChecklistId}
            activity={activity}
            isGeneratingGuide={isGeneratingGuide}
            guideError={guideError}
            onSelectChecklist={setSelectedChecklistId}
            onBuildChecklist={(topic) => handleBuildChecklist(topic, 'manual', true)}
            onCreateBlankChecklist={handleCreateBlankChecklist}
            onToggleItem={handleToggleChecklistItem}
            onAddItem={handleAddChecklistItem}
            onRemoveItem={handleRemoveChecklistItem}
            onToggleSubmitted={handleToggleSubmitted}
            onUpdateMeta={handleUpdateChecklistMeta}
            onDeleteChecklist={handleDeleteChecklist}
            onClearActivity={handleClearActivity}
            onDismissError={() => setGuideError(null)}
          />
        )}
      </main>

      <footer className="no-print border-t border-[#e2dacb] bg-[#f2ece1]/45 mt-6">
        <div className="max-w-3xl mx-auto px-4 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[11px] text-[#5f594f]">
          <p className="leading-relaxed">
            PrajaSetu is an informational AI guide for Andhra Pradesh—not a government authority. Verify details on <span className="font-mono">ap.gov.in</span> or at your Sachivalayam.
          </p>
          <p className="whitespace-nowrap shrink-0 font-mono tabular-nums text-[#0f5257]">
            1100 · 1912 · 1967 · 112
          </p>
        </div>
      </footer>

      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg bg-[#0f5257] text-white text-xs font-medium shadow-md max-w-[90vw] truncate"
        >
          {toast}
        </div>
      ) : null}
    </div>
  );
}
