import { Trash2, Search, Filter } from 'lucide-react';
import { useLanguagePreference } from '../../i18n/context';
import { useCurrentGroup, useTournamentStore } from '../../store/useTournamentStore';
import { useShallow } from 'zustand/react/shallow';
import { isRosterLocked, sortPlayersByParticipantCode } from '../../utils/playerProfiles';
import { getUnconfirmedUpstreamStageIds } from '../../utils/advancement';
import { useMemo, useRef, useState } from 'react';

export function PlayerManagerList() {
  const currentGroup = useCurrentGroup();
  const { language } = useLanguagePreference();
  const isEnglish = language === 'en';
  const { competition, removePlayer, updatePlayerProfile } = useTournamentStore(useShallow(state => ({
    competition: state.competition,
    removePlayer: state.removePlayer,
    updatePlayerProfile: state.updatePlayerProfile,
  })));
  const rosterLocked = isRosterLocked(competition);
  const groupIndex = competition.currentGroupIndex;

  const [searchQuery, setSearchQuery] = useState('');
  const [showDropped, setShowDropped] = useState(false);
  const query = searchQuery.trim().toLowerCase();
  const searchLabel = isEnglish ? 'Search players by name, code, UID or QQ' : '按名称、编号、UID 或 QQ 搜索选手';
  const searchRef = useRef<HTMLInputElement>(null);
  const fields = [
    { key: 'participantCode', label: isEnglish ? 'Code' : '编号', area: 'code' },
    { key: 'name', label: isEnglish ? 'Name' : '昵称', area: 'name' },
    { key: 'uid', label: 'UID', area: 'uid' },
    { key: 'qq', label: 'QQ', area: 'qq' },
  ] as const;
  const removeLabel = isEnglish ? 'Remove player' : '删除选手';

  const sortedPlayers = useMemo(() => sortPlayersByParticipantCode(
    currentGroup.players.filter(player =>
      (showDropped || !player.dropped)
      && [player.name, player.participantCode, player.profile?.uid, player.profile?.qq]
        .some(value => value?.toLowerCase().includes(query))
    )
  ), [currentGroup.players, query, showDropped]);

  const pendingSlots = Math.max(
    0,
    currentGroup.stageId && getUnconfirmedUpstreamStageIds(competition, currentGroup.stageId).length > 0
      ? (currentGroup.plannedPlayerCount ?? 0) - currentGroup.players.length
      : 0
  );

  return (
    <div className="roster-panel min-w-0 space-y-3">
      {/* 搜索和筛选工具栏 */}
      <div className="flex flex-wrap gap-2 rounded-lg bg-slate-800/30 p-2.5">
        <div className="relative min-w-0 flex-[1_1_13rem]">
          <Search aria-hidden="true" className="absolute left-3 top-2.5 w-4 h-4 text-slate-500" />
          <input
            ref={searchRef}
            type="search"
            aria-label={searchLabel}
            placeholder={searchLabel}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-gold-400/50 transition-all"
          />
        </div>
        <button
          type="button"
          aria-pressed={showDropped}
          onClick={() => setShowDropped(value => !value)}
          className={"flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors " + (
            showDropped
              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
              : 'bg-slate-700/50 text-slate-300 border border-slate-600 hover:bg-slate-700'
          )}
        >
          <Filter aria-hidden="true" className="w-4 h-4" />
          {isEnglish ? 'Show dropped players' : '显示已弃赛选手'}
        </button>
      </div>

      <div className="space-y-2">
        <div className="roster-grid roster-column-headings hidden gap-2 px-2.5 text-xs text-slate-400" aria-hidden="true">
          <span style={{ gridArea: 'number' }}>#</span>
          {fields.map(({ key, label, area }) => <span key={key} style={{ gridArea: area }}>{label}</span>)}
        </div>

        {sortedPlayers.map((player, index) => (
          <div
            key={player.id + ':' + (player.participantCode || '') + ':' + player.name + ':' + (player.profile?.uid || '') + ':' + (player.profile?.qq || '')}
            role="group"
            aria-label={(index + 1) + '. ' + player.name}
            className={'roster-grid grid items-end gap-2 rounded-lg bg-slate-800/40 px-2.5 py-2 ' + (player.dropped ? 'opacity-50' : '')}
          >
            <span aria-hidden="true" className="self-end pb-3 text-xs tabular-nums text-slate-400" style={{ gridArea: 'number' }}>{index + 1}.</span>
            {fields.map(({ key, label, area }) => (
              <label key={key} className="block min-w-0" style={{ gridArea: area }}>
                <span className="roster-field-caption mb-1 block text-xs text-slate-400">{label}</span>
                <input
                  aria-label={label}
                  defaultValue={key === 'uid' || key === 'qq' ? player.profile?.[key] ?? '' : player[key] ?? ''}
                  disabled={rosterLocked}
                  onBlur={event => updatePlayerProfile(player.id, {
                    [key]: key === 'participantCode' ? event.target.value.toUpperCase() : event.target.value.trim(),
                  }, groupIndex)}
                  className="min-h-11 w-full min-w-0 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-base text-slate-100 focus:border-slate-400 focus:outline-none"
                />
              </label>
            ))}
            {!rosterLocked && (
              <button
                type="button"
                onClick={() => removePlayer(player.id)}
                className="flex size-11 items-center justify-center rounded-lg text-rose-400 transition-colors hover:bg-rose-500/10 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-rose-400"
                aria-label={removeLabel}
                title={removeLabel}
                style={{ gridArea: 'remove' }}
              >
                <Trash2 aria-hidden="true" className="size-4" />
              </button>
            )}
          </div>
        ))}

        {pendingSlots > 0 && (
          <p className="rounded-lg border border-dashed border-slate-700/50 bg-slate-800/20 px-3 py-2 text-sm text-slate-400" role="status">
            {isEnglish
              ? `Waiting for ${pendingSlots} ${pendingSlots === 1 ? 'player' : 'players'} to advance from upstream stages.`
              : `等待上游赛段晋级的 ${pendingSlots} 名选手。`}
          </p>
        )}

        {(query !== '' || sortedPlayers.length !== currentGroup.players.length) && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-slate-400">
            <p role="status">
              {sortedPlayers.length === 0
                ? (isEnglish ? 'No players found matching your criteria.' : '未找到符合筛选条件的选手。')
                : (isEnglish
                  ? `Showing ${sortedPlayers.length} of ${currentGroup.players.length} players`
                  : `显示 ${sortedPlayers.length} / ${currentGroup.players.length} 名选手`)}
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setShowDropped(true);
                searchRef.current?.focus();
              }}
              className="shrink-0 rounded text-gold-400 hover:text-gold-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-400/60"
            >
              {isEnglish ? 'Clear filters' : '清除筛选'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
