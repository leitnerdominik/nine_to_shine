import React from 'react';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '@/test/test-utils';
import type { OrganizerDutyDto } from '@/definitions/types';
import OrganizerDutyPage from './page';

const mocks = vi.hoisted(() => ({
  getDuties: vi.fn(),
  getSeasons: vi.fn(),
  push: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock('@/definitions/commands', () => ({
  apiOrganizerDuty: { getAll: mocks.getDuties },
  apiSeason: { getAll: mocks.getSeasons },
  apiUsers: { getAll: vi.fn() },
}));

vi.mock('@/components/Layout', () => ({
  default: ({ children }: { children: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children),
}));

vi.mock('@/components/LoadingSkeleton', () => ({
  default: () => React.createElement('div', null, 'Loading duties'),
}));

describe('OrganizerDutyPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getDuties.mockResolvedValue([]);
    mocks.getSeasons.mockResolvedValue([]);
  });

  it('keeps the page actions alongside the shared title', async () => {
    renderWithProviders(<OrganizerDutyPage />);

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Organisation Termine',
      })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rotation' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Aktualisieren' })
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('table', { name: 'Organisatoren-Tabelle' })
    ).toBeInTheDocument();
  });

  it('filters duties by season and shows an empty state for a season without duties', async () => {
    const user = userEvent.setup();
    const firstDuty: OrganizerDutyDto = {
      id: 1,
      seasonId: 41,
      seasonDisplayNumber: 7,
      dutyDate: '2026-01-01T00:00:00Z',
      userId: 1,
      userDisplayName: 'Anna',
      isSkipped: false,
      isManualOverride: false,
    };
    mocks.getDuties.mockResolvedValue([
      firstDuty,
      { ...firstDuty, id: 2, seasonId: 52, seasonDisplayNumber: 8, userDisplayName: 'Ben' },
    ]);
    mocks.getSeasons.mockResolvedValue([
      { id: 41, seasonNumber: 7 },
      { id: 52, seasonNumber: 8 },
      { id: 63, seasonNumber: 9 },
    ]);
    renderWithProviders(<OrganizerDutyPage />);

    const table = within(await screen.findByRole('table', { name: 'Organisatoren-Tabelle' }));
    const filter = screen.getByRole('combobox', { name: 'Saison' });
    expect(filter).toHaveTextContent('Alle Saisonen');
    expect(table.getAllByRole('row')).toHaveLength(3);

    await user.click(filter);
    await user.click(screen.getByRole('option', { name: 'Saison 8' }));
    expect(table.getByRole('cell', { name: 'Ben' })).toBeInTheDocument();
    expect(table.queryByRole('cell', { name: 'Anna' })).not.toBeInTheDocument();

    await user.click(filter);
    await user.click(screen.getByRole('option', { name: 'Saison 9' }));
    expect(table.getByText('Keine Einträge gefunden.')).toBeInTheDocument();

    await user.click(filter);
    await user.click(screen.getByRole('option', { name: 'Alle Saisonen' }));
    expect(table.getAllByRole('row')).toHaveLength(3);
    expect(mocks.getDuties).toHaveBeenCalledTimes(1);
  });
});
