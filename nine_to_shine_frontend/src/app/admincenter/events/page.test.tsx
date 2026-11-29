import React from 'react';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/test-utils';
import AdminEventsPage from './page';

const mocks = vi.hoisted(() => ({
  getSeasons: vi.fn(),
  getEvents: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}));

vi.mock('@/definitions/commands', () => ({
  apiSeason: { getAll: mocks.getSeasons },
  apiSeasonEvent: {
    getAll: mocks.getEvents,
    create: mocks.create,
    update: mocks.update,
    remove: mocks.remove,
  },
}));

vi.mock('@/components/Layout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

describe('AdminEventsPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getSeasons.mockResolvedValue([{ id: 4, seasonNumber: 8 }, { id: 2, seasonNumber: 9 }]);
    mocks.getEvents.mockResolvedValue([]);
  });

  it('defaults to the highest season and supports creating, editing and confirming deletion', async () => {
    const user = userEvent.setup();
    const event = { id: 10, seasonId: 2, title: 'Sommerfest', date: '2027-07-21' };
    mocks.create.mockResolvedValue(event);
    mocks.update.mockResolvedValue({ ...event, title: 'Vereinsfest', date: '2027-07-22' });
    mocks.remove.mockResolvedValue(undefined);
    renderWithProviders(<AdminEventsPage />);

    const createButton = await screen.findByRole('button', { name: 'Termin anlegen' });
    expect(screen.getByRole('combobox', { name: 'Saison' })).toHaveTextContent('Saison 9');
    expect(mocks.getEvents).toHaveBeenCalledWith(2);
    await user.click(createButton);

    let dialog = within(screen.getByRole('dialog', { name: 'Termin anlegen' }));
    await user.click(dialog.getByRole('button', { name: 'Speichern' }));
    expect(await dialog.findByText('Bitte einen Titel eingeben.')).toBeInTheDocument();
    expect(mocks.create).not.toHaveBeenCalled();
    const title = dialog.getByLabelText(/^Titel/);
    fireEvent.change(dialog.getByLabelText(/^Datum/), { target: { value: '2027-07-21' } });
    fireEvent.change(title, { target: { value: 'Sommer\0fest' } });
    await user.click(dialog.getByRole('button', { name: 'Speichern' }));
    expect(await dialog.findByText('Der Titel darf kein Nullzeichen enthalten.')).toBeInTheDocument();
    expect(mocks.create).not.toHaveBeenCalled();
    await user.clear(title);
    await user.type(title, '  Sommerfest  ');
    await user.click(dialog.getByRole('button', { name: 'Speichern' }));
    expect(await screen.findByRole('cell', { name: 'Sommerfest' })).toBeInTheDocument();
    expect(mocks.create).toHaveBeenCalledWith(2, { title: 'Sommerfest', date: '2027-07-21' });

    await user.click(screen.getByRole('button', { name: 'Sommerfest bearbeiten' }));
    dialog = within(screen.getByRole('dialog', { name: 'Termin bearbeiten' }));
    expect(dialog.getByLabelText(/^Datum/)).toHaveValue('2027-07-21');
    await user.clear(dialog.getByLabelText(/^Titel/));
    await user.type(dialog.getByLabelText(/^Titel/), 'Vereinsfest');
    fireEvent.change(dialog.getByLabelText(/^Datum/), { target: { value: '2027-07-22' } });
    await user.click(dialog.getByRole('button', { name: 'Speichern' }));
    expect(await screen.findByRole('cell', { name: 'Vereinsfest' })).toBeInTheDocument();
    expect(mocks.update).toHaveBeenCalledWith(2, 10, { title: 'Vereinsfest', date: '2027-07-22' });

    await user.click(screen.getByRole('button', { name: 'Vereinsfest löschen' }));
    dialog = within(screen.getByRole('dialog', { name: 'Termin löschen?' }));
    expect(mocks.remove).not.toHaveBeenCalled();
    await user.click(dialog.getByRole('button', { name: 'Löschen' }));
    expect(await screen.findByText('Keine Termine für diese Saison.')).toBeInTheDocument();
    expect(mocks.remove).toHaveBeenCalledWith(2, 10);
  });

  it('retries a failed list request and scopes the list to the selected season', async () => {
    const user = userEvent.setup();
    mocks.getEvents.mockRejectedValueOnce(new Error('Failed'));
    mocks.getEvents.mockResolvedValueOnce([{ id: 1, seasonId: 2, title: 'Termin für Saison 9', date: '2027-01-01' }]);
    renderWithProviders(<AdminEventsPage />);

    expect(await screen.findByText('Termine konnten nicht geladen werden.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Erneut laden' }));
    expect(await screen.findByRole('cell', { name: 'Termin für Saison 9' })).toBeInTheDocument();

    await user.click(screen.getByRole('combobox', { name: 'Saison' }));
    await user.click(screen.getByRole('option', { name: 'Saison 8' }));
    expect(await screen.findByText('Keine Termine für diese Saison.')).toBeInTheDocument();
    expect(screen.queryByText('Termin für Saison 9')).not.toBeInTheDocument();
    expect(mocks.getEvents).toHaveBeenLastCalledWith(4);
  });
});
