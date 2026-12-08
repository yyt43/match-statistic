import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { useToastStore } from './useToast';

describe('useToastStore', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useToastStore.setState({ toasts: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts with an empty toasts list', () => {
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it('addToast adds a toast with the correct properties', () => {
    useToastStore.getState().addToast('success', '导入成功', '已导入 32 名选手');
    const { toasts } = useToastStore.getState();
    expect(toasts).toHaveLength(1);
    expect(toasts[0].type).toBe('success');
    expect(toasts[0].title).toBe('导入成功');
    expect(toasts[0].message).toBe('已导入 32 名选手');
  });

  it('addToast returns the new toast id', () => {
    const id = useToastStore.getState().addToast('info', '提示');
    expect(typeof id).toBe('string');
    expect(id.length).toBeGreaterThan(0);
  });

  it('removes toast after the default duration', () => {
    useToastStore.getState().addToast('info', '提示');
    expect(useToastStore.getState().toasts).toHaveLength(1);
    vi.advanceTimersByTime(3000);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it('removes toast after a custom duration', () => {
    useToastStore.getState().addToast('warning', '警告', undefined, 1500);
    vi.advanceTimersByTime(1000);
    expect(useToastStore.getState().toasts).toHaveLength(1);
    vi.advanceTimersByTime(600);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it('removeToast removes only the targeted toast', () => {
    const id1 = useToastStore.getState().addToast('success', '第一条');
    useToastStore.getState().addToast('error', '第二条');
    useToastStore.getState().removeToast(id1);
    const { toasts } = useToastStore.getState();
    expect(toasts).toHaveLength(1);
    expect(toasts[0].title).toBe('第二条');
  });

  it('clearToasts removes all toasts', () => {
    useToastStore.getState().addToast('info', '第一条');
    useToastStore.getState().addToast('info', '第二条');
    useToastStore.getState().clearToasts();
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });
});
