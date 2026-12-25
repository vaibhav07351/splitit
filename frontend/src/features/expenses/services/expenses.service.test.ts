import AsyncStorage from '@react-native-async-storage/async-storage';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import * as repo from '@/features/expenses/repositories/expenses.repository';
import {
  catchUpTrips,
  forgetTrip,
  loadTrip,
  loadTrips,
  pendingCount,
  removeExpense,
  retryParked,
  saveExpense,
  stopSync,
  syncAll,
  syncGroup,
} from '@/features/expenses/services/expenses.service';
import type { Expense, ExpenseInput } from '@/features/expenses/types/expense';
import { ApiError, NetworkError } from '@/shared/api/client';

// jest-expo stubs native modules; ids only need to be unique here.
jest.mock('expo-crypto', () => ({
  randomUUID: () => jest.requireActual<typeof import('node:crypto')>('node:crypto').randomUUID(),
}));

jest.mock('@/features/expenses/repositories/expenses.repository', () => {
  const actual = jest.requireActual<
    typeof import('@/features/expenses/repositories/expenses.repository')
  >('@/features/expenses/repositories/expenses.repository');
  return {
    ...actual,
    putExpense: jest.fn(),
    deleteExpense: jest.fn(),
    putSettlement: jest.fn(),
    deleteSettlement: jest.fn(),
    fetchChanges: jest.fn(),
  };
});

const api = repo as jest.Mocked<typeof repo>;
const UID = 'u_vaibhav';
const GROUP = 'g_nainital';

const video: ExpenseInput = {
  kind: 'shared',
  title: 'Paragliding video + photos',
  category: 'adventure',
  amountPaise: 130000,
  splitMethod: 'equal',
  spentAt: '2026-12-20T08:04:00.000Z',
  note: '',
  payers: [{ member: 'vaibhav', amount: 130000 }],
  parts: [{ member: 'vaibhav' }, { member: 'vimal' }],
};

function serverCopy(id: string, over: Partial<Expense> = {}): Expense {
  return {
    id,
    groupId: GROUP,
    kind: 'shared',
    title: video.title,
    category: 'adventure',
    amountPaise: 130000,
    splitMethod: 'equal',
    spentAt: video.spentAt,
    note: '',
    payers: [{ member: 'vaibhav', amount: 130000, weight: 0 }],
    shares: [
      { member: 'vaibhav', amount: 65000, weight: 1 },
      { member: 'vimal', amount: 65000, weight: 1 },
    ],
    createdByMember: 'vaibhav',
    version: 1,
    serverSeq: 7,
    deleted: false,
    ...over,
  };
}

// Offline tests leave a retry timer; stop it so nothing keeps running after a test.
afterEach(() => {
  stopSync();
});

beforeEach(async () => {
  stopSync();
  jest.clearAllMocks();
  await AsyncStorage.clear();
  api.fetchChanges.mockResolvedValue({ expenses: [], settlements: [], cursor: 0, hasMore: false });
});

