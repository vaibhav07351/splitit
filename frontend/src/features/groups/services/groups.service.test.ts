import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { forgetTrip, syncAll } from '@/features/expenses/services/expenses.service';
import * as repo from '@/features/groups/repositories/groups.repository';
import {
  cachedGroup,
  cachedGroupDetails,
  cachedGroups,
  deleteTrip,
  leaveTrip,
  refreshGroup,
  refreshGroups,
  saveMissingGroups,
  TripChangedError,
  updateCovers,
  updateGroup,
} from '@/features/groups/services/groups.service';
import type { Group, GroupDetail, ListedGroup } from '@/features/groups/types/group';
import { ApiError, NetworkError } from '@/shared/api/client';

jest.mock('@/features/groups/repositories/groups.repository', () => {
  const actual = jest.requireActual<
    typeof import('@/features/groups/repositories/groups.repository')
  >('@/features/groups/repositories/groups.repository');
  return {
    ...actual,
    fetchGroup: jest.fn(),
    fetchGroups: jest.fn(),
    patchGroup: jest.fn(),
    patchCovers: jest.fn(),
    deleteGroup: jest.fn(),
    deleteMember: jest.fn(),
  };
});

jest.mock('@/features/expenses/services/expenses.service', () => ({
  forgetTrip: jest.fn(() => Promise.resolve()),
  syncAll: jest.fn(() => Promise.resolve()),
}));

const api = repo as jest.Mocked<typeof repo>;
const UID = 'u_vaibhav';

const nainital: Group = {
  id: 'g_nainital',
  name: 'Nainital trip',
  startsOn: null,
  endsOn: null,
  currency: 'INR',
  covers: [],
  version: 1,
  createdAt: '2026-12-22T11:31:00.000Z',
  updatedAt: '2026-12-22T11:31:00.000Z',
};
const listed: ListedGroup = { ...nainital, myMemberId: 'm_vaibhav', lastSeq: 7 };
const detail: GroupDetail = {
  group: nainital,
  members: [],
  myMemberId: 'm_vaibhav',
  managerMemberId: 'm_vaibhav',
};

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  await repo.cacheGroups(UID, [listed]);
  await repo.cacheGroup(UID, detail);
});

describe('saveMissingGroups', () => {
  it('loads only trips never opened here, and one failing does not stop the rest', async () => {
    const shimla = { ...detail, group: { ...nainital, id: 'g_shimla' } };
    api.fetchGroup.mockImplementation((id) =>
      id === 'g_shimla' ? Promise.resolve(shimla) : Promise.reject(new NetworkError('offline')),
    );

    await saveMissingGroups(UID, [nainital.id, 'g_goa', 'g_shimla']);

    expect(api.fetchGroup.mock.calls.map(([id]) => id)).toEqual(['g_goa', 'g_shimla']);
    const saved = await cachedGroupDetails(UID, [nainital.id, 'g_goa', 'g_shimla']);
    expect(Object.keys(saved)).toEqual([nainital.id, 'g_shimla']);
  });
});

describe('updateGroup', () => {
  it('saves the dates and updates the saved trip and list, keeping list-only fields', async () => {
    const saved = { ...nainital, startsOn: '2026-12-19', endsOn: '2026-12-22', version: 2 };
    api.patchGroup.mockResolvedValue(saved);

    await updateGroup(UID, nainital.id, {
      name: 'Nainital trip',
      startsOn: '2026-12-19',
      endsOn: '2026-12-22',
      version: 1,
    });

    expect((await cachedGroup(UID, nainital.id))?.group).toEqual(saved);
    expect((await cachedGroups(UID))?.[0]).toEqual({
      ...saved,
      myMemberId: 'm_vaibhav',
      lastSeq: 7,
    });
  });

  it('turns a 409 into TripChangedError with the current trip, saved locally', async () => {
    const theirs = { ...nainital, name: 'Nainital with Vimal', version: 2 };
    api.patchGroup.mockRejectedValue(
      new ApiError(409, 'version_conflict', 'Someone else changed this trip.', { group: theirs }),
    );

    const attempt = updateGroup(UID, nainital.id, {
      name: 'Mine',
      startsOn: null,
      endsOn: null,
      version: 1,
    });

    await expect(attempt).rejects.toBeInstanceOf(TripChangedError);
    await expect(attempt).rejects.toMatchObject({ current: theirs });
    expect((await cachedGroup(UID, nainital.id))?.group.name).toBe('Nainital with Vimal');
  });
});

describe('updateCovers', () => {
  const covers = [{ member: 'm_chhoti', payers: ['m_vaibhav', 'm_nitin'], exceptions: [] }];

  it('saves who pays for whom into the trip and the list home reads', async () => {
    api.patchCovers.mockResolvedValue({ ...nainital, covers, version: 2 });
    await updateCovers(UID, nainital.id, { covers, version: 1 });
    expect((await cachedGroup(UID, nainital.id))?.group.covers).toEqual(covers);
    expect((await cachedGroups(UID))?.[0]?.covers).toEqual(covers);
  });

  it('shows the current trip when a friend saved first', async () => {
    api.patchCovers.mockRejectedValue(
      new ApiError(409, 'version_conflict', 'Someone else changed this trip.', {
        group: { ...nainital, covers, version: 2 },
      }),
    );
    await expect(updateCovers(UID, nainital.id, { covers: [], version: 1 })).rejects.toMatchObject({
      current: { covers, version: 2 },
    });
  });
});

describe('a trip the person is no longer in', () => {
  async function expectForgotten(): Promise<void> {
    expect(await cachedGroup(UID, nainital.id)).toBeNull();
    expect(await cachedGroups(UID)).toEqual([]);
    expect(forgetTrip).toHaveBeenCalledWith(UID, nainital.id);
  }

  it('is dropped from this phone when the server says it is gone', async () => {
    api.fetchGroup.mockRejectedValue(new ApiError(404, 'not_found', 'Not found.'));
    expect(await refreshGroup(UID, nainital.id)).toBe('gone');
    await expectForgotten();
  });

  it('is dropped when it is no longer in the list', async () => {
    api.fetchGroups.mockResolvedValue([]);
    await refreshGroups(UID);
    await expectForgotten();
  });

  it('stays while the phone is only offline', async () => {
    api.fetchGroups.mockRejectedValue(new NetworkError('offline'));
    await refreshGroups(UID);
    expect(await cachedGroups(UID)).toEqual([listed]);
    expect(forgetTrip).not.toHaveBeenCalled();
  });

  it('sends waiting changes before leaving, then drops it', async () => {
    const order: string[] = [];
    jest.mocked(syncAll).mockImplementationOnce(() => {
      order.push('sync');
      return Promise.resolve();
    });
    api.deleteMember.mockImplementationOnce(() => {
      order.push('leave');
      return Promise.resolve();
    });
    await leaveTrip(UID, nainital.id, 'm_vaibhav');
    expect(order).toEqual(['sync', 'leave']);
    await expectForgotten();
  });

  it('stays when the server refuses to delete it', async () => {
    api.deleteGroup.mockRejectedValue(new ApiError(403, 'manager_only', 'Not yours to delete.'));
    await expect(deleteTrip(UID, nainital.id)).rejects.toThrow('Not yours to delete.');
    expect(await cachedGroup(UID, nainital.id)).toEqual(detail);
    expect(forgetTrip).not.toHaveBeenCalled();
  });
});
