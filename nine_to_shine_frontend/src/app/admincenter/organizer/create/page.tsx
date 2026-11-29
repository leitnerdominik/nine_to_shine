'use client';

import { useEffect, useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Alert,
  Box,
  Stack,
  TextField,
  Button,
  CircularProgress,
  MenuItem,
} from '@mui/material';
import EventRepeatIcon from '@mui/icons-material/EventRepeat';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import { useSnackbar } from 'notistack';
import { useRouter } from 'next/navigation';
import dayjs from 'dayjs';

import Layout from '@/components/Layout';
import CustomTitle from '@/components/CustomTitle';
import { apiOrganizerDuty, apiSeason } from '@/definitions/commands';
import { isConflictError, toErrorMessage } from '@/definitions/api';
import type {
  GenerateOrganizerDutiesRequest,
  OrganizerSchedulePreview,
  SeasonDto,
} from '@/definitions/types';
import SchedulePreview from './SchedulePreview';

const schema = z.object({
  seasonId: z.number().int().min(1, 'Bitte Saison wählen.'),
  startMonth: z.string().regex(/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/, 'Bitte Startmonat wählen.'),
  monthCount: z
    .number()
    .int('Bitte eine ganze Zahl eingeben.')
    .min(1, 'Mindestens ein Monat.')
    .max(36, 'Maximal 36 Monate.'),
});

type FormValues = z.infer<typeof schema>;
type PreviewRequest = Omit<GenerateOrganizerDutiesRequest, 'draftVersion'>;
type Draft = { request: PreviewRequest; preview: OrganizerSchedulePreview };

function defaults(seasonId = 0): FormValues {
  return { seasonId, startMonth: dayjs().format('YYYY-MM'), monthCount: 12 };
}

export default function OrganizerTermGenerator() {
  const { enqueueSnackbar } = useSnackbar();
  const router = useRouter();
  const [seasons, setSeasons] = useState<SeasonDto[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
    setValue,
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaults(),
    mode: 'onBlur',
  });

  useEffect(() => {
    let active = true;
    apiSeason.getAll().then((data) => {
      if (!active) return;
      const sorted = [...data].sort((a, b) => b.seasonNumber - a.seasonNumber);
      setSeasons(sorted);
      setValue('seasonId', sorted[0]?.id ?? 0);
    }).catch((cause: unknown) => {
      if (active) enqueueSnackbar(toErrorMessage(cause), { variant: 'error' });
    }).finally(() => {
      if (active) setLoadingData(false);
    });
    return () => { active = false; };
  }, [enqueueSnackbar, setValue]);

  async function requestPreview(request: PreviewRequest) {
    setBusy(true);
    setError(null);
    try {
      const preview = await apiOrganizerDuty.previewSchedule(request);
      setDraft({ request, preview });
      setStale(false);
    } catch (cause) {
      setError(toErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  function buildPreview(values: FormValues) {
    return requestPreview({
      seasonId: values.seasonId,
      startMonth: `${values.startMonth}-01T00:00:00.000Z`,
      monthCount: values.monthCount,
    });
  }

  function toggleSkip(month: string) {
    if (!draft) return;
    const skipped = new Set(draft.request.skippedMonths);
    if (!skipped.delete(month)) skipped.add(month);
    void requestPreview({ ...draft.request, skippedMonths: [...skipped] });
  }

  function moveOrganizer(fromMonth: string, toMonth: string) {
    if (!draft) return;
    const from = draft.preview.months.find((row) => row.month === fromMonth)?.proposed;
    const to = draft.preview.months.find((row) => row.month === toMonth)?.proposed;
    if (!from || !to || from.isSkipped || to.isSkipped || from.userId === to.userId) return;

    const overrides = new Map(draft.request.overrides?.map(({ month, userId }) => [month, userId]));
    overrides.set(fromMonth, to.userId);
    overrides.set(toMonth, from.userId);
    void requestPreview({
      ...draft.request,
      overrides: Array.from(overrides, ([month, userId]) => ({ month, userId })),
    });
  }

  async function saveDraft() {
    if (!draft || stale) return;
    setBusy(true);
    setError(null);
    try {
      const result = await apiOrganizerDuty.generate({
        ...draft.request,
        draftVersion: draft.preview.version,
      });
      enqueueSnackbar(
        `${result.createdCount} Termine erstellt, ${result.existingCount} bereits vorhanden.`,
        { variant: 'success' }
      );
      router.push('/admincenter/organizer');
    } catch (cause) {
      setStale(isConflictError(cause));
      setError(toErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  const pending = busy || isSubmitting;

  return (
    <Layout>
      <Box sx={{ maxWidth: 760, mx: 'auto', p: { xs: 1, sm: 3 } }}>
        <CustomTitle text="Saison-Termine generieren" />
        {error && <Alert severity={stale ? 'warning' : 'error'} sx={{ mb: 2 }}>{error}</Alert>}

        {draft ? (
          <SchedulePreview
            preview={draft.preview}
            seasonNumber={seasons.find((season) => season.id === draft.request.seasonId)?.seasonNumber}
            pending={pending}
            stale={stale}
            onSkip={toggleSkip}
            onMoveOrganizer={moveOrganizer}
            onSave={() => void saveDraft()}
            onRefresh={() => void requestPreview({
              seasonId: draft.request.seasonId,
              startMonth: draft.request.startMonth,
              monthCount: draft.request.monthCount,
            })}
            onBack={() => {
              setDraft(null);
              setError(null);
              setStale(false);
            }}
          />
        ) : (
          <Stack component="form" onSubmit={handleSubmit(buildPreview)} noValidate spacing={2}>
            <Controller
              name="seasonId"
              control={control}
              render={({ field }) => (
                <TextField
                  select
                  id="schedule-season"
                  label="Saison"
                  value={field.value || ''}
                  onChange={(event) => field.onChange(Number(event.target.value))}
                  error={!!errors.seasonId}
                  helperText={errors.seasonId?.message}
                  disabled={loadingData || pending}
                  fullWidth
                >
                  {seasons.length === 0 && <MenuItem value="" disabled>Keine Saison verfügbar</MenuItem>}
                  {seasons.map((season) => (
                    <MenuItem key={season.id} value={season.id}>
                      Saison {season.seasonNumber}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            />

            <TextField
              label="Startmonat"
              type="month"
              {...register('startMonth')}
              error={!!errors.startMonth}
              helperText={errors.startMonth?.message}
              disabled={pending}
              fullWidth
              slotProps={{ inputLabel: { shrink: true } }}
            />

            <TextField
              label="Anzahl Monate"
              type="number"
              {...register('monthCount', { valueAsNumber: true })}
              error={!!errors.monthCount}
              helperText={errors.monthCount?.message ?? '1 bis 36'}
              disabled={pending}
              fullWidth
              slotProps={{ htmlInput: { min: 1, max: 36 } }}
            />

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <Button
                type="button"
                variant="outlined"
                disabled={pending}
                startIcon={<RestartAltIcon />}
                onClick={() => {
                  reset(defaults(seasons[0]?.id));
                  setError(null);
                }}
              >
                Zurücksetzen
              </Button>
              <Button
                type="submit"
                variant="contained"
                disabled={pending || loadingData || seasons.length === 0}
                startIcon={pending ? <CircularProgress size={18} /> : <EventRepeatIcon />}
              >
                Vorschau erstellen
              </Button>
            </Stack>
          </Stack>
        )}
      </Box>
    </Layout>
  );
}
