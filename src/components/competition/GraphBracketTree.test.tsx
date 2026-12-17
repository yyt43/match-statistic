import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createNewGroup } from '../../store/tournamentFactory';
import { generateDouble } from '../../utils/matchGraph';
import { GraphBracketTree } from './GraphBracketTree';

describe('GraphBracketTree', () => {
  it('shows the setup preview as a bracket with player codes and UIDs', () => {
    const group = createNewGroup('Double preview', 4, 3, 'bo3', 'double_elimination');
    group.players[0].participantCode = 'A01';
    group.players[0].profile = { uid: '810000001' };
    const markup = renderToStaticMarkup(createElement(GraphBracketTree, {
      group: { ...group, graph: generateDouble(4) },
      isEnglish: false,
    }));

    expect(markup).toContain('data-testid="graph-bracket-tree"');
    expect(markup).toContain('data-graph-node="G1"');
    expect(markup).toContain('A01 · UID 810000001');
    expect(markup).not.toContain('<table');
  });

  it('exposes entry slots when used by the pre-start bracket editor', () => {
    const group = createNewGroup('Double editor', 4, 3, 'bo3', 'double_elimination');
    const markup = renderToStaticMarkup(createElement(GraphBracketTree, {
      group: { ...group, graph: generateDouble(4) },
      isEnglish: false,
      editable: true,
      selectedSlotIndex: 0,
      onSelectSlot: () => {},
    }));

    expect(markup).toContain('data-graph-slot="0"');
    expect(markup).toContain('bg-gold-500/15');
  });
});
