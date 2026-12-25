import { describe, expect, it } from '@jest/globals';

import { ApiError, NetworkError } from '@/shared/api/client';
import {
  AppError,
  GENERIC_MESSAGE,
  OFFLINE_MESSAGE,
  toUserMessage,
} from '@/shared/errors/app-error';

describe('toUserMessage', () => {
  it('shows our own and the server messages as they are', () => {
    expect(toUserMessage(new AppError('X', 'This invite link has expired.'))).toBe(
      'This invite link has expired.',
    );
    expect(toUserMessage(new ApiError(400, 'bad_request', 'Title is too long.'))).toBe(
      'Title is too long.',
    );
  });

  it('turns any network failure into one clear line', () => {
    expect(toUserMessage(new NetworkError('The SplitOuting API address is not configured'))).toBe(
      OFFLINE_MESSAGE,
    );
    expect(toUserMessage(new NetworkError('Request timed out'))).toBe(OFFLINE_MESSAGE);
  });

  it('never shows technical text', () => {
    expect(toUserMessage(new TypeError("Cannot read properties of undefined (reading 'x')"))).toBe(
      GENERIC_MESSAGE,
    );
    expect(toUserMessage('boom')).toBe(GENERIC_MESSAGE);
  });
});
