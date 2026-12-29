import { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  History,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ActivityEntry,
  ChecklistItem,
  ChecklistItemKind,
  ChecklistStatus,
  TrackedChecklist,
} from '../types';
import { normalizePortalUrl } from '../lib/officialLinks';

interface ChecklistViewProps {
  checklists: TrackedChecklist[];
  selectedChecklistId: string | null;
  activity: ActivityEntry[];
  isGeneratingGuide: boolean;
  guideError: string | null;
  onSelectChecklist: (id: string) => void;
  onBuildChecklist: (topic: string) => void;
  onCreateBlankChecklist: (title: string) => void;
  onToggleItem: (checklistId: string, itemId: string) => void;
  onAddItem: (checklistId: string, text: string, kind: ChecklistItemKind) => void;
  onRemoveItem: (checklistId: string, itemId: string) => void;
  onToggleSubmitted: (checklistId: string) => void;
  onUpdateMeta: (
    checklistId: string,
    patch: { referenceNumber?: string; notes?: string }
  ) => void;
  onDeleteChecklist: (checklistId: string) => void;
  onClearActivity: () => void;
  onDismissError: () => void;
}

const STATUS_META: Record<
  ChecklistStatus,
  { label: string; className: string }
> = {
  not_started: {
    label: 'Not started',
    className: 'bg-[#f2ece1] text-[#5f594f] border-[#e2dacb]',
  },
  in_progress: {
    label: 'In progress',
    className: 'bg-[#fbf0e6] text-[#a95412] border-[#c96a1b]/30',
  },
  ready: {
    label: 'Ready to submit',
    className: 'bg-[#e8f1f1] text-[#0f5257] border-[#0f5257]/25',
  },
  submitted: {
    label: 'Submitted',
    className: 'bg-[#0f5257] text-white border-[#0f5257]',
  },
};

