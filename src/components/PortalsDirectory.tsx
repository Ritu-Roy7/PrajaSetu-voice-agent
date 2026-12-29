import { useMemo, useState } from 'react';
import { ExternalLink, MapPin, Phone, Search } from 'lucide-react';
import { AP_DISTRICTS, AP_PORTALS } from '../data/andhraPradesh';
import type { APDistrict, LanguagePreference, OfficialPortalItem } from '../types';

interface PortalsDirectoryProps {
  language: LanguagePreference;
  district?: APDistrict;
  onChangeDistrictId: (id: string) => void;
}

const PORTAL_FILTERS: Array<{ id: 'all' | OfficialPortalItem['category']; label: string }> = [
  { id: 'all', label: 'All Portals' },
  { id: 'certificates', label: 'Certificates' },
  { id: 'schemes', label: 'Schemes & Ration' },
  { id: 'land', label: 'Land Records' },
  { id: 'electricity', label: 'Electricity' },
  { id: 'grievance', label: 'Grievances' },
  { id: 'local', label: 'Local Bodies' },
];

export function PortalsDirectory({
  language,
  district,
  onChangeDistrictId,
}: PortalsDirectoryProps) {
  const [filter, setFilter] = useState<'all' | OfficialPortalItem['category']>('all');
  const [query, setQuery] = useState('');
  const prefersTelugu = language === 'te';

  const filteredPortals = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = AP_PORTALS.filter((p) => {
      if (filter !== 'all' && p.category !== filter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.teluguName.toLowerCase().includes(q) ||
        p.department.toLowerCase().includes(q) ||
        p.departmentTe.toLowerCase().includes(q) ||
        p.url.toLowerCase().includes(q) ||
        p.descriptionEn.toLowerCase().includes(q) ||
        p.descriptionTe.toLowerCase().includes(q)
      );
    });

    // Bring matching regional DISCOM portal to top when district is selected
    if (district) {
      return [...list].sort((a, b) => {
        const aMatch = a.discom === district.discom ? -1 : 0;
        const bMatch = b.discom === district.discom ? -1 : 0;
        return aMatch - bMatch;
      });
    }
    return list;
  }, [district, filter, query]);

  return (
    <div className="max-w-3xl mx-auto px-4 py-5 sm:py-6 space-y-5">
      {/* Compact Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#0f5257]">
            Official AP Portals
          </h1>
          <p className="text-xs sm:text-sm text-[#5f594f]">
            Direct links to authentic Andhra Pradesh government websites.
          </p>
        </div>

        <div className="w-full sm:w-56">
          <label htmlFor="portal-district-select" className="sr-only">
            Highlight DISCOM for your district
          </label>
          <div className="flex items-center gap-1.5 bg-[#fffdf9] border border-[#e2dacb] rounded-lg px-2.5 py-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#0f5257] shrink-0" />
            <select
              id="portal-district-select"
              value={district?.id || ''}
              onChange={(e) => onChangeDistrictId(e.target.value)}
              className="w-full min-w-0 bg-transparent text-xs text-[#1c1917] focus:outline-none"
            >
              <option value="">All 26 AP Districts</option>
              {AP_DISTRICTS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.discom})
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Filter Tabs + Search */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div
          role="group"
          aria-label="Portal categories"
          className="flex flex-wrap items-center gap-1 p-0.5 bg-[#f2ece1] border border-[#e2dacb] rounded-lg"
        >
          {PORTAL_FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-2 py-1 text-[11px] font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                filter === item.id
                  ? 'bg-[#fffdf9] text-[#0f5257] shadow-xs'
                  : 'text-[#5f594f] hover:text-[#1c1917]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-48">
          <Search className="w-3.5 h-3.5 text-[#5f594f] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter portals..."
            className="w-full bg-[#fffdf9] border border-[#e2dacb] rounded-lg pl-8 pr-3 py-1.5 text-xs text-[#1c1917] placeholder:text-[#5f594f]/70 focus:outline-none focus:border-[#0f5257]"
          />
        </div>
      </section>

      {/* Compact Portal List */}
      <section className="bg-[#fffdf9] border border-[#e2dacb] rounded-xl divide-y divide-[#e2dacb]/80 overflow-hidden">
        {filteredPortals.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-[#5f594f]">
            No matching portals found for “{query}”.
          </div>
        ) : null}
        {filteredPortals.map((portal) => {
          const isDistrictDiscom = Boolean(district && portal.discom === district.discom);
          return (
            <div
              key={portal.id}
              className={`px-4 py-3 flex items-center justify-between gap-3 transition-colors hover:bg-[#faf7f1]/70 ${
                isDistrictDiscom ? 'bg-[#e8f1f1]/45' : ''
              }`}
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-sm font-semibold text-[#0f5257] truncate">
                  {portal.name}
                  {isDistrictDiscom ? (
                    <span className="ml-2 text-[11px] font-medium text-[#c96a1b]">Your District</span>
                  ) : null}
                </p>
                <p className={`text-xs text-[#5f594f] line-clamp-1 ${prefersTelugu ? 'font-telugu' : ''}`}>
                  {prefersTelugu ? portal.descriptionTe : portal.descriptionEn}
                </p>
                {portal.helpline ? (
                  <p className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-[#5f594f]">
                    <Phone className="w-3 h-3 text-[#0f5257]" />
                    {portal.helpline}
                  </p>
                ) : null}
              </div>

              <a
                href={portal.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-[#e2dacb] bg-[#faf7f1] hover:border-[#0f5257] hover:text-[#0f5257] text-[#1c1917] transition-colors shrink-0"
              >
                Open
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          );
        })}
      </section>
    </div>
  );
}