describe('saving offline, then syncing', () => {
  it('shows the expense at once and keeps it queued while offline', async () => {
    api.putExpense.mockRejectedValue(new NetworkError('offline'));
    const id = await saveExpense(UID, GROUP, 'vaibhav', video);
    await syncAll(UID);

    const trip = await loadTrip(UID, GROUP);
    expect(trip.expenses).toHaveLength(1);
    expect(trip.expenses[0]?.shares.map((s) => s.amount)).toEqual([65000, 65000]);
    expect(trip.pendingKeys.has(`expense:${id}`)).toBe(true);
    expect(await pendingCount(UID)).toEqual({ waiting: 1, parked: 0 });
    expect(api.putExpense).toHaveBeenCalledWith(GROUP, id, video, 0);
  });

  it('stores the server copy once the upload goes through', async () => {
    api.putExpense.mockImplementation(async (_g, id) => serverCopy(id));
    const id = await saveExpense(UID, GROUP, 'vaibhav', video);
    await syncAll(UID);

    const trip = await loadTrip(UID, GROUP);
    expect(trip.pendingKeys.size).toBe(0);
    expect(trip.expenses[0]?.version).toBe(1);
    expect(await pendingCount(UID)).toEqual({ waiting: 0, parked: 0 });
    // A later edit is sent on top of the confirmed version 1.
    await saveExpense(UID, GROUP, 'vaibhav', { ...video, title: 'Video' }, id);
    await syncAll(UID);
    expect(api.putExpense).toHaveBeenLastCalledWith(GROUP, id, { ...video, title: 'Video' }, 1);
  });

  it('parks a conflict with the server copy shown, and Retry sends mine on top', async () => {
    api.putExpense.mockImplementation(async (_g, id) => serverCopy(id));
    const id = await saveExpense(UID, GROUP, 'vaibhav', video);
    await syncAll(UID);

    const theirs = serverCopy(id, { title: 'Vimal renamed it', version: 2 });
    api.putExpense.mockRejectedValueOnce(
      new ApiError(409, 'version_conflict', 'changed', {
        code: 'version_conflict',
        expense: theirs,
      }),
    );
    await saveExpense(UID, GROUP, 'vaibhav', { ...video, title: 'My title' }, id);
    await syncAll(UID);

    let trip = await loadTrip(UID, GROUP);
    expect(trip.parked).toHaveLength(1);
    expect(trip.expenses[0]?.title).toBe('Vimal renamed it');

    api.putExpense.mockImplementation(async (_g, eid) =>
      serverCopy(eid, { title: 'My title', version: 3 }),
    );
    await retryParked(UID, trip.parked[0]!.opId);
    await syncAll(UID);
    trip = await loadTrip(UID, GROUP);
    expect(api.putExpense).toHaveBeenLastCalledWith(GROUP, id, { ...video, title: 'My title' }, 2);
    expect(trip.parked).toHaveLength(0);
    expect(trip.expenses[0]?.title).toBe('My title');
  });

  it('parks a change the server refuses instead of dropping it', async () => {
    api.putExpense.mockRejectedValue(new ApiError(400, 'bad_request', 'Title is too long.'));
    await saveExpense(UID, GROUP, 'vaibhav', video);
    await syncAll(UID);
    const trip = await loadTrip(UID, GROUP);
    expect(trip.parked[0]?.parked?.message).toBe('Title is too long.');
    expect(trip.expenses).toHaveLength(1);
  });

  it('treats deleting something already gone as done', async () => {
    api.putExpense.mockImplementation(async (_g, id) => serverCopy(id));
    const id = await saveExpense(UID, GROUP, 'vaibhav', video);
    await syncAll(UID);
    api.deleteExpense.mockRejectedValue(new ApiError(404, 'not_found', 'Not found.'));
    await removeExpense(UID, GROUP, id);
    await syncAll(UID);
    const trip = await loadTrip(UID, GROUP);
    expect(trip.expenses).toHaveLength(0);
    expect(await pendingCount(UID)).toEqual({ waiting: 0, parked: 0 });
  });
});

describe('pulling changes', () => {
  it('adds what others changed and keeps my unsent edit', async () => {
    api.putExpense.mockRejectedValue(new NetworkError('offline'));
    const mine = await saveExpense(UID, GROUP, 'vaibhav', video);
    api.fetchChanges.mockResolvedValueOnce({
      expenses: [
        serverCopy('e_subway', { title: 'Subway', amountPaise: 105300, serverSeq: 3 }),
        serverCopy(mine, { title: 'Older server copy', serverSeq: 4 }),
      ],
      settlements: [],
      cursor: 4,
      hasMore: false,
    });
    await syncGroup(UID, GROUP);
    const trip = await loadTrip(UID, GROUP);
    const titles = trip.expenses.map((e) => e.title).sort();
    expect(titles).toEqual(['Paragliding video + photos', 'Subway']);
    expect(api.fetchChanges).toHaveBeenCalledWith(GROUP, 0);
  });
});

describe('catching up from the trips list', () => {
  it('pulls only the trips this phone is behind on, then reads them all', async () => {
    api.fetchChanges.mockResolvedValueOnce({
      expenses: [serverCopy('e_video', { serverSeq: 7 })],
      settlements: [],
      cursor: 7,
      hasMore: false,
    });
    await catchUpTrips(UID, [
      { id: GROUP, lastSeq: 7 },
      { id: 'g_goa', lastSeq: 0 }, // nothing ever changed: no call
    ]);
    expect(api.fetchChanges).toHaveBeenCalledTimes(1);
    expect(api.fetchChanges).toHaveBeenCalledWith(GROUP, 0);

    // Now level with the server: a second look makes no calls.
    await catchUpTrips(UID, [{ id: GROUP, lastSeq: 7 }]);
    expect(api.fetchChanges).toHaveBeenCalledTimes(1);

    const byTrip = await loadTrips(UID, [GROUP, 'g_goa']);
    expect(byTrip[GROUP]?.expenses.map((e) => e.id)).toEqual(['e_video']);
    expect(byTrip['g_goa']).toEqual({ expenses: [], settlements: [] });
  });
});

describe('forgetting a trip the person is no longer in', () => {
  it('drops its copy and unsent changes, and leaves other trips alone', async () => {
    api.putExpense.mockRejectedValue(new NetworkError('offline'));
    await saveExpense(UID, GROUP, 'vaibhav', video);
    await saveExpense(UID, 'g_goa', 'vaibhav', video);

    await forgetTrip(UID, GROUP);

    expect((await loadTrip(UID, GROUP)).expenses).toHaveLength(0);
    expect((await loadTrip(UID, 'g_goa')).expenses).toHaveLength(1);
    expect(await pendingCount(UID)).toEqual({ waiting: 1, parked: 0 });
  });
});
