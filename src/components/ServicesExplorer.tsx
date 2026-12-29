import { useMemo, useState } from 'react';
import { ClipboardList, ExternalLink, Mic, Search } from 'lucide-react';
import { AP_SERVICES } from '../data/andhraPradesh';
import type { APDistrict, LanguagePreference, ServiceCatalogItem, ServiceCategory } from '../types';

interface ServicesExplorerProps {
  language: LanguagePreference;
  district?: APDistrict;
  isGeneratingGuide: boolean;
  onAskByVoice: (prompt: string) => void;
  onBuildChecklist: (topic: string) => void;
}

const CATEGORIES: Array<{ id: 'all' | ServiceCategory; label: string; labelTe: string }> = [
  { id: 'all', label: 'All', labelTe: 'అన్నీ' },
  { id: 'certificates', label: 'Certificates', labelTe: 'సర్టిఫికెట్లు' },
  { id: 'schemes', label: 'Schemes', labelTe: 'పథకాలు' },
  { id: 'problems', label: 'Problems', labelTe: 'సమస్యలు' },
  { id: 'departments', label: 'Departments', labelTe: 'శాఖలు' },
];

export function ServicesExplorer({
  language,
  district,
  isGeneratingGuide,
  onAskByVoice,
  onBuildChecklist,
}: ServicesExplorerProps) {
  const [category, setCategory] = useState<'all' | ServiceCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const prefersTelugu = language === 'te';

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return AP_SERVICES.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.titleEn.toLowerCase().includes(q) ||
        item.titleTe.toLowerCase().includes(q) ||
        item.departmentEn.toLowerCase().includes(q) ||
        item.summaryEn.toLowerCase().includes(q) ||
        item.summaryTe.toLowerCase().includes(q) ||
        item.portalName.toLowerCase().includes(q)
      );
    });
  }, [category, searchQuery]);

  const resolvePortalUrl = (item: ServiceCatalogItem): string => {
    if (item.id === 'electricity-problem' && district) {
      return district.discomUrl;
    }
    return item.portalUrl;
  };

  const resolvePortalName = (item: ServiceCatalogItem): string => {
    if (item.id === 'electricity-problem' && district) {
      return `${district.discom} Portal`;
    }
    return item.portalName;
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-5 sm:py-6 space-y-5">
      {/* Compact Header */}
      <header className="space-y-1">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#0f5257]">
          {prefersTelugu ? 'ప్రభుత్వ సేవలు' : 'AP Services'}
        </h1>
        <p className="text-xs sm:text-sm text-[#5f594f]">
          Browse departments, ask by voice, or build a printable document checklist.
        </p>
      </header>

      {/* Compact Filter & Search Row */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div
          role="group"
          aria-label="Service categories"
          className="flex flex-wrap items-center gap-1 p-0.5 bg-[#f2ece1] border border-[#e2dacb] rounded-lg"
        >
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                category === cat.id
                  ? 'bg-[#fffdf9] text-[#0f5257] shadow-xs'
                  : 'text-[#5f594f] hover:text-[#1c1917]'
              }`}
            >
              {prefersTelugu ? cat.labelTe : cat.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-56">
          <Search className="w-3.5 h-3.5 text-[#5f594f] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search service..."
            className="w-full bg-[#fffdf9] border border-[#e2dacb] rounded-lg pl-8 pr-3 py-1.5 text-xs text-[#1c1917] placeholder:text-[#5f594f]/70 focus:outline-none focus:border-[#0f5257]"
          />
        </div>
      </section>

      {/* Compact 2-Column Service Grid */}
      {filteredServices.length === 0 ? (
        <div className="bg-[#fffdf9] border border-[#e2dacb] rounded-xl p-8 text-center space-y-2">
          <p className="text-sm font-medium text-[#1c1917]">No matching services found for “{searchQuery}”.</p>
          <button
            type="button"
            disabled={!searchQuery.trim() || isGeneratingGuide}
            onClick={() => onBuildChecklist(searchQuery.trim())}
            className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0f5257] text-white disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          >
            <ClipboardList className="w-3.5 h-3.5" />
            {isGeneratingGuide ? 'Building...' : 'Generate Checklist'}
          </button>
        </div>
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {filteredServices.map((item) => {
            const portalUrl = resolvePortalUrl(item);
            const portalName = resolvePortalName(item);
            return (
              <article
                key={item.id}
                className="bg-[#fffdf9] border border-[#e2dacb] rounded-xl p-4 flex flex-col justify-between gap-3.5 hover:border-[#0f5257]/35 transition-colors duration-150"
              >
                <div className="space-y-1.5">
                  <p className="text-[11px] text-[#5f594f]">
                    <span className="capitalize">{item.category}</span>
                    {item.estimatedDays ? ` · ${item.estimatedDays}` : ''}
                  </p>

                  <h2 className={`font-display text-base font-semibold text-[#0f5257] leading-snug ${prefersTelugu ? 'font-telugu' : ''}`}>
                    {prefersTelugu ? item.titleTe : item.titleEn}
                  </h2>
                  <p className={`text-xs text-[#1c1917]/80 leading-relaxed line-clamp-2 ${prefersTelugu ? 'font-telugu' : ''}`}>
                    {prefersTelugu ? item.summaryTe : item.summaryEn}
                  </p>
                  <p className={`text-[11px] text-[#5f594f] pt-1 ${prefersTelugu ? 'font-telugu' : ''}`}>
                    {prefersTelugu ? item.departmentTe : item.departmentEn}
                  </p>
                </div>

                <div className="pt-2.5 border-t border-[#e2dacb]/70 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onAskByVoice(prefersTelugu ? item.starterPromptTe : item.starterPromptEn)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[#c96a1b] hover:bg-[#a95412] text-white transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Mic className="w-3 h-3" />
                      Ask
                    </button>
                    <button
                      type="button"
                      disabled={isGeneratingGuide}
                      onClick={() =>
                        onBuildChecklist(prefersTelugu ? item.starterPromptTe : item.titleEn)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-[#e2dacb] bg-[#faf7f1] hover:border-[#0f5257]/40 text-[#1c1917] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <ClipboardList className="w-3 h-3" />
                      Checklist
                    </button>
                  </div>

                  <a
                    href={portalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={portalName}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0f5257] hover:text-[#c96a1b]"
                  >
                    Portal
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
