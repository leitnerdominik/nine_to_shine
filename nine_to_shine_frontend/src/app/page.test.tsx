import React from 'react';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/test-utils';
import DashboardPage from './page';

const mocks = vi.hoisted(() => ({
  getSeasons: vi.fn(),
  getTopRanked: vi.fn(),
  getDuties: vi.fn(),
  getEvents: vi.fn(),
  getDuesStatus: vi.fn(),
}));

vi.mock('@/definitions/commands', () => ({
  apiSeason: { getAll: mocks.getSeasons },
  apiRanking: { getTopRanked: mocks.getTopRanked },
  apiOrganizerDuty: { getAll: mocks.getDuties },
  apiSeasonEvent: { getAll: mocks.getEvents },
  apiFinance: { getDuesStatus: mocks.getDuesStatus },
}));

vi.mock('@/components/Layout', () => ({
  default: ({ children }: { children: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children),
}));

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  return { promise, resolve, reject };
}


function duty(id: number, month: string, name: string, seasonId = 9, isSkipped = false) {
  return {
    id,
    dutyDate: `${month}-01T00:00:00.000Z`,
    userId: id,
    userDisplayName: name,
    seasonId,
    seasonDisplayNumber: seasonId,
    isSkipped,
    isManualOverride: false,
  };
}

function event(id: number, date: string, title: string, seasonId = 9) {
  return { id, seasonId, date, title };
}

