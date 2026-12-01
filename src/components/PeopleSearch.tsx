import React, { useMemo, useState } from 'react';
import { Bike, Building2, Bus, Car, Heart, Search, User, X } from 'lucide-react';
import { MBTI_ARCHETYPES, personalityToMbti } from '../sim/campusEngine';
import { MOOD_TRANSLATIONS, type NpcAgent } from '../sim/types';
import type { CampusThemeTokens } from '../theme';

interface PeopleSearchProps {
  open: boolean;
  onClose: () => void;
  npcs: NpcAgent[];
  selectedNpcId: string | null;
  themeTokens: CampusThemeTokens;
  onSelectNpc: (id: string) => void;
}

type SearchFilter = 'all' | 'outside' | 'indoors' | 'partnered';

function getActivityBadge(npc: NpcAgent): { label: string; icon: React.ReactNode } {
  switch (npc.state) {
    case 'inside_building':
      return { label: 'Indoors', icon: <Building2 className="w-3 h-3" /> };
    case 'driving_car':
      return { label: 'Driving', icon: <Car className="w-3 h-3" /> };
    case 'riding_bike':
      return { label: 'Cycling', icon: <Bike className="w-3 h-3" /> };
    case 'riding_bus':
      return { label: 'On Bus', icon: <Bus className="w-3 h-3" /> };
    case 'using_vending':
      return { label: 'Vending', icon: <User className="w-3 h-3" /> };
    default:
      return { label: 'Outside', icon: <User className="w-3 h-3" /> };
  }
}

export const PeopleSearch: React.FC<PeopleSearchProps> = ({
  open,
  onClose,
  npcs,
  selectedNpcId,
  themeTokens,
  onSelectNpc,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SearchFilter>('all');

  const filteredNpcs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return npcs.filter((npc) => {
      if (filter === 'outside') {
        const outdoor =
          npc.state !== 'inside_building' &&
          npc.state !== 'driving_car' &&
          npc.state !== 'riding_bus';
        if (!outdoor) return false;
      } else if (filter === 'indoors' && npc.state !== 'inside_building') {
        return false;
      } else if (filter === 'partnered' && npc.relationshipStatus === 'Single') {
        return false;
      }

      if (!q) return true;
      const moodEn = MOOD_TRANSLATIONS[npc.mood].en.toLowerCase();
      const mbti = npc.personality.mbti || personalityToMbti(npc.personality);
      const mbtiTitle = MBTI_ARCHETYPES[mbti].title.toLowerCase();
      return (
        npc.name.toLowerCase().includes(q) ||
        npc.role.toLowerCase().includes(q) ||
        npc.roleNo.toLowerCase().includes(q) ||
        npc.mood.toLowerCase().includes(q) ||
        moodEn.includes(q) ||
        mbti.toLowerCase().includes(q) ||
        mbtiTitle.includes(q) ||
        npc.relationshipStatus.toLowerCase().includes(q) ||
        npc.gender.toLowerCase().includes(q) ||
        npc.orientation.toLowerCase().includes(q) ||
        npc.birthday.toLowerCase().includes(q) ||
        String(npc.age).includes(q) ||
        npc.appearance.fashionStyle.toLowerCase().includes(q) ||
        npc.currentWillEn.toLowerCase().includes(q) ||
        npc.lifeGoalEn.toLowerCase().includes(q) ||
        (npc.partnerName && npc.partnerName.toLowerCase().includes(q))
      );
    });
  }, [npcs, query, filter]);

  if (!open) return null;

  return (
    <aside
      aria-label="Search campus citizens"
      className={`fixed top-48 right-3 z-30 w-[332px] max-w-[92vw] max-h-[max(12rem,calc(100vh-330px))] sm:top-16 sm:max-h-[calc(100vh-140px)] flex flex-col rounded-2xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} pointer-events-auto overflow-hidden`}
    >
      <div className={`flex items-center justify-between px-3 py-2 border-b border-current/10 ${themeTokens.surfaceAlt}`}>
        <div className="flex items-center gap-1.5">
          <Search className="w-3.5 h-3.5" />
          <span className="text-xs font-extrabold">
            Find People ({filteredNpcs.length}/{npcs.length})
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close people search"
          className={`p-1 rounded-lg ${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-2.5 space-y-2 border-b border-current/10">
        <div className="relative">
          <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${themeTokens.inkMuted}`} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name, age, birthday, mood, style..."
            aria-label="Filter citizens by name, role, age, birthday, mood, or status"
            className={`w-full rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} pl-8 pr-7 py-1.5 text-xs font-semibold ${themeTokens.ink} placeholder:opacity-80 focus:outline-none`}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search text"
              className={`absolute right-2 top-1/2 -translate-y-1/2 ${themeTokens.inkMuted} hover:opacity-100 cursor-pointer`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 flex-wrap">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'outside', label: 'Outside' },
              { id: 'indoors', label: 'Indoors' },
              { id: 'partnered', label: '💛 Partnered' },
            ] as const
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setFilter(chip.id)}
              className={`px-2 py-0.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                filter === chip.id
                  ? themeTokens.accentPrimary
                  : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      <div className="p-2 space-y-1.5 overflow-y-auto">
        {filteredNpcs.length === 0 ? (
          <p className={`text-xs font-semibold ${themeTokens.inkMuted} text-center py-6`}>
            No campus citizens match “{query}”.
          </p>
        ) : (
          filteredNpcs.map((npc) => {
            const moodInfo = MOOD_TRANSLATIONS[npc.mood];
            const activity = getActivityBadge(npc);
            const active = selectedNpcId === npc.id;
            const mbti = npc.personality.mbti || personalityToMbti(npc.personality);
            return (
              <button
                key={npc.id}
                type="button"
                onClick={() => onSelectNpc(npc.id)}
                className={`w-full text-left rounded-xl p-2 transition-colors cursor-pointer ${
                  active
                    ? themeTokens.accentPrimary
                    : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/20"
                      style={{ backgroundColor: npc.appearance.jacketColor }}
                      aria-hidden="true"
                    />
                    <span className="text-xs font-extrabold truncate">{npc.name}</span>
                    <span className="text-[10px] font-bold opacity-75 shrink-0">{npc.age}</span>
                    <span className="px-1 py-0.5 rounded bg-black/10 text-[9px] font-extrabold shrink-0">
                      {mbti}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold opacity-85 shrink-0">
                    {activity.icon}
                    {activity.label}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 mt-1 text-[10px] font-semibold opacity-80">
                  <span className="truncate">
                    {npc.role} · {moodInfo.emoji} {moodInfo.en}
                  </span>
                  {npc.relationshipStatus !== 'Single' && (
                    <span className="inline-flex items-center gap-0.5 shrink-0">
                      <Heart className="w-2.5 h-2.5 fill-current text-rose-600" />
                      {npc.relationshipStatus}
                    </span>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
};
