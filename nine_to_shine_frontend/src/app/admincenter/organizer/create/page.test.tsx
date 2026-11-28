import type { ReactNode } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { ApiRequestError } from '@/definitions/api';
import type { OrganizerSchedulePreview } from '@/definitions/types';
import { renderWithProviders } from '@/test/test-utils';
import OrganizerTermGenerator from './page';

const mocks = vi.hoisted(() => ({
  getSeasons: vi.fn(),
  preview: vi.fn(),
  save: vi.fn(),
  push: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock('@/components/Layout', () => ({
  default: ({ children }: { children: ReactNode }) => children,
}));

vi.mock('@/definitions/commands', () => ({
  apiSeason: { getAll: mocks.getSeasons },
  apiOrganizerDuty: { previewSchedule: mocks.preview, generate: mocks.save },
}));

function month(monthKey: string, userId: number, userDisplayName: string, isSkipped = false) {
  return { month: monthKey, existingDuties: [], proposed: { userId, userDisplayName, isSkipped } };
}

const initialPreview: OrganizerSchedulePreview = {
  version: 'initial-draft',
  assignmentSource: 'activeMembers',
  assignmentChanges: [],
  months: [month('2026-01', 1, 'Anna'), month('2026-02', 2, 'Ben'), month('2026-03', 3, 'Clara')],
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSeasons.mockResolvedValue([{ id: 7, seasonNumber: 4 }]);
  mocks.preview.mockResolvedValue(initialPreview);
  mocks.save.mockResolvedValue({ createdCount: 3, existingCount: 0, duties: [] });
});

async function openPreview(user: ReturnType<typeof userEvent.setup>) {
  renderWithProviders(<OrganizerTermGenerator />);
  const previewButton = screen.getByRole('button', { name: 'Vorschau erstellen' });
  await waitFor(() => expect(previewButton).toBeEnabled());
  await user.click(previewButton);
  return screen.findByRole('region', { name: 'Vorschau für Saison 4' });
}

it('moves an organizer one position down and saves only the approved move and skip', async () => {
  const user = userEvent.setup();
  const preview = within(await openPreview(user));
  expect(mocks.save).not.toHaveBeenCalled();
  expect(preview.getByText(/alle aktiven Mitglieder/)).toBeInTheDocument();

  mocks.preview.mockResolvedValueOnce({
    ...initialPreview,
    version: 'swapped-draft',
    months: [month('2026-01', 2, 'Ben'), month('2026-02', 1, 'Anna'), initialPreview.months[2]],
  });
  expect(preview.queryByRole('combobox')).not.toBeInTheDocument();
  expect(preview.getByRole('button', { name: 'Januar 2026 · Nach oben' })).toBeDisabled();
  expect(preview.getByRole('button', { name: 'März 2026 · Nach unten' })).toBeDisabled();
  await user.click(preview.getByRole('button', { name: 'Januar 2026 · Nach unten' }));
  const january = preview.getByRole('heading', { name: 'Januar 2026' }).closest('li')!;
  expect(within(january).getByText('Ben')).toBeInTheDocument();

  mocks.preview.mockResolvedValueOnce({
    ...initialPreview,
    version: 'skipped-draft',
    months: [month('2026-01', 2, 'Ben'), month('2026-02', 1, 'Anna', true), month('2026-03', 2, 'Ben')],
  });
  await user.click(preview.getByRole('button', { name: 'Februar 2026 überspringen' }));
  expect(preview.getByText('Entfällt')).toBeInTheDocument();
  expect(mocks.save).not.toHaveBeenCalled();

  await user.click(preview.getByRole('button', { name: 'Termine speichern' }));
  expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({
    seasonId: 7,
    skippedMonths: ['2026-02'],
    overrides: [{ month: '2026-01', userId: 2 }, { month: '2026-02', userId: 1 }],
    draftVersion: 'skipped-draft',
  }));
  expect(mocks.push).toHaveBeenCalledWith('/admincenter/organizer');
});

it('moves up to the nearest editable month across existing and skipped months', async () => {
  const user = userEvent.setup();
  mocks.preview.mockResolvedValueOnce({
    ...initialPreview,
    months: [
      initialPreview.months[0],
      { month: '2026-02', existingDuties: [], proposed: null },
      month('2026-03', 2, 'Ben', true),
      month('2026-04', 3, 'Clara'),
    ],
  });
  const preview = within(await openPreview(user));
  expect(preview.queryByRole('button', { name: /Februar 2026 · Nach/ })).not.toBeInTheDocument();
  expect(preview.queryByRole('button', { name: /März 2026 · Nach/ })).not.toBeInTheDocument();

  const moveUp = preview.getByRole('button', { name: 'April 2026 · Nach oben' });
  moveUp.focus();
  await user.keyboard('{Enter}');
  expect(mocks.preview).toHaveBeenLastCalledWith(expect.objectContaining({
    overrides: [{ month: '2026-04', userId: 1 }, { month: '2026-01', userId: 3 }],
  }));
});

it('undoes a skip and discards the preview when returning to the range selection', async () => {
  const user = userEvent.setup();
  const preview = within(await openPreview(user));
  mocks.preview.mockResolvedValueOnce({
    ...initialPreview,
    version: 'skipped-draft',
    months: [month('2026-01', 1, 'Anna', true), ...initialPreview.months.slice(1)],
  });
  await user.click(preview.getByRole('button', { name: 'Januar 2026 überspringen' }));
  await user.click(preview.getByRole('button', { name: 'Januar 2026 wieder aufnehmen' }));
  expect(mocks.preview).toHaveBeenLastCalledWith(expect.objectContaining({ skippedMonths: [] }));
  expect(preview.queryByText('Entfällt')).not.toBeInTheDocument();

  await user.click(preview.getByRole('button', { name: 'Zurück zur Auswahl' }));
  expect(screen.getByRole('button', { name: 'Vorschau erstellen' })).toBeEnabled();
  expect(mocks.save).not.toHaveBeenCalled();
});

it('requires a fresh preview and a second approval after a conflict', async () => {
  const user = userEvent.setup();
  const preview = within(await openPreview(user));
  mocks.save.mockRejectedValueOnce(new ApiRequestError('Die Termine haben sich geändert.', 409));
  await user.click(preview.getByRole('button', { name: 'Termine speichern' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Die Termine haben sich geändert.');
  expect(preview.queryByRole('button', { name: 'Termine speichern' })).not.toBeInTheDocument();

  mocks.preview.mockResolvedValueOnce({ ...initialPreview, version: 'fresh-draft' });
  await user.click(preview.getByRole('button', { name: 'Neue Vorschau ohne Änderungen' }));
  expect(mocks.save).toHaveBeenCalledTimes(1);
  await user.click(preview.getByRole('button', { name: 'Termine speichern' }));
  expect(mocks.save).toHaveBeenLastCalledWith(expect.objectContaining({ draftVersion: 'fresh-draft' }));
});

it('shows existing entries without editing controls and prevents an empty save', async () => {
  const user = userEvent.setup();
  mocks.preview.mockResolvedValueOnce({
    version: 'existing-draft',
    assignmentSource: 'rotation',
    assignmentChanges: [],
    months: [{
      month: '2026-01',
      proposed: null,
      existingDuties: [{
        id: 1, seasonId: 7, seasonDisplayNumber: 4, dutyDate: '2026-01-12',
        userId: 1, userDisplayName: 'Anna', isSkipped: false, isManualOverride: false,
      }],
    }],
  });
  const preview = within(await openPreview(user));
  expect(preview.getByText('Bereits vorhanden')).toBeInTheDocument();
  expect(preview.queryByRole('button', { name: /überspringen/ })).not.toBeInTheDocument();
  expect(preview.getByRole('button', { name: 'Termine speichern' })).toBeDisabled();
});
