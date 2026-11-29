'use client';

import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { zodResolver } from '@hookform/resolvers/zod';
import { useSnackbar } from 'notistack';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import Layout from '@/components/Layout';
import LoadingSkeleton from '@/components/LoadingSkeleton';
import PageTitle from '@/components/PageTitle';
import { apiSeason, apiSeasonEvent } from '@/definitions/commands';
import type { SaveSeasonEventRequest, SeasonDto, SeasonEventDto } from '@/definitions/types';

const eventSchema = z.object({
  title: z.string().trim().min(1, 'Bitte einen Titel eingeben.').max(200, 'Maximal 200 Zeichen.')
    .refine((title) => !title.includes('\0'), 'Der Titel darf kein Nullzeichen enthalten.'),
  date: z.iso.date({ error: 'Bitte ein gültiges Datum eingeben.' })
    .refine((date) => !date.startsWith('0000-'), 'Bitte ein gültiges Datum eingeben.'),
});

function sortEvents(events: SeasonEventDto[]) {
  return [...events].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
}

function EventEditor({
  event,
  onSave,
  onClose,
}: {
  event: SeasonEventDto | null;
  onSave: (values: SaveSeasonEventRequest) => Promise<void>;
  onClose: () => void;
}) {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<SaveSeasonEventRequest>({
    resolver: zodResolver(eventSchema),
    defaultValues: { title: event?.title ?? '', date: event?.date ?? '' },
  });

  const { ref: titleRef, ...titleField } = register('title');
  const { ref: dateRef, ...dateField } = register('date');

  return (
    <Dialog
      open
      fullWidth
      maxWidth="xs"
      aria-labelledby="season-event-editor-title"
      onClose={isSubmitting ? undefined : onClose}
    >
      <DialogTitle id="season-event-editor-title">{event ? 'Termin bearbeiten' : 'Termin anlegen'}</DialogTitle>
      <Box component="form" noValidate onSubmit={handleSubmit(onSave)}>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            <TextField
              {...titleField}
              inputRef={titleRef}
              label="Titel"
              autoFocus
              required
              disabled={isSubmitting}
              error={!!errors.title}
              helperText={errors.title?.message}
            />
            <TextField
              {...dateField}
              inputRef={dateRef}
              label="Datum"
              type="date"
              required
              disabled={isSubmitting}
              error={!!errors.date}
              helperText={errors.date?.message}
              slotProps={{ inputLabel: { shrink: true } }}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={isSubmitting}>Abbrechen</Button>
          <Button type="submit" variant="contained" disabled={isSubmitting}>Speichern</Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

function SeasonEvents({ seasonId }: { seasonId: number }) {
  const { enqueueSnackbar } = useSnackbar();
  const [events, setEvents] = useState<SeasonEventDto[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [editor, setEditor] = useState<{ event: SeasonEventDto | null } | null>(null);
  const [deleting, setDeleting] = useState<SeasonEventDto | null>(null);
  const [deletePending, setDeletePending] = useState(false);

  useEffect(() => {
    let active = true;
    apiSeasonEvent.getAll(seasonId).then((data) => {
      if (active) setEvents(sortEvents(data));
    }).catch(() => {
      if (active) setLoadError(true);
    });

    return () => { active = false; };
  }, [seasonId, loadAttempt]);

  async function saveEvent(body: SaveSeasonEventRequest) {
    try {
      const event = editor?.event
        ? await apiSeasonEvent.update(seasonId, editor.event.id, body)
        : await apiSeasonEvent.create(seasonId, body);
      setEvents((current) => sortEvents([...(current ?? []).filter((item) => item.id !== event.id), event]));
      setEditor(null);
      enqueueSnackbar('Termin gespeichert.', { variant: 'success' });
    } catch {
      enqueueSnackbar('Termin konnte nicht gespeichert werden. Bitte erneut versuchen.', { variant: 'error' });
    }
  }

  async function deleteEvent() {
    if (!deleting) return;

    setDeletePending(true);
    try {
      await apiSeasonEvent.remove(seasonId, deleting.id);
      setEvents((current) => current?.filter((event) => event.id !== deleting.id) ?? null);
      setDeleting(null);
      enqueueSnackbar('Termin gelöscht.', { variant: 'success' });
    } catch {
      enqueueSnackbar('Termin konnte nicht gelöscht werden. Bitte erneut versuchen.', { variant: 'error' });
    } finally {
      setDeletePending(false);
    }
  }

  if (loadError) {
    return (
      <Alert severity="error" action={<Button color="inherit" onClick={() => {
        setLoadError(false);
        setLoadAttempt((attempt) => attempt + 1);
      }}>Erneut laden</Button>}>
        Termine konnten nicht geladen werden.
      </Alert>
    );
  }

  if (events === null) return <LoadingSkeleton />;

  return (
    <Stack spacing={2}>
      <Button variant="contained" onClick={() => setEditor({ event: null })} sx={{ alignSelf: 'flex-start' }}>
        Termin anlegen
      </Button>

      {events.length === 0 ? (
        <Typography color="text.secondary">Keine Termine für diese Saison.</Typography>
      ) : (
        <TableContainer component={Paper}>
          <Table size="small" aria-label="Termine">
            <TableHead>
              <TableRow>
                <TableCell>Datum</TableCell>
                <TableCell>Titel</TableCell>
                <TableCell align="right">Aktionen</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {events.map((event) => (
                <TableRow key={event.id}>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    <time dateTime={event.date}>{event.date.split('-').reverse().join('.')}</time>
                  </TableCell>
                  <TableCell sx={{ overflowWrap: 'anywhere' }}>{event.title}</TableCell>
                  <TableCell align="right">
                    <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ justifyContent: 'flex-end' }}>
                      <Button onClick={() => setEditor({ event })} aria-label={`${event.title} bearbeiten`}>
                        Bearbeiten
                      </Button>
                      <Button color="error" onClick={() => setDeleting(event)} aria-label={`${event.title} löschen`}>
                        Löschen
                      </Button>
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {editor && <EventEditor event={editor.event} onSave={saveEvent} onClose={() => setEditor(null)} />}
      {deleting && (
        <Dialog
          open
          aria-labelledby="delete-season-event-title"
          onClose={deletePending ? undefined : () => setDeleting(null)}
        >
          <DialogTitle id="delete-season-event-title">Termin löschen?</DialogTitle>
          <DialogContent>
            <DialogContentText>„{deleting.title}“ wird aus der Saison entfernt.</DialogContentText>
          </DialogContent>
          <DialogActions>
            <Button autoFocus onClick={() => setDeleting(null)} disabled={deletePending}>Abbrechen</Button>
            <Button color="error" onClick={() => void deleteEvent()} disabled={deletePending}>Löschen</Button>
          </DialogActions>
        </Dialog>
      )}
    </Stack>
  );
}

export default function AdminEventsPage() {
  const [seasons, setSeasons] = useState<SeasonDto[] | null>(null);
  const [seasonId, setSeasonId] = useState<number | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    apiSeason.getAll().then((data) => {
      if (!active) return;
      const sorted = [...data].sort((a, b) => b.seasonNumber - a.seasonNumber);
      setSeasons(sorted);
      setSeasonId(sorted[0]?.id ?? null);
    }).catch(() => {
      if (active) setLoadError(true);
    });

    return () => { active = false; };
  }, [loadAttempt]);

  return (
    <Layout>
      <Stack spacing={2} sx={{ maxWidth: 1000, mx: 'auto', p: { xs: 2, sm: 3 } }}>
        <PageTitle title="Termine" />

        {loadError && (
          <Alert severity="error" action={<Button color="inherit" onClick={() => {
            setLoadError(false);
            setLoadAttempt((attempt) => attempt + 1);
          }}>Erneut laden</Button>}>
            Saisons konnten nicht geladen werden.
          </Alert>
        )}
        {!loadError && seasons === null && <LoadingSkeleton />}
        {seasons?.length === 0 && <Typography color="text.secondary">Keine Saisons vorhanden.</Typography>}
        {seasons && seasonId !== null && (
          <>
            <TextField
              select
              label="Saison"
              value={seasonId}
              onChange={(event) => setSeasonId(Number(event.target.value))}
              size="small"
              sx={{ minWidth: 160, alignSelf: 'flex-start' }}
            >
              {seasons.map((season) => (
                <MenuItem key={season.id} value={season.id}>Saison {season.seasonNumber}</MenuItem>
              ))}
            </TextField>
            <SeasonEvents key={seasonId} seasonId={seasonId} />
          </>
        )}
      </Stack>
    </Layout>
  );
}
