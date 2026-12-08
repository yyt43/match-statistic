import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadBlob } from './download';

type DownloadAnchor = Pick<HTMLAnchorElement, 'href' | 'download' | 'click'>;

function mockDownloadEnvironment() {
  vi.useFakeTimers();
  const objectUrl = 'blob:test-download';
  const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue(objectUrl);
  const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const click = vi.fn<DownloadAnchor['click']>();
  const anchor: DownloadAnchor = { href: '', download: '', click };
  const createElement = vi.fn<(tagName: string) => DownloadAnchor>(() => anchor);
  const appendChild = vi.fn<(link: DownloadAnchor) => void>();
  const removeChild = vi.fn<(link: DownloadAnchor) => void>();
  vi.stubGlobal('document', { createElement, body: { appendChild, removeChild } });
  vi.stubGlobal('window', { setTimeout });

  return { anchor, objectUrl, createObjectURL, revokeObjectURL, click, createElement, appendChild, removeChild };
}

describe('downloadBlob', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('creates an anchor and clicks it with the requested filename and blob URL', () => {
    const { anchor, objectUrl, createObjectURL, click, createElement, appendChild } = mockDownloadEnvironment();
    const blob = new Blob(['test content'], { type: 'text/plain' });
    click.mockImplementation(() => {
      expect(anchor.href).toBe(objectUrl);
      expect(anchor.download).toBe('比赛结果.txt');
    });

    downloadBlob(blob, '比赛结果.txt');

    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(createObjectURL.mock.calls[0][0]).toBe(blob);
    expect(createElement).toHaveBeenCalledExactlyOnceWith('a');
    expect(appendChild).toHaveBeenCalledExactlyOnceWith(anchor);
    expect(click).toHaveBeenCalledOnce();
    expect(appendChild).toHaveBeenCalledBefore(click);
  });

  it('removes the clicked anchor immediately and revokes its URL after one second', () => {
    const { anchor, objectUrl, revokeObjectURL, click, removeChild } = mockDownloadEnvironment();

    downloadBlob(new Blob(['test content']), 'test.txt');

    expect(removeChild).toHaveBeenCalledExactlyOnceWith(anchor);
    expect(click).toHaveBeenCalledBefore(removeChild);
    vi.advanceTimersByTime(999);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith(objectUrl);
  });
});