describe('DashboardPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSeasons.mockResolvedValue([{ id: 5, seasonNumber: 7 }]);
    mocks.getTopRanked.mockResolvedValue(null);
    mocks.getDuties.mockResolvedValue([]);
    mocks.getEvents.mockResolvedValue([]);
    mocks.getDuesStatus.mockResolvedValue([]);
  });

  it('shows the dashboard skeleton until all summary requests settle', async () => {
    const duesRequest = deferred<[]>();
    mocks.getDuesStatus.mockReturnValue(duesRequest.promise);

    renderWithProviders(<DashboardPage />);

    const loadingStatus = screen.getByRole('status', {
      name: 'Dashboard wird geladen',
    });
    expect(loadingStatus).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => expect(mocks.getDuesStatus).toHaveBeenCalledWith(5));
    expect(loadingStatus).toBeInTheDocument();

    await act(async () => {
      duesRequest.resolve([]);
    });

    await waitFor(() =>
      expect(
        screen.queryByRole('status', { name: 'Dashboard wird geladen' })
      ).not.toBeInTheDocument()
    );
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: `Saison 7 · ${new Date().getFullYear()}`,
      })
    ).toBeInTheDocument();
  });

  it('shows events and other dashboard data when duties fail', async () => {
    mocks.getDuties.mockRejectedValueOnce(new Error('Request failed'));
    mocks.getEvents.mockResolvedValue([event(1, '2027-07-05', 'Sommerfest', 5)]);

    renderWithProviders(<DashboardPage />);

    expect(await screen.findByText('Die Saisonübersicht ist unvollständig.')).toBeInTheDocument();
    expect(within(screen.getByRole('listitem', { name: 'Juli 2027' })).getByText('Sommerfest')).toBeInTheDocument();
    expect(screen.getByText('Alles bezahlt')).toBeInTheDocument();
    expect(screen.queryByText('Keine Einträge für diese Saison.')).not.toBeInTheDocument();
  });

  it('shows duties when events fail', async () => {
    mocks.getDuties.mockResolvedValue([duty(1, '2027-05', 'Anna Maria', 5)]);
    mocks.getEvents.mockRejectedValueOnce(new Error('Request failed'));

    renderWithProviders(<DashboardPage />);

    expect(await screen.findByText('Die Saisonübersicht ist unvollständig.')).toBeInTheDocument();
    expect(within(screen.getByRole('listitem', { name: 'Mai 2027' })).getByText('Anna Maria')).toBeInTheDocument();
  });

  it('distinguishes an unavailable timeline from an empty season', async () => {
    mocks.getDuties.mockRejectedValueOnce(new Error('Request failed'));
    mocks.getEvents.mockRejectedValueOnce(new Error('Request failed'));

    renderWithProviders(<DashboardPage />);

    expect(await screen.findByText('Die Saisonübersicht konnte nicht geladen werden.')).toBeInTheDocument();
    expect(screen.queryByText('Keine Einträge für diese Saison.')).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Monate der Übersicht' })).not.toBeInTheDocument();
  });

  it('keeps the successful empty state when no season exists', async () => {
    mocks.getSeasons.mockResolvedValue([]);

    renderWithProviders(<DashboardPage />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Saison –' })).toBeInTheDocument();
    expect(mocks.getTopRanked).toHaveBeenCalledWith(undefined);
    expect(mocks.getDuties).not.toHaveBeenCalled();
    expect(mocks.getEvents).not.toHaveBeenCalled();
    expect(mocks.getDuesStatus).not.toHaveBeenCalled();
    expect(screen.getByText('Noch keine Punkte')).toBeInTheDocument();
    expect(screen.getByText('Alles bezahlt')).toBeInTheDocument();
    expect(screen.getByText('Keine Einträge für diese Saison.')).toBeInTheDocument();
  });

  it('shows the highest season from its May duty through a January event', async () => {
    mocks.getSeasons.mockResolvedValue([
      { id: 3, seasonNumber: 3 },
      { id: 9, seasonNumber: 9 },
      { id: 17, seasonNumber: 7 },
    ]);
    mocks.getTopRanked.mockResolvedValue({
      userId: 12,
      userDisplayName: 'Dominik Leitner',
      totalPoints: 128,
    });
    mocks.getDuties.mockResolvedValue([
      duty(1, '2026-05', 'Anna Maria'),
      duty(2, '2026-05', ' Florian '),
      duty(3, '2026-07', 'Skipped Member', 9, true),
      duty(4, '2026-03', 'Other Season', 3),
      duty(5, '2026-07', 'Remaining Organizer'),
      duty(6, '2026-08', 'Skipped Alone', 9, true),
    ]);
    mocks.getEvents.mockResolvedValue([
      event(3, '2026-07-21', 'Sommerfest'),
      event(2, '2026-07-21', 'Picknick'),
      event(1, '2026-07-10', 'Ausflug'),
      event(4, '2027-01-02', 'Big Meeting'),
      event(5, '2027-03-15', 'Other Event', 17),
    ]);

    renderWithProviders(<DashboardPage />);

    const list = await screen.findByRole('list', { name: 'Monate der Übersicht' });
    expect(mocks.getTopRanked).toHaveBeenCalledWith(9);
    expect(mocks.getDuesStatus).toHaveBeenCalledWith(9);
    expect(mocks.getEvents).toHaveBeenCalledWith(9);
    expect(screen.getByText('Dominik Leitner').closest('a')).toHaveAttribute('href', '/rankings');
    expect(screen.getByRole('link', { name: 'Kalender' })).toHaveAttribute('href', '/organizer-duties');

    const months = within(list).getAllByRole('listitem');
    expect(months).toHaveLength(9);
    expect(months[0]).toHaveAccessibleName('Mai 2026');
    expect(within(months[0]).getByText('Anna Maria, Florian')).toBeInTheDocument();
    expect(within(months[0]).getByText('AM')).toBeInTheDocument();
    expect(within(months[1]).getByText('Frei')).toBeInTheDocument();

    const july = within(screen.getByRole('listitem', { name: 'Juli 2026' }));
    expect(july.getByText('Remaining Organizer')).toBeInTheDocument();
    expect(july.queryByText('Frei')).not.toBeInTheDocument();
    expect(july.queryByText('Skipped Member')).not.toBeInTheDocument();
    expect(within(list).queryByText('Entfällt')).not.toBeInTheDocument();
    expect(july.getAllByText(/Ausflug|Picknick|Sommerfest/).map((item) => item.textContent))
      .toEqual(['10.07. Ausflug', '21.07. Picknick', '21.07. Sommerfest']);

    expect(within(screen.getByRole('listitem', { name: 'August 2026' })).getByText('Frei')).toBeInTheDocument();
    expect(months.at(-1)).toHaveAccessibleName('Januar 2027');
    expect(within(months[8]).getByText('Big Meeting')).toBeInTheDocument();
    expect(screen.queryByText('N2S+1')).not.toBeInTheDocument();
  });

  it('includes a skipped-only boundary and can display an event-only season', async () => {
    mocks.getDuties.mockResolvedValue([duty(1, '2027-05', 'Anna', 5, true)]);

    const first = renderWithProviders(<DashboardPage />);
    const may = await screen.findByRole('listitem', { name: 'Mai 2027' });
    expect(within(may).getByText('Frei')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);

    first.unmount();
    mocks.getDuties.mockResolvedValue([]);
    mocks.getEvents.mockResolvedValue([event(1, '2027-07-05', 'Sommerfest', 5)]);

    renderWithProviders(<DashboardPage />);
    const july = await screen.findByRole('listitem', { name: 'Juli 2027' });
    expect(within(july).getByText('Sommerfest')).toBeInTheDocument();
    expect(within(july).queryByText('Frei')).not.toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('marks the current calendar month and year within the timeline range', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 6, 15, 12));
    mocks.getEvents.mockResolvedValue([
      event(1, '2026-06-01', 'Sommerfest', 5),
      event(2, '2027-07-01', 'Ausflug', 5),
    ]);

    try {
      renderWithProviders(<DashboardPage />);

      const currentMonth = await screen.findByRole('listitem', { name: 'Juli 2026' });
      expect(currentMonth).toHaveAttribute('aria-current', 'date');
      expect(within(currentMonth).getByText('Frei')).toBeInTheDocument();
      expect(screen.getByRole('listitem', { name: 'Juli 2027' })).not.toHaveAttribute('aria-current');
    } finally {
      vi.useRealTimers();
    }
  });

  it('compresses a multi-century gap and keeps the current month and both events visible', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 6, 15, 12));
    mocks.getEvents.mockResolvedValue([
      event(1, '0026-01-01', 'Früher Termin', 5),
      event(2, '2026-11-01', 'Herbsttreffen', 5),
    ]);

    try {
      renderWithProviders(<DashboardPage />);

      const list = within(await screen.findByRole('list', { name: 'Monate der Übersicht' }));
      const months = list.getAllByRole('listitem');
      expect(months.map((month) => month.getAttribute('aria-label'))).toEqual([
        'Januar 0026', 'Februar 0026 – Juni 2026', 'Juli 2026', 'August 2026 – Oktober 2026', 'November 2026',
      ]);
      expect(list.getByText('Früher Termin')).toBeInTheDocument();
      expect(list.getByText('Herbsttreffen')).toBeInTheDocument();
      expect(months[2]).toHaveAttribute('aria-current', 'date');
    } finally {
      vi.useRealTimers();
    }
  });

  it('limits each page to 24 slots and lets members reach later recorded months', async () => {
    const user = userEvent.setup();
    mocks.getEvents.mockResolvedValue(Array.from({ length: 49 }, (_, index) =>
      event(index + 1, new Date(Date.UTC(2026, index, 1)).toISOString().slice(0, 10), `Termin ${index + 1}`, 5)
    ));

    renderWithProviders(<DashboardPage />);

    const controls = within(await screen.findByRole('group', { name: 'Kalenderseiten' }));
    const months = () => within(screen.getByRole('list', { name: 'Monate der Übersicht' })).getAllByRole('listitem');
    expect(controls.getByRole('status')).toHaveTextContent('Seite 1 von 3');
    expect(controls.getByRole('button', { name: 'Zurück' })).toBeDisabled();
    expect(months()).toHaveLength(24);
    expect(months()[0]).toHaveAccessibleName('Januar 2026');

    await user.click(controls.getByRole('button', { name: 'Weiter' }));
    expect(months()).toHaveLength(24);
    expect(months()[0]).toHaveAccessibleName('Januar 2028');

    await user.click(controls.getByRole('button', { name: 'Weiter' }));
    expect(months()).toHaveLength(1);
    expect(within(months()[0]).getByText('Termin 49')).toBeInTheDocument();
    expect(controls.getByRole('button', { name: 'Weiter' })).toBeDisabled();

    await user.click(controls.getByRole('button', { name: 'Zurück' }));
    expect(months()).toHaveLength(24);
  });

  it('shows the year in the visible label of a single-year timeline outside the dashboard year', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 6, 15, 12));
    mocks.getEvents.mockResolvedValue([event(1, '2027-01-01', 'Neujahrstreffen', 5)]);

    try {
      renderWithProviders(<DashboardPage />);

      expect(await screen.findByRole('heading', { name: 'Saison 7 · 2026' })).toBeInTheDocument();
      const january = screen.getByRole('listitem', { name: 'Januar 2027' });
      expect(within(january).getByText('Januar 2027')).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows an empty state when a season has neither duties nor events', async () => {
    renderWithProviders(<DashboardPage />);

    expect(await screen.findByText('Keine Einträge für diese Saison.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Monate der Übersicht' })).not.toBeInTheDocument();
  });

  it('shows the current-season open count and links to the overview', async () => {
    mocks.getDuesStatus.mockResolvedValue([
      {
        gameId: 10,
        seasonId: 5,
        playedAt: '2026-07-15T18:00:00.000Z',
        gameName: 'Open game',
        activeMemberCount: 3,
        paidMemberCount: 1,
        unpaidMembers: [
          { userId: 2, displayName: 'Alex' },
          { userId: 3, displayName: 'Bob' },
        ],
      },
    ]);

    renderWithProviders(<DashboardPage />);

    await waitFor(() =>
      expect(mocks.getDuesStatus).toHaveBeenCalledWith(5)
    );
    const openCount = await screen.findByText('2 offen');
    expect(screen.getByText('1 Spiel betroffen')).toBeInTheDocument();
    expect(openCount.closest('a')).toHaveAttribute('href', '/finance/dues');
  });

  it('aggregates open payments across multiple affected games', async () => {
    mocks.getDuesStatus.mockResolvedValue([
      {
        gameId: 10,
        seasonId: 5,
        playedAt: '2026-07-15T18:00:00.000Z',
        gameName: 'First open game',
        activeMemberCount: 3,
        paidMemberCount: 1,
        unpaidMembers: [
          { userId: 2, displayName: 'Alex' },
          { userId: 3, displayName: 'Bob' },
        ],
      },
      {
        gameId: 11,
        seasonId: 5,
        playedAt: '2026-08-15T18:00:00.000Z',
        gameName: 'Second open game',
        activeMemberCount: 3,
        paidMemberCount: 2,
        unpaidMembers: [{ userId: 2, displayName: 'Alex' }],
      },
    ]);

    renderWithProviders(<DashboardPage />);

    expect(await screen.findByText('3 offen')).toBeInTheDocument();
    expect(screen.getByText('2 Spiele betroffen')).toBeInTheDocument();
  });

  it('shows the all-paid state when no payments are open', async () => {
    mocks.getDuesStatus.mockResolvedValue([
      {
        gameId: 10,
        seasonId: 5,
        playedAt: '2026-07-15T18:00:00.000Z',
        gameName: 'Settled game',
        activeMemberCount: 3,
        paidMemberCount: 3,
        unpaidMembers: [],
      },
    ]);

    renderWithProviders(<DashboardPage />);

    expect(await screen.findByText('Alles bezahlt')).toBeInTheDocument();
    expect(screen.getByText('Keine offenen Spielbeiträge')).toBeInTheDocument();
  });
});
