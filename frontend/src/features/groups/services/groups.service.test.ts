import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import * as repo from '@/features/groups/repositories/groups.repository';
import {
  cachedGroup,
  cachedGroupDetails,
  cachedGroups,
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
  return { ...actual, fetchGroup: jest.fn(), patchGroup: jest.fn(), patchCovers: jest.fn() };
});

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
const detail: GroupDetail = { group: nainital, members: [], myMemberId: 'm_vaibhav' };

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
