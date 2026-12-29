import type {
  ActivityEntry,
  ChecklistItem,
  ChecklistStatus,
  ConversationMessage,
  LanguagePreference,
  ServiceGuide,
  TrackedChecklist,
  VoicePersona,
} from '../types';
import { normalizePortalUrl } from './officialLinks';

const KEYS = {
  language: 'prajasetu.language.v1',
  districtId: 'prajasetu.district.v1',
  voicePersona: 'prajasetu.voice.v1',
  messages: 'prajasetu.messages.v1',
  legacyGuides: 'prajasetu.guides.v1',
  checklists: 'prajasetu.checklists.v2',
  activity: 'prajasetu.activity.v2',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function extractChecklistMatchKey(
  item: Pick<TrackedChecklist, 'title' | 'language'>
): string {
  const raw = (item.title || '').toLowerCase().trim();
  const paren = raw.match(/\(([^)]+)\)/)?.[1]?.trim();
  const base = raw
    .replace(/\(.*?\)/g, ' ')
    .replace(/\b(andhra pradesh|ap|application|checklist|documents|guide|status|portal|process|steps|online)\b/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const keyPart = (item.language === 'te' && paren ? paren : base || paren || raw)
    .replace(/\s+/g, ' ')
    .trim();
  return `${keyPart}::${item.language}`;
}

export function computeChecklistStatus(
  items: ChecklistItem[],
  currentStatus: ChecklistStatus
): ChecklistStatus {
  if (currentStatus === 'submitted') return 'submitted';
  if (items.length === 0) return 'not_started';
  const doneCount = items.filter((i) => i.checked).length;
  if (doneCount === 0) return 'not_started';
  if (doneCount === items.length) return 'ready';
  return 'in_progress';
}

export function dedupeChecklists(list: TrackedChecklist[]): TrackedChecklist[] {
  const result: TrackedChecklist[] = [];
  const indexByKey = new Map<string, number>();

  for (const entry of list) {
    const key = extractChecklistMatchKey(entry);
    const existingIdx = indexByKey.get(key);
    if (existingIdx === undefined) {
      indexByKey.set(key, result.length);
      result.push(entry);
      continue;
    }

    // Keep the newer entry while preserving checked items, custom tasks, reference #, and notes
    const newer = result[existingIdx];
    const olderCheckedByText = new Map(
      entry.items
        .filter((i) => i.checked)
        .map((i) => [i.text.toLowerCase().trim(), i.completedAt])
    );
    const mergedCustom = entry.items.filter(
      (oldItem) =>
        (oldItem.kind === 'custom' || oldItem.userAdded) &&
        !newer.items.some(
          (n) => n.text.toLowerCase().trim() === oldItem.text.toLowerCase().trim()
        )
    );
    const mergedItems: ChecklistItem[] = [
      ...newer.items.map((item) => {
        const keyText = item.text.toLowerCase().trim();
        if (item.checked || !olderCheckedByText.has(keyText)) return item;
        return {
          ...item,
          checked: true,
          completedAt: olderCheckedByText.get(keyText),
        };
      }),
      ...mergedCustom,
    ];
    const preservedStatus =
      newer.status === 'submitted' || entry.status === 'submitted'
        ? 'submitted'
        : computeChecklistStatus(mergedItems, newer.status);

    result[existingIdx] = {
      ...newer,
      department: newer.department || entry.department,
      officeToApproach: newer.officeToApproach || entry.officeToApproach,
      portalName: newer.portalName || entry.portalName,
      portalUrl: newer.portalUrl || entry.portalUrl,
      helpline: newer.helpline || entry.helpline,
      districtName: newer.districtName || entry.districtName,
      referenceNumber: newer.referenceNumber || entry.referenceNumber,
      notes: newer.notes || entry.notes,
      submittedAt: newer.submittedAt || entry.submittedAt,
      items: mergedItems,
      status: preservedStatus,
    };
  }

  return result;
}

export function guideToChecklist(
  guide: ServiceGuide,
  source: TrackedChecklist['source']
): TrackedChecklist {
  const now = new Date().toISOString();
  const seenTexts = new Set<string>();
  const items: ChecklistItem[] = [];

  for (let i = 0; i < guide.documents.length; i++) {
    const doc = guide.documents[i];
    const text = (doc.name || '').trim();
    if (!text) continue;
    const norm = `doc::${text.toLowerCase()}`;
    if (seenTexts.has(norm)) continue;
    seenTexts.add(norm);
    const noteParts = [
      doc.whyNeeded?.trim(),
      doc.whereToObtain?.trim() ? `Get from: ${doc.whereToObtain.trim()}` : '',
    ].filter(Boolean);
    items.push({
      id: `doc-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      kind: 'document',
      note: noteParts.join(' · ') || undefined,
      checked: Boolean(doc.checked),
      completedAt: doc.checked ? now : undefined,
    });
  }

  for (let i = 0; i < guide.steps.length; i++) {
    const stepText = (guide.steps[i] || '').trim();
    if (!stepText) continue;
    const norm = `step::${stepText.toLowerCase()}`;
    if (seenTexts.has(norm)) continue;
    seenTexts.add(norm);
    items.push({
      id: `step-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      text: stepText,
      kind: 'step',
      checked: false,
    });
  }

  return {
    id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: guide.serviceTitle,
    language: guide.language === 'te' ? 'te' : 'en',
    department: guide.department || undefined,
    officeToApproach: guide.officeToApproach || undefined,
    portalName: guide.onlinePortal?.name || undefined,
    portalUrl: normalizePortalUrl(guide.onlinePortal?.url) || undefined,
    helpline: guide.helpline || undefined,
    districtName: guide.districtName || undefined,
    status: computeChecklistStatus(items, 'not_started'),
    source,
    items,
    createdAt: now,
    updatedAt: now,
  };
}

export const storage = {
  loadLanguage(): LanguagePreference {
    try {
      const val = window.localStorage.getItem(KEYS.language);
      if (val === 'te' || val === 'en' || val === 'auto') return val;
    } catch {
      // ignore storage access errors
    }
    return 'auto';
  },
  saveLanguage(lang: LanguagePreference): void {
    try {
      window.localStorage.setItem(KEYS.language, lang);
    } catch {
      // ignore
    }
  },
  loadDistrictId(): string {
    try {
      return window.localStorage.getItem(KEYS.districtId) || '';
    } catch {
      return '';
    }
  },
  saveDistrictId(id: string): void {
    try {
      window.localStorage.setItem(KEYS.districtId, id);
    } catch {
      // ignore
    }
  },
  loadVoicePersona(): VoicePersona {
    try {
      const val = window.localStorage.getItem(KEYS.voicePersona);
      if (val === 'Kore' || val === 'Zephyr' || val === 'Puck' || val === 'Charon') return val;
    } catch {
      // ignore
    }
    return 'Kore';
  },
  saveVoicePersona(persona: VoicePersona): void {
    try {
      window.localStorage.setItem(KEYS.voicePersona, persona);
    } catch {
      // ignore
    }
  },
  loadMessages(): ConversationMessage[] {
    const raw = readJson<unknown>(KEYS.messages, []);
    if (!Array.isArray(raw)) return [];
    return (raw as ConversationMessage[])
      .filter((m) => m && typeof m === 'object' && typeof m.id === 'string' && typeof m.text === 'string')
      .slice(-60);
  },
  saveMessages(messages: ConversationMessage[]): void {
    writeJson(
      KEYS.messages,
      messages.filter((m) => !m.isStreaming).slice(-60)
    );
  },
  loadChecklists(): TrackedChecklist[] {
    // Clear legacy v1 checklist store completely
    try {
      window.localStorage.removeItem(KEYS.legacyGuides);
    } catch {
      // ignore
    }
    const raw = readJson<unknown>(KEYS.checklists, []);
    if (!Array.isArray(raw)) return [];
    const valid = (raw as TrackedChecklist[]).filter(
      (c) =>
        c &&
        typeof c === 'object' &&
        typeof c.id === 'string' &&
        typeof c.title === 'string' &&
        Array.isArray(c.items)
    );
    return dedupeChecklists(valid).slice(0, 30);
  },
  saveChecklists(list: TrackedChecklist[]): void {
    writeJson(KEYS.checklists, dedupeChecklists(list).slice(0, 30));
  },
  loadActivity(): ActivityEntry[] {
    const raw = readJson<unknown>(KEYS.activity, []);
    if (!Array.isArray(raw)) return [];
    return (raw as ActivityEntry[])
      .filter((a) => a && typeof a === 'object' && typeof a.id === 'string' && typeof a.title === 'string')
      .slice(0, 100);
  },
  saveActivity(entries: ActivityEntry[]): void {
    writeJson(KEYS.activity, entries.slice(0, 100));
  },
  clearHistory(): void {
    try {
      window.localStorage.removeItem(KEYS.messages);
    } catch {
      // ignore
    }
  },
};
