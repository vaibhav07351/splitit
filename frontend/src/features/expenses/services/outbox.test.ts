import { describe, expect, it } from '@jest/globals';

import {
  classify,
  enqueue,
  hasPending,
  retryDelayMs,
  type OutboxItem,
} from '@/features/expenses/services/outbox';
import { ApiError, NetworkError } from '@/shared/api/client';

const body = {
  kind: 'shared' as const,
  title: 'Paragliding video + photos',
  category: 'adventure',
  amountPaise: 130000,
  splitMethod: 'equal' as const,
  spentAt: '2026-12-20T08:04:00.000Z',
  note: '',
  payers: [{ member: 'vaibhav', amount: 130000 }],
  parts: [{ member: 'vaibhav' }, { member: 'vimal' }],
};

function item(over: Partial<OutboxItem> = {}): OutboxItem {
  return {
    opId: 'op1',
    uid: 'u_vaibhav',
    groupId: 'g_nainital',
    entity: 'expense',
    entityId: 'e_video',
    action: 'put',
    expense: body,
    attempts: 0,
    notBefore: 0,
    ...over,
  };
}

describe('enqueue', () => {
  it('merges a quick second edit into the waiting one', () => {
    const edited = item({ opId: 'op2', expense: { ...body, title: 'Video and photos' } });
    const queue = enqueue([item()], edited);
    expect(queue).toHaveLength(1);
    expect(queue[0]?.opId).toBe('op1');
    expect(queue[0]?.expense?.title).toBe('Video and photos');
  });

  it('keeps a delete after a put as its own step', () => {
    const queue = enqueue([item()], item({ opId: 'op2', action: 'delete', expense: undefined }));
    expect(queue.map((i) => i.action)).toEqual(['put', 'delete']);
  });

  it('never merges into a parked change', () => {
    const parked = item({ parked: { reason: 'conflict', message: 'x' } });
    expect(enqueue([parked], item({ opId: 'op2' }))).toHaveLength(2);
  });

  it('keeps changes to different things apart', () => {
    expect(enqueue([item()], item({ opId: 'op2', entityId: 'e_other' }))).toHaveLength(2);
    expect(hasPending([item()], 'expense:e_video')).toBe(true);
    expect(hasPending([item()], 'expense:e_other')).toBe(false);
  });
});

describe('classify', () => {
  const cases: [string, Error, OutboxItem['action'], string][] = [
    ['no network', new NetworkError('offline'), 'put', 'retry'],
    ['server error', new ApiError(503, 'x', 'busy'), 'put', 'retry'],
    ['rate limited', new ApiError(429, 'rate_limited', 'slow'), 'put', 'retry'],
    ['conflict', new ApiError(409, 'version_conflict', 'changed'), 'put', 'conflict'],
    ['refused', new ApiError(400, 'bad_request', 'Title is too long.'), 'put', 'park'],
    ['gone on edit', new ApiError(404, 'not_found', 'Not found.'), 'put', 'park'],
    ['gone on delete', new ApiError(404, 'not_found', 'Not found.'), 'delete', 'done'],
    ['signed out', new ApiError(401, 'unauthorized', 'Sign in again.'), 'put', 'signed-out'],
  ];
  it.each(cases)('%s', (_name, error, action, kind) => {
    expect(classify(error, action).kind).toBe(kind);
  });

  it('carries the server copy of a conflict', () => {
    const outcome = classify(new ApiError(409, 'version_conflict', 'x', { expense: 1 }), 'put');
    expect(outcome).toEqual({ kind: 'conflict', serverCopy: { expense: 1 } });
  });
});

describe('retryDelayMs', () => {
  it('doubles from 5 s and stops at the cap', () => {
    expect(retryDelayMs(1, 'network')).toBe(5_000);
    expect(retryDelayMs(3, 'network')).toBe(20_000);
    expect(retryDelayMs(10, 'network')).toBe(60_000);
    expect(retryDelayMs(10, 'server')).toBe(300_000);
  });
});
