export class AppError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}

export const OFFLINE_MESSAGE =
  "Can't reach SplitOuting right now. Check your connection and try again.";
export const GENERIC_MESSAGE = 'Something went wrong. Please try again.';

/**
 * Text a person can read for any error. Our own errors and the server's answers are written
 * for people; a missing connection gets one clear line; anything else (a parse failure, a bug)
 * gets a generic line instead of technical text. Matched by name so this file needs no imports.
 */
export function toUserMessage(error: unknown): string {
  if (!(error instanceof Error)) {
    return GENERIC_MESSAGE;
  }
  switch (error.name) {
    case 'AppError':
    case 'ApiError':
      return error.message || GENERIC_MESSAGE;
    case 'NetworkError':
      return OFFLINE_MESSAGE;
    default:
      return GENERIC_MESSAGE;
  }
}
