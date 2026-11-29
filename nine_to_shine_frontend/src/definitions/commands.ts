import { api, toApiRequestError, toErrorMessage } from './api';
import {
  CreateGameRequest,
  CreateRankingRequest,
  CreateSeasonRequest,
  CreateUserRequest,
  GameDto,
  RankingDto,
  SeasonDto,
  SeasonEventDto,
  SaveSeasonEventRequest,
  UserDto,
  OrganizerDutyDto,
  CreateOrganizerDutyRequest,
  OrganizerRotationMemberDto,
  CreateFinanceRequest,
  FinanceVersionReference,
  FinanceVersionReferencesRequest,
  GameDuesStatusDto,
  FinanceDto,
  CreateTripRequest,
  TripSplitRequest,
  ReplaceTripSplitRequest,
  ReplaceGameDepositsRequest,
  CreateDepositBatchRequest,
  CreateExpenseBatchRequest,
  ReplaceTripSplitsBatchRequest,
  SaveRankedGameRequest,
  UpdateFinanceRequest,
  TopRankedDto,
  UpdateOrganizerRotationRequest,
  GenerateOrganizerDutiesRequest,
  GenerateOrganizerDutiesResponse,
  OrganizerSchedulePreview,
  TripDetailsDto,
  TripSummaryDto,
  BalanceOverviewDto,
} from './types';

/**
 * ---- API surface ----
 * Each method throws with a readable error message (string).
 */
