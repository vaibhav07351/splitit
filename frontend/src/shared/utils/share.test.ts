import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { shareText } from '@/shared/utils/share';

jest.mock('@/shared/utils/platform', () => ({ isWeb: true }));

type AsyncFn = (arg: unknown) => Promise<void>;

interface FakeNavigator {
  share?: jest.Mock<AsyncFn>;
  clipboard?: { writeText: jest.Mock<AsyncFn> };
}

function setNavigator(fake: FakeNavigator): void {
  Object.defineProperty(globalThis, 'navigator', { value: fake, configurable: true });
}

describe('shareText on web', () => {
  const realNavigator = globalThis.navigator;
  afterEach(() => {
    Object.defineProperty(globalThis, 'navigator', { value: realNavigator, configurable: true });
  });

  it('uses the browser share sheet when there is one', async () => {
    const share = jest.fn<AsyncFn>().mockResolvedValue(undefined);
    const writeText = jest.fn<AsyncFn>();
    setNavigator({ share, clipboard: { writeText } });

    await expect(shareText('join')).resolves.toBe('shared');
    expect(share).toHaveBeenCalledWith({ text: 'join' });
    expect(writeText).not.toHaveBeenCalled();
  });

  it('treats closing the share sheet as dismissed, not an error', async () => {
    const share = jest.fn<AsyncFn>().mockRejectedValue(new DOMException('closed', 'AbortError'));
    setNavigator({ share, clipboard: { writeText: jest.fn<AsyncFn>() } });

    await expect(shareText('join')).resolves.toBe('dismissed');
  });

  it('copies instead when the share sheet is refused', async () => {
    const writeText = jest.fn<AsyncFn>().mockResolvedValue(undefined);
    setNavigator({
      share: jest.fn<AsyncFn>().mockRejectedValue(new DOMException('no', 'NotAllowedError')),
      clipboard: { writeText },
    });

    await expect(shareText('join')).resolves.toBe('copied');
    expect(writeText).toHaveBeenCalledWith('join');
  });

  it('copies when the browser has no share sheet (desktop)', async () => {
    const writeText = jest.fn<AsyncFn>().mockResolvedValue(undefined);
    setNavigator({ clipboard: { writeText } });

    await expect(shareText('join')).resolves.toBe('copied');
  });

  it('fails clearly when it can neither share nor copy', async () => {
    setNavigator({});

    await expect(shareText('join')).rejects.toThrow("This browser can't share or copy links.");
  });
});
