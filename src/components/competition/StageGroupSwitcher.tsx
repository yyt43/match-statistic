import { useState } from 'react';
import { Edit2, Minus, Plus } from 'lucide-react';
import { useLanguagePreference } from '../../i18n/context';
import { useTournamentStore, useCurrentGroup } from '../../store/useTournamentStore';
import { useShallow } from 'zustand/react/shallow';
import { getOrderedStages, getStageGroups } from '../../utils/multiStage';

const selectionButton = 'min-h-11 max-w-44 shrink-0 truncate rounded-lg px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400 disabled:opacity-40';
const groupTool = 'inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-35';

/** 赛段与小组切换器：统一放在工作区左上角，开赛前后位置一致。 */
export function StageGroupSwitcher() {
  const currentGroup = useCurrentGroup();
  const { language } = useLanguagePreference();
  const isEnglish = language === 'en';
  const {
    competition,
    isReadOnly,
    setCurrentGroup,
    addGroup,
    removeGroup,
    updateGroupName,
  } = useTournamentStore(useShallow(state => ({
    competition: state.competition,
    isReadOnly: state.isReadOnly,
    setCurrentGroup: state.setCurrentGroup,
    addGroup: state.addGroup,
    removeGroup: state.removeGroup,
    updateGroupName: state.updateGroupName,
  })));
  const [editingGroupIndex, setEditingGroupIndex] = useState<number | null>(null);
  const [editGroupNameValue, setEditGroupNameValue] = useState('');

  const stageList = getOrderedStages(competition);
  const currentStage = stageList.find(stage => stage.groupIds.includes(currentGroup.id));
  const visibleGroups = stageList.length > 0
    ? [
        ...(currentStage ? getStageGroups(competition, currentStage) : []),
        // 兜底：不属于任何赛段的小组也要能切换。
        ...competition.groups.filter(group =>
          !group.stageId || !stageList.some(stage => stage.id === group.stageId)
        ),
      ]
    : competition.groups;

  const stageLabel = isEnglish ? 'Tournament stage' : '赛事赛段';
  const groupLabel = isEnglish ? 'Current group' : '当前小组';
  const addLabel = isEnglish ? 'Add group' : '添加小组';
  const deleteLabel = isEnglish ? 'Delete current group' : '删除当前小组';
  const renameLabel = isEnglish ? 'Rename current group' : '修改当前小组名称';
  const selectedClass = (selected: boolean) => selected
    ? 'bg-slate-700 font-semibold text-slate-50'
    : 'text-slate-300 hover:bg-slate-800 hover:text-slate-50';

  return (
    <div className="workspace-panel min-w-0 space-y-1.5 rounded-xl p-2">
      {stageList.length > 0 && (
        <div className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className="hidden shrink-0 pl-1 text-xs text-slate-400 sm:inline">{stageLabel}</span>
          <div role="group" aria-label={stageLabel} className="flex min-w-0 gap-1 overflow-x-auto">
            {stageList.map(stage => {
              const isActiveStage = currentStage?.id === stage.id;
              const firstGroupIndex = competition.groups.findIndex(group => group.id === stage.groupIds[0]);
              return (
                <button
                  key={stage.id}
                  type="button"
                  aria-current={isActiveStage ? 'true' : undefined}
                  title={stage.name}
                  disabled={firstGroupIndex < 0}
                  onClick={() => setCurrentGroup(firstGroupIndex)}
                  className={selectionButton + ' ' + selectedClass(isActiveStage)}
                >
                  {stage.name}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="flex min-w-0 items-center gap-2">
        <span aria-hidden="true" className="hidden shrink-0 pl-1 text-xs text-slate-400 sm:inline">{groupLabel}</span>
        {editingGroupIndex === competition.currentGroupIndex ? (
          <input
            autoFocus
            aria-label={renameLabel}
            value={editGroupNameValue}
            onChange={event => setEditGroupNameValue(event.target.value)}
            onBlur={() => {
              if (editGroupNameValue.trim()) {
                updateGroupName(competition.currentGroupIndex, editGroupNameValue);
              }
              setEditingGroupIndex(null);
            }}
            onKeyDown={event => {
              if (event.key === 'Enter' && editGroupNameValue.trim()) {
                updateGroupName(competition.currentGroupIndex, editGroupNameValue);
                setEditingGroupIndex(null);
              } else if (event.key === 'Escape') {
                setEditingGroupIndex(null);
              }
            }}
            className="min-h-11 min-w-0 flex-1 rounded-md bg-slate-800 px-2.5 text-base text-slate-100 outline-none ring-1 ring-inset ring-slate-500 sm:text-sm"
          />
        ) : (
          <div role="group" aria-label={groupLabel} className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
            {visibleGroups.map((group, index) => {
              const groupIndex = stageList.length > 0
                ? competition.groups.findIndex(item => item.id === group.id)
                : index;
              const isActive = groupIndex === competition.currentGroupIndex;
              return (
                <button
                  key={group.id}
                  type="button"
                  aria-current={isActive ? 'true' : undefined}
                  title={group.name}
                  onClick={() => setCurrentGroup(groupIndex)}
                  className={selectionButton + ' ' + selectedClass(isActive)}
                >
                  {group.name}
                </button>
              );
            })}
          </div>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-0.5 border-l border-slate-700/60 pl-1">
          {stageList.length === 0 && (
            <>
              <button type="button" onClick={() => addGroup()} disabled={isReadOnly} className={groupTool} title={addLabel} aria-label={addLabel}>
                <Plus aria-hidden="true" className="size-4" />
              </button>
              <button type="button" onClick={() => removeGroup(competition.currentGroupIndex)} disabled={isReadOnly || competition.groups.length <= 1} className={groupTool} title={deleteLabel} aria-label={deleteLabel}>
                <Minus aria-hidden="true" className="size-4" />
              </button>
            </>
          )}
          <button
            type="button"
            disabled={isReadOnly}
            onClick={() => {
              setEditingGroupIndex(competition.currentGroupIndex);
              setEditGroupNameValue(currentGroup.name);
            }}
            className={groupTool}
            title={renameLabel}
            aria-label={renameLabel}
          >
            <Edit2 aria-hidden="true" className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