export const apiUsers = {
  async getAll(): Promise<UserDto[]> {
    try {
      const { data } = await api.get<UserDto[]>('/user');
      return data;
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },

  async getById(id: number): Promise<UserDto> {
    try {
      const { data } = await api.get<UserDto>(`/user/${id}`);
      return data;
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },

  async create(body: CreateUserRequest): Promise<UserDto> {
    try {
      const { data } = await api.post<UserDto>('/User', body);
      return data;
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },

  async remove(id: number): Promise<void> {
    try {
      await api.delete(`/user/${id}`);
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },
};

export const apiSeason = {
  async getAll(): Promise<SeasonDto[]> {
    try {
      const { data } = await api.get<SeasonDto[]>('/season');
      return data;
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },

  async getById(id: number): Promise<SeasonDto> {
    try {
      const { data } = await api.get<SeasonDto>(`/season/${id}`);
      return data;
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },

  async create(body: CreateSeasonRequest): Promise<SeasonDto> {
    try {
      const { data } = await api.post<SeasonDto>('/season', body);
      return data;
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },

  async remove(id: number): Promise<void> {
    try {
      await api.delete(`/season/${id}`);
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },
};

export const apiSeasonEvent = {
  async getAll(seasonId: number): Promise<SeasonEventDto[]> {
    const { data } = await api.get<SeasonEventDto[]>(`/season/${seasonId}/events`);
    return data;
  },

  async create(seasonId: number, body: SaveSeasonEventRequest): Promise<SeasonEventDto> {
    const { data } = await api.post<SeasonEventDto>(`/season/${seasonId}/events`, body);
    return data;
  },

  async update(seasonId: number, id: number, body: SaveSeasonEventRequest): Promise<SeasonEventDto> {
    const { data } = await api.put<SeasonEventDto>(`/season/${seasonId}/events/${id}`, body);
    return data;
  },

  async remove(seasonId: number, id: number): Promise<void> {
    await api.delete(`/season/${seasonId}/events/${id}`);
  },
};

export const apiGame = {
  async getAll(params?: {
    seasonId?: number;
    gameName?: string;
  }): Promise<GameDto[]> {
    try {
      const { data } = await api.get<GameDto[]>('/game', { params });
      return data;
    } catch (e) {
      throw toApiRequestError(e);
    }
  },

  async getById(id: number): Promise<GameDto> {
    try {
      const { data } = await api.get<GameDto>(`/game/${id}`);
      return data;
    } catch (e) {
      throw toApiRequestError(e);
    }
  },

  async create(body: CreateGameRequest): Promise<GameDto> {
    try {
      const { data } = await api.post<GameDto>('/game', body);
      return data;
    } catch (e) {
      throw toApiRequestError(e);
    }
  },

  async remove(id: number): Promise<void> {
    try {
      await api.delete(`/game/${id}`);
    } catch (e) {
      throw toApiRequestError(e);
    }
  },
  async update(
    id: number,
    payload: {
      seasonId: number;
      playedAt: string;
      gameName: string;
      organizedByUserId: number;
    }
  ) {
    const res = await api.put(`/game/${id}`, payload);
    return res.data as GameDto;
  },

  async getGamesWithBookings(): Promise<GameDto[]> {
    const { data } = await api.get<GameDto[]>('/game/with-bookings');
    return data;
  },
};

export const apiRanking = {
  async getAll(params?: {
    seasonId?: number;
    gameId?: number;
    gameName?: string;
  }): Promise<RankingDto[]> {
    try {
      const { data } = await api.get<RankingDto[]>('/ranking', { params });
      return data;
    } catch (e) {
      throw toApiRequestError(e);
    }
  },

  async getById(id: number): Promise<RankingDto> {
    try {
      const { data } = await api.get<RankingDto>(`/ranking/${id}`);
      return data;
    } catch (e) {
      throw toApiRequestError(e);
    }
  },

  async create(body: CreateRankingRequest): Promise<RankingDto> {
    try {
      const { data } = await api.post<RankingDto>('/ranking', body);
      return data;
    } catch (e) {
      throw toApiRequestError(e);
    }
  },

  async saveGameSnapshot(body: SaveRankedGameRequest): Promise<GameDto> {
    try {
      const { data } = await api.post<GameDto>('/ranking/game-snapshot', body);
      return data;
    } catch (e) {
      throw toApiRequestError(e);
    }
  },

  async remove(id: number): Promise<void> {
    try {
      await api.delete(`/ranking/${id}`);
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },

  deleteByGame: async (gameId: number): Promise<void> => {
    await api.delete(`/ranking/by-game/${gameId}`);
  },

  getTopRanked: async (seasonId?: number) => {
    const query = seasonId ? `?seasonId=${seasonId}` : '';
    const { data } = await api.get<TopRankedDto | null>(`/Ranking/top${query}`);
    return data;
  },
};

export const apiOrganizerDuty = {
  async getAll(): Promise<OrganizerDutyDto[]> {
    const res = await api.get<OrganizerDutyDto[]>('/OrganizerDuty');
    return res.data;
  },

  async create(payload: CreateOrganizerDutyRequest): Promise<OrganizerDutyDto> {
    const res = await api.post<OrganizerDutyDto>('/OrganizerDuty', payload);
    return res.data;
  },

  async generate(
    payload: GenerateOrganizerDutiesRequest
  ): Promise<GenerateOrganizerDutiesResponse> {
    try {
      const { data } = await api.post<GenerateOrganizerDutiesResponse>(
        '/OrganizerDuty/generate',
        payload
      );
      return data;
    } catch (error) {
      throw toApiRequestError(error);
    }
  },

  async previewSchedule(
    payload: Omit<GenerateOrganizerDutiesRequest, 'draftVersion'>
  ): Promise<OrganizerSchedulePreview> {
    try {
      const { data } = await api.post<OrganizerSchedulePreview>(
        '/OrganizerDuty/generate/preview',
        payload
      );
      return data;
    } catch (error) {
      throw toApiRequestError(error);
    }
  },

  async update(
    id: number,
    payload: CreateOrganizerDutyRequest
  ): Promise<OrganizerDutyDto> {
    const res = await api.put<OrganizerDutyDto>(
      `/OrganizerDuty/${id}`,
      payload
    );
    return res.data;
  },

  async remove(id: number): Promise<void> {
    await api.delete(`/OrganizerDuty/${id}`);
  },

  async setSkipped(
    id: number,
    isSkipped: boolean
  ): Promise<OrganizerDutyDto> {
    const res = await api.patch<OrganizerDutyDto>(`/OrganizerDuty/${id}/skip`, {
      isSkipped,
    });
    return res.data;
  },

  getNextDuty: async () => {
    const { data } = await api.get<OrganizerDutyDto | null>(
      '/OrganizerDuty/next'
    );
    return data;
  },

  async getRotation(seasonId: number): Promise<OrganizerRotationMemberDto[]> {
    const { data } = await api.get<OrganizerRotationMemberDto[]>(
      '/OrganizerDuty/rotation',
      { params: { seasonId } }
    );
    return data;
  },

  async updateRotation(
    seasonId: number,
    payload: UpdateOrganizerRotationRequest
  ): Promise<OrganizerRotationMemberDto[]> {
    const { data } = await api.put<OrganizerRotationMemberDto[]>(
      `/OrganizerDuty/rotation/${seasonId}`,
      payload
    );
    return data;
  },
};

export const apiFinance = {
  async getAll(params?: {
    userId?: number;
    seasonId?: number;
    gameId?: number;
    scope?: 'global';
    direction?: 'income' | 'expense';
  }): Promise<FinanceDto[]> {
    try {
      const { data } = await api.get<FinanceDto[]>('/finance', { params });
      return data;
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },

  async getDuesStatus(seasonId?: number): Promise<GameDuesStatusDto[]> {
    try {
      const { data } = await api.get<GameDuesStatusDto[]>(
        '/finance/dues-status',
        { params: seasonId === undefined ? undefined : { seasonId } }
      );
      return data;
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },

  async getById(id: number): Promise<FinanceDto> {
    try {
      const { data } = await api.get<FinanceDto>(`/finance/${id}`);
      return data;
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },

  async create(body: CreateFinanceRequest): Promise<FinanceDto> {
    try {
      const { data } = await api.post<FinanceDto>('/finance', body);
      return data;
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },

  async update(id: number, body: UpdateFinanceRequest): Promise<FinanceDto> {
    try {
      const { data } = await api.put<FinanceDto>(`/finance/${id}`, body);
      return data;
    } catch (e) {
      throw toApiRequestError(e);
    }
  },

  async replaceGameDeposits(
    gameId: number,
    body: ReplaceGameDepositsRequest
  ): Promise<FinanceDto[]> {
    try {
      const { data } = await api.put<FinanceDto[]>(
        `/finance/game/${gameId}/deposits/replace`,
        body
      );
      return data;
    } catch (e) {
      throw toApiRequestError(e);
    }
  },

  async createDepositBatch(
    body: CreateDepositBatchRequest
  ): Promise<FinanceDto[]> {
    try {
      const { data } = await api.post<FinanceDto[]>(
        '/finance/deposits/batch',
        body
      );
      return data;
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },

  async createExpenseBatch(
    body: CreateExpenseBatchRequest
  ): Promise<FinanceDto[]> {
    try {
      const { data } = await api.post<FinanceDto[]>(
        '/finance/expenses/batch',
        body
      );
      return data;
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },

  async remove(id: number, updatedAt: string): Promise<void> {
    try {
      await api.delete(`/finance/${id}`, { params: { updatedAt } });
    } catch (e) {
      throw toApiRequestError(e);
    }
  },

  async bulkDelete(body: FinanceVersionReferencesRequest): Promise<void> {
    try {
      await api.post('/finance/bulk-delete', body);
    } catch (e) {
      throw toApiRequestError(e);
    }
  },

  async getGlobalBalance(): Promise<number> {
    try {
      const { data } = await api.get<number>('/finance/balance/global');
      return data;
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },

  async getBalanceOverview(): Promise<BalanceOverviewDto> {
    try {
      const { data } = await api.get<BalanceOverviewDto>(
        '/finance/balance/overview'
      );
      return data;
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },

  async getUserBalance(userId: number): Promise<number> {
    try {
      const { data } = await api.get<number>(`/finance/balance/user/${userId}`);
      return data;
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },

  async getClubBalance(): Promise<number> {
    const { data } = await api.get<number>('/finance/balance/club');
    return data;
  },

  async getMembersBalance(): Promise<number> {
    const { data } = await api.get<number>('/finance/balance/members');
    return data;
  },

  async deleteByGameId(
    gameId: number,
    transactions: FinanceVersionReference[]
  ): Promise<void> {
    try {
      await api.delete(`/finance/by-game/${gameId}`, {
        data: { transactions },
      });
    } catch (e) {
      throw toApiRequestError(e);
    }
  },

};

export const apiTrips = {
  async getAll(): Promise<TripSummaryDto[]> {
    try {
      const { data } = await api.get<TripSummaryDto[]>('/trips');
      return data;
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },

  async getById(id: number): Promise<TripDetailsDto> {
    try {
      const { data } = await api.get<TripDetailsDto>(`/trips/${id}`);
      return data;
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },

  async create(body: CreateTripRequest): Promise<TripDetailsDto> {
    try {
      const { data } = await api.post<TripDetailsDto>('/trips', body);
      return data;
    } catch (e) {
      throw new Error(toErrorMessage(e));
    }
  },

  async addSplit(id: number, body: TripSplitRequest): Promise<FinanceDto[]> {
    try {
      const { data } = await api.post<FinanceDto[]>(`/trips/${id}/splits`, body);
      return data;
    } catch (e) {
      throw toApiRequestError(e);
    }
  },

  async replaceSplit(
    id: number,
    body: ReplaceTripSplitRequest
  ): Promise<FinanceDto[]> {
    try {
      const { data } = await api.put<FinanceDto[]>(`/trips/${id}/splits`, body);
      return data;
    } catch (e) {
      throw toApiRequestError(e);
    }
  },

  async replaceSplitsBatch(
    id: number,
    body: ReplaceTripSplitsBatchRequest
  ): Promise<FinanceDto[]> {
    try {
      const { data } = await api.put<FinanceDto[]>(
        `/trips/${id}/splits/batch`,
        body
      );
      return data;
    } catch (e) {
      throw toApiRequestError(e);
    }
  },

  async remove(
    id: number,
    transactions: FinanceVersionReference[]
  ): Promise<void> {
    try {
      await api.delete(`/trips/${id}`, { data: { transactions } });
    } catch (e) {
      throw toApiRequestError(e);
    }
  },
};
