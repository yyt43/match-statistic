import { describe, it, expect, beforeEach } from 'vitest';
import { useLoadingStore } from './useLoadingStore';

describe('useLoadingStore', () => {
  beforeEach(() => {
    useLoadingStore.setState({
      loading: { importing: false, generatingPairings: false, exporting: false, saving: false },
    });
  });

  it('initialises with all keys false', () => {
    const { loading } = useLoadingStore.getState();
    expect(Object.values(loading).every(v => v === false)).toBe(true);
  });

  it('setLoading sets a key to true', () => {
    useLoadingStore.getState().setLoading('importing', true);
    expect(useLoadingStore.getState().loading.importing).toBe(true);
  });

  it('setLoading resets a key to false', () => {
    useLoadingStore.getState().setLoading('importing', true);
    useLoadingStore.getState().setLoading('importing', false);
    expect(useLoadingStore.getState().loading.importing).toBe(false);
  });

  it('isAnyLoading returns false when all are false', () => {
    expect(useLoadingStore.getState().isAnyLoading()).toBe(false);
  });

  it('isAnyLoading returns true when at least one key is true', () => {
    useLoadingStore.getState().setLoading('saving', true);
    expect(useLoadingStore.getState().isAnyLoading()).toBe(true);
  });

  it('setting one key does not affect others', () => {
    useLoadingStore.getState().setLoading('exporting', true);
    const { loading } = useLoadingStore.getState();
    expect(loading.importing).toBe(false);
    expect(loading.generatingPairings).toBe(false);
    expect(loading.saving).toBe(false);
  });
});