function formatTimeShort(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86_400) return `${Math.floor(diffSec / 3600)}h ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function activityVerbLabel(type: ActivityEntry['type']): string {
  switch (type) {
    case 'created':
      return 'Created';
    case 'checked':
      return 'Completed';
    case 'unchecked':
      return 'Unchecked';
    case 'added_item':
      return 'Added';
    case 'removed_item':
      return 'Removed';
    case 'submitted':
      return 'Submitted';
    case 'reopened':
      return 'Reopened';
    case 'deleted':
      return 'Deleted';
    case 'question':
      return 'Asked';
    case 'note':
      return 'Updated';
  }
}

export function ChecklistView({
  checklists,
  selectedChecklistId,
  activity,
  isGeneratingGuide,
  guideError,
  onSelectChecklist,
  onBuildChecklist,
  onCreateBlankChecklist,
  onToggleItem,
  onAddItem,
  onRemoveItem,
  onToggleSubmitted,
  onUpdateMeta,
  onDeleteChecklist,
  onClearActivity,
  onDismissError,
}: ChecklistViewProps) {
  const [tab, setTab] = useState<'lists' | 'activity'>('lists');
  const [newTopic, setNewTopic] = useState('');
  const [newItemText, setNewItemText] = useState('');
  const [newItemKind, setNewItemKind] = useState<ChecklistItemKind>('custom');

  const selected = useMemo(
    () => checklists.find((c) => c.id === selectedChecklistId) ?? checklists[0] ?? null,
    [checklists, selectedChecklistId]
  );

  const stats = useMemo(() => {
    const activeCount = checklists.filter((c) => c.status !== 'submitted').length;
    const submittedCount = checklists.filter((c) => c.status === 'submitted').length;
    const totalTasks = checklists.reduce((sum, c) => sum + c.items.length, 0);
    const doneTasks = checklists.reduce(
      (sum, c) => sum + c.items.filter((i) => i.checked).length,
      0
    );
    const pct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;
    return { activeCount, submittedCount, totalTasks, doneTasks, pct };
  }, [checklists]);

  const handleBuildSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTopic.trim();
    if (!trimmed || isGeneratingGuide) return;
    setTab('lists');
    onBuildChecklist(trimmed);
    setNewTopic('');
  };

  const handleBlankCreate = () => {
    const trimmed = newTopic.trim();
    if (!trimmed) return;
    setTab('lists');
    onCreateBlankChecklist(trimmed);
    setNewTopic('');
  };

  const handleAddItemSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const trimmed = newItemText.trim();
    if (!trimmed) return;
    onAddItem(selected.id, trimmed, newItemKind);
    setNewItemText('');
  };

  const renderSection = (title: string, items: ChecklistItem[], isTelugu: boolean) => {
    if (!selected || items.length === 0) return null;
    const sectionDone = items.filter((i) => i.checked).length;

    return (
      <section className="py-4 border-b border-[#e2dacb] last:border-b-0">
        <div className="flex items-center justify-between mb-2.5">
          <h3 className={`text-xs font-semibold uppercase tracking-wide text-[#5f594f] ${isTelugu ? 'font-telugu normal-case tracking-normal' : ''}`}>
            {title}
          </h3>
          <span className="font-mono text-[11px] tabular-nums text-[#5f594f]">
            {sectionDone}/{items.length}
          </span>
        </div>

        <ul className="divide-y divide-[#e2dacb]/70">
          {items.map((item) => (
            <li key={item.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start gap-2.5 group">
              <label className="flex-1 flex items-start gap-2.5 cursor-pointer min-w-0">
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={() => onToggleItem(selected.id, item.id)}
                  className="sr-only"
                />
                <span
                  aria-hidden="true"
                  className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-colors ${
                    item.checked
                      ? 'bg-[#0f5257] border-[#0f5257] text-white'
                      : 'border-[#d1c6b3] bg-[#faf7f1] group-hover:border-[#0f5257]'
                  }`}
                >
                  {item.checked ? <Check className="w-3 h-3" strokeWidth={2.75} /> : null}
                </span>
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-sm leading-snug ${
                      item.checked ? 'line-through text-[#5f594f]' : 'text-[#1c1917]'
                    } ${isTelugu ? 'font-telugu' : ''}`}
                  >
                    {item.text}
                  </p>
                  {item.note ? (
                    <p className={`mt-0.5 text-xs text-[#5f594f] leading-relaxed ${isTelugu ? 'font-telugu' : ''}`}>
                      {item.note}
                    </p>
                  ) : null}
                  {item.checked && item.completedAt ? (
                    <p className="mt-0.5 text-[10px] font-mono text-[#0f5257]/80">
                      Done {formatDateTime(item.completedAt)}
                    </p>
                  ) : null}
                </div>
              </label>

              <button
                type="button"
                onClick={() => onRemoveItem(selected.id, item.id)}
                aria-label={`Remove ${item.text}`}
                title="Remove item"
                className="no-print p-1 text-[#5f594f]/60 hover:text-[#8c2f27] rounded transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-5 sm:py-6 space-y-5">
      {/* Header + Live Progress Summary */}
      <section className="no-print space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="space-y-1">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#0f5257]">
              Progress Checklist
            </h1>
            <p className="text-xs sm:text-sm text-[#5f594f]">
              Track every document, step, receipt number, and action you take.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Checklist view"
            className="inline-flex items-center p-0.5 bg-[#f2ece1] border border-[#e2dacb] rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'lists'}
              onClick={() => setTab('lists')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                tab === 'lists'
                  ? 'bg-[#0f5257] text-white'
                  : 'text-[#5f594f] hover:text-[#1c1917]'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              Checklists ({checklists.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'activity'}
              onClick={() => setTab('activity')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                tab === 'activity'
                  ? 'bg-[#0f5257] text-white'
                  : 'text-[#5f594f] hover:text-[#1c1917]'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Activity ({activity.length})
            </button>
          </div>
        </div>

        {/* Summary Metrics Strip */}
        <div className="bg-[#fffdf9] border border-[#e2dacb] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-5 text-xs">
            <div>
              <span className="text-[#5f594f] block text-[11px]">Active</span>
              <span className="font-mono text-sm font-semibold tabular-nums text-[#1c1917]">
                {stats.activeCount}
              </span>
            </div>
            <div>
              <span className="text-[#5f594f] block text-[11px]">Submitted</span>
              <span className="font-mono text-sm font-semibold tabular-nums text-[#0f5257]">
                {stats.submittedCount}
              </span>
            </div>
            <div>
              <span className="text-[#5f594f] block text-[11px]">Tasks done</span>
              <span className="font-mono text-sm font-semibold tabular-nums text-[#1c1917]">
                {stats.doneTasks}/{stats.totalTasks}
              </span>
            </div>
          </div>

          <div className="flex-1 min-w-[140px] max-w-[220px] space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[#5f594f]">
              <span>Overall progress</span>
              <span className="font-mono tabular-nums font-semibold text-[#0f5257]">
                {stats.pct}%
              </span>
            </div>
            <div className="h-1.5 w-full bg-[#f2ece1] rounded-full overflow-hidden">
              <div
                style={{
                  width: `${stats.pct}%`,
                  transition: 'width 200ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
                className="h-full bg-[#0f5257]"
              />
            </div>
          </div>
        </div>

        {/* New Checklist Composer */}
        <form onSubmit={handleBuildSubmit} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={newTopic}
            onChange={(e) => setNewTopic(e.target.value)}
            placeholder="Add a service or task (e.g., Income Certificate, Ration Card, లేదా జనన ధృవీకరణ)"
            className="flex-1 bg-[#fffdf9] border border-[#e2dacb] rounded-lg px-3 py-2 text-sm text-[#1c1917] placeholder:text-[#5f594f]/70 focus:outline-none focus:border-[#0f5257]"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleBlankCreate}
              disabled={!newTopic.trim()}
              className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg border border-[#e2dacb] bg-[#faf7f1] hover:border-[#0f5257]/50 text-[#1c1917] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
            >
              <Plus className="w-3.5 h-3.5" />
              Blank List
            </button>
            <button
              type="submit"
              disabled={!newTopic.trim() || isGeneratingGuide}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0f5257] hover:bg-[#0b3d41] disabled:bg-[#d1c6b3] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <ClipboardList className="w-3.5 h-3.5" />
              {isGeneratingGuide ? 'Building...' : 'Build Checklist'}
            </button>
          </div>
        </form>

        {guideError ? (
          <div className="text-xs text-[#7a3706] bg-[#fbf0e6] border border-[#c96a1b]/30 rounded-lg px-3 py-2.5 flex items-center justify-between gap-2">
            <span>{guideError}</span>
            <button
              type="button"
              onClick={onDismissError}
              aria-label="Dismiss error"
              className="p-0.5 text-[#7a3706]/80 hover:text-[#7a3706] cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : null}
      </section>

      {tab === 'activity' ? (
        /* Activity Log View */
        <section className="bg-[#fffdf9] border border-[#e2dacb] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#e2dacb] bg-[#faf7f1]/70 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#1c1917]">Activity Tracker</h2>
            {activity.length > 0 ? (
              <button
                type="button"
                onClick={onClearActivity}
                className="text-[11px] font-medium text-[#5f594f] hover:text-[#8c2f27] cursor-pointer"
              >
                Clear log
              </button>
            ) : null}
          </div>

          {activity.length === 0 ? (
            <div className="px-4 py-10 text-center space-y-1.5">
              <Clock className="w-6 h-6 text-[#5f594f]/60 mx-auto" />
              <p className="text-xs text-[#5f594f]">
                No activity yet. Ask a question, create a checklist, or tick off tasks and everything will be tracked here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#e2dacb]/70 max-h-[520px] overflow-y-auto">
              {activity.map((entry) => (
                <li key={entry.id} className="px-4 py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-xs text-[#1c1917] leading-relaxed">
                      <span className="font-semibold text-[#0f5257] mr-1.5">
                        {activityVerbLabel(entry.type)}
                      </span>
                      <span className="break-words">{entry.title}</span>
                    </p>
                    {entry.detail ? (
                      <p className="text-[11px] text-[#5f594f] break-words">{entry.detail}</p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {entry.checklistId &&
                    checklists.some((c) => c.id === entry.checklistId) ? (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectChecklist(entry.checklistId!);
                          setTab('lists');
                        }}
                        className="text-[11px] font-medium text-[#c96a1b] hover:underline cursor-pointer"
                      >
                        Open
                      </button>
                    ) : null}
                    <span className="font-mono text-[10px] text-[#5f594f] whitespace-nowrap">
                      {formatTimeShort(entry.timestamp)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : checklists.length === 0 ? (
        /* Empty Checklists State */
        <section className="bg-[#fffdf9] border border-[#e2dacb] rounded-xl p-8 text-center space-y-3">
          {isGeneratingGuide ? (
            <>
              <p className="text-sm font-semibold text-[#0f5257]">Creating your checklist...</p>
              <div className="h-3 w-1/2 mx-auto bg-[#f2ece1] rounded animate-pulse" />
              <div className="h-12 w-full bg-[#f2ece1]/70 rounded animate-pulse" />
            </>
          ) : (
            <>
              <ClipboardList className="w-8 h-8 text-[#0f5257]/60 mx-auto" strokeWidth={1.5} />
              <h2 className="font-display text-lg font-semibold text-[#1c1917]">
                Start your first progress checklist
              </h2>
              <p className="text-xs text-[#5f594f] max-w-sm mx-auto">
                Type a service above, create a blank to-do list, or pick a common AP service below.
              </p>
              <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                {['Income Certificate', 'Birth Certificate', 'NTR Bharosa Pension'].map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => onBuildChecklist(topic)}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#e2dacb] bg-[#faf7f1] hover:border-[#0f5257] text-[#0f5257] cursor-pointer"
                  >
                    + {topic}
                  </button>
                ))}
              </div>
            </>
          )}
        </section>
      ) : (
        /* Tracked Checklists List + Selected Detail Sheet */
        <div className="space-y-4">
          {/* Selector cards shown only when user has 2+ tracked checklists */}
          {checklists.length > 1 ? (
            <section className="no-print grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {checklists.map((c) => {
                const done = c.items.filter((i) => i.checked).length;
                const pct = c.items.length > 0 ? Math.round((done / c.items.length) * 100) : 0;
                const isSelected = selected?.id === c.id;
                const meta = STATUS_META[c.status];
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectChecklist(c.id)}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer space-y-2 ${
                      isSelected
                        ? 'bg-[#fffdf9] border-[#0f5257] shadow-xs'
                        : 'bg-[#fffdf9]/70 border-[#e2dacb] hover:border-[#0f5257]/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className={`text-sm font-semibold text-[#1c1917] line-clamp-1 ${c.language === 'te' ? 'font-telugu' : ''}`}>
                        {c.title}
                      </p>
                      <span className={`px-1.5 py-0.5 text-[10px] font-medium rounded border whitespace-nowrap shrink-0 ${meta.className}`}>
                        {meta.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-1.5 bg-[#f2ece1] rounded-full overflow-hidden">
                        <div style={{ width: `${pct}%` }} className="h-full bg-[#0f5257]" />
                      </div>
                      <span className="font-mono text-[11px] tabular-nums text-[#5f594f]">
                        {done}/{c.items.length}
                      </span>
                    </div>
                  </button>
                );
              })}
            </section>
          ) : null}

          {selected ? (
            <article className="bg-[#fffdf9] border border-[#e2dacb] rounded-xl p-4 sm:p-6 print-sheet space-y-4">
              {/* Checklist Header */}
              <header className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#e2dacb]">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 text-[11px] font-medium rounded border ${STATUS_META[selected.status].className}`}
                    >
                      {STATUS_META[selected.status].label}
                    </span>
                    <span className="text-[11px] text-[#5f594f]">
                      Updated {formatTimeShort(selected.updatedAt)}
                    </span>
                    {selected.districtName ? (
                      <span className="text-[11px] text-[#5f594f]">· {selected.districtName}</span>
                    ) : null}
                  </div>
                  <h2
                    className={`font-display text-xl font-semibold text-[#0f5257] leading-snug ${
                      selected.language === 'te' ? 'font-telugu' : ''
                    }`}
                  >
                    {selected.title}
                  </h2>
                  {selected.department || selected.officeToApproach ? (
                    <p className={`text-xs text-[#5f594f] ${selected.language === 'te' ? 'font-telugu' : ''}`}>
                      {[selected.department, selected.officeToApproach].filter(Boolean).join(' · ')}
                    </p>
                  ) : null}
                  {selected.helpline ? (
                    <p className="inline-flex items-center gap-1 text-xs text-[#0f5257] font-mono tabular-nums">
                      <Phone className="w-3 h-3" />
                      {selected.helpline}
                    </p>
                  ) : null}
                </div>

                <div className="no-print flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleSubmitted(selected.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      selected.status === 'submitted'
                        ? 'bg-[#f2ece1] text-[#1c1917] border border-[#e2dacb] hover:border-[#0f5257]/40'
                        : 'bg-[#c96a1b] hover:bg-[#a95412] text-white'
                    }`}
                  >
                    {selected.status === 'submitted' ? (
                      <>
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reopen
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Mark Submitted
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#e2dacb] bg-[#faf7f1] text-[#1c1917] hover:border-[#0f5257]/40 transition-colors cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteChecklist(selected.id)}
                    aria-label="Delete checklist"
                    title="Delete checklist"
                    className="p-1.5 rounded-lg border border-[#e2dacb] text-[#5f594f] hover:text-[#8c2f27] hover:border-[#8c2f27]/40 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </header>

              {/* Progress Bar */}
              {(() => {
                const done = selected.items.filter((i) => i.checked).length;
                const total = selected.items.length;
                const pct = total > 0 ? Math.round((done / total) * 100) : 0;
                return (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-[#5f594f]">
                      <span>
                        <strong className="font-mono tabular-nums text-[#1c1917]">
                          {done}/{total}
                        </strong>{' '}
                        tasks completed
                      </span>
                      <span className="font-mono tabular-nums text-[#0f5257] font-semibold">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-2 w-full bg-[#f2ece1] rounded-full overflow-hidden">
                      <div
                        style={{
                          width: `${pct}%`,
                          transition: 'width 200ms cubic-bezier(0.16, 1, 0.3, 1)',
                        }}
                        className="h-full bg-[#0f5257]"
                      />
                    </div>
                  </div>
                );
              })()}

              {/* Checkable Sections */}
              <div>
                {selected.items.length === 0 ? (
                  <p className="py-4 text-xs text-[#5f594f] text-center">
                    No tasks added yet. Add your first document or step below.
                  </p>
                ) : (
                  <>
                    {renderSection(
                      selected.language === 'te' ? 'అవసరమైన పత్రాలు (Documents)' : 'Documents to Prepare',
                      selected.items.filter((i) => i.kind === 'document'),
                      selected.language === 'te'
                    )}
                    {renderSection(
                      selected.language === 'te' ? 'చేయవలసిన దశలు (Steps)' : 'Steps to Follow',
                      selected.items.filter((i) => i.kind === 'step'),
                      selected.language === 'te'
                    )}
                    {renderSection(
                      selected.language === 'te' ? 'నా అదనపు పనులు (My Tasks)' : 'My Added Tasks',
                      selected.items.filter((i) => i.kind === 'custom'),
                      selected.language === 'te'
                    )}
                  </>
                )}
              </div>

              {/* Add Item Inline Form */}
              <form
                onSubmit={handleAddItemSubmit}
                className="no-print pt-3 border-t border-[#e2dacb] flex flex-col sm:flex-row gap-2"
              >
                <select
                  aria-label="Item type"
                  value={newItemKind}
                  onChange={(e) => setNewItemKind(e.target.value as ChecklistItemKind)}
                  className="bg-[#faf7f1] border border-[#e2dacb] rounded-lg px-2.5 py-2 text-xs text-[#1c1917] focus:outline-none focus:border-[#0f5257]"
                >
                  <option value="custom">Task</option>
                  <option value="document">Document</option>
                  <option value="step">Step</option>
                </select>
                <input
                  type="text"
                  value={newItemText}
                  onChange={(e) => setNewItemText(e.target.value)}
                  placeholder="Add a document, step, or reminder..."
                  className="flex-1 bg-[#faf7f1] border border-[#e2dacb] rounded-lg px-3 py-2 text-xs text-[#1c1917] placeholder:text-[#5f594f]/70 focus:outline-none focus:border-[#0f5257]"
                />
                <button
                  type="submit"
                  disabled={!newItemText.trim()}
                  className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg bg-[#0f5257] hover:bg-[#0b3d41] disabled:bg-[#d1c6b3] text-white transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </form>

              {/* Receipt / Reference Number & Personal Notes */}
              <section className="pt-4 border-t border-[#e2dacb] grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="chk-ref-input"
                    className="block text-[11px] font-medium text-[#5f594f]"
                  >
                    Application / Receipt No.
                  </label>
                  <input
                    id="chk-ref-input"
                    type="text"
                    value={selected.referenceNumber ?? ''}
                    onChange={(e) =>
                      onUpdateMeta(selected.id, { referenceNumber: e.target.value })
                    }
                    placeholder="e.g., MEESEVA / CGC123456"
                    className="w-full bg-[#faf7f1] border border-[#e2dacb] rounded-lg px-3 py-2 text-xs font-mono text-[#1c1917] placeholder:text-[#5f594f]/60 focus:outline-none focus:border-[#0f5257]"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="chk-notes-input"
                    className="block text-[11px] font-medium text-[#5f594f]"
                  >
                    Personal Notes
                  </label>
                  <input
                    id="chk-notes-input"
                    type="text"
                    value={selected.notes ?? ''}
                    onChange={(e) => onUpdateMeta(selected.id, { notes: e.target.value })}
                    placeholder="e.g., Visit Sachivalayam on Monday morning"
                    className="w-full bg-[#faf7f1] border border-[#e2dacb] rounded-lg px-3 py-2 text-xs text-[#1c1917] placeholder:text-[#5f594f]/60 focus:outline-none focus:border-[#0f5257]"
                  />
                </div>
              </section>

              {/* Official Portal Footer */}
              {(() => {
                const safeUrl = normalizePortalUrl(selected.portalUrl);
                if (!safeUrl && !selected.submittedAt) return null;
                return (
                  <footer className="pt-3 border-t border-[#e2dacb]/80 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5f594f]">
                    <span>
                      {selected.submittedAt
                        ? `Submitted ${formatDateTime(selected.submittedAt)}`
                        : selected.portalName || 'Official portal'}
                    </span>
                    {safeUrl ? (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="no-print inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#e8f1f1] hover:bg-[#0f5257] text-[#0f5257] hover:text-white transition-colors"
                      >
                        Open Official Portal
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : null}
                  </footer>
                );
              })()}
            </article>
          ) : null}
        </div>
      )}
    </div>
  );
}
