import { useEffect, useRef } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  LinearProgress,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import dayjs from 'dayjs';
import 'dayjs/locale/de';

import type { OrganizerSchedulePreview } from '@/definitions/types';

type Props = {
  preview: OrganizerSchedulePreview;
  seasonNumber?: number;
  pending: boolean;
  stale: boolean;
  onSkip: (month: string) => void;
  onMoveOrganizer: (from: string, to: string) => void;
  onSave: () => void;
  onRefresh: () => void;
  onBack: () => void;
};

function monthLabel(month: string) {
  return dayjs(`${month}-01`).locale('de').format('MMMM YYYY');
}

export default function SchedulePreview({
  preview, seasonNumber, pending, stale, onSkip, onMoveOrganizer, onSave, onRefresh, onBack,
}: Props) {
  const newMonths = preview.months.filter((row) => row.proposed !== null);
  const movableMonths = newMonths.filter((row) => !row.proposed?.isSkipped);
  const editable = !pending && !stale;
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    title.current?.focus();
  }, []);

  return (
    <Stack component="section" aria-labelledby="schedule-preview-title" aria-busy={pending} spacing={2}>
      <Box>
        <Typography component="h2" variant="h6" id="schedule-preview-title" ref={title} tabIndex={-1}>
          {seasonNumber === undefined ? 'Vorschau' : `Vorschau für Saison ${seasonNumber}`}
        </Typography>
        {preview.assignmentSource === 'rotation' && (
          <Typography color="text.secondary">Grundlage ist die gespeicherte Rotation.</Typography>
        )}
        {preview.assignmentSource === 'activeMembers' && (
          <Typography color="text.secondary">
            Für diese Saison gibt es keine Rotation. Die Vorschläge verwenden alle aktiven Mitglieder.
          </Typography>
        )}
      </Box>

      {pending && <LinearProgress aria-label="Vorschau wird verarbeitet" />}
      {newMonths.length === 0 && (
        <Alert severity="info">Für alle ausgewählten Monate gibt es bereits Termine.</Alert>
      )}
      {preview.assignmentChanges.length > 0 && (
        <Alert severity="info">
          Die neuen Termine verschieben folgende automatische Zuweisungen
          <Box component="ul" sx={{ my: 0.5, pl: 3 }}>
            {preview.assignmentChanges.map((change) => (
              <li key={change.id}>
                {dayjs(change.dutyDate).format('DD.MM.YYYY')} · {change.previousOrganizer} → {change.projectedOrganizer}
              </li>
            ))}
          </Box>
        </Alert>
      )}

      <Stack component="ul" aria-label="Vorgeschlagene und vorhandene Termine" spacing={1} sx={{ p: 0, listStyle: 'none' }}>
        {preview.months.map(({ month, existingDuties, proposed }) => {
          const label = monthLabel(month);
          const position = movableMonths.findIndex((row) => row.month === month);
          const moveTargets = [
            { target: movableMonths[position - 1], label: 'Nach oben', Icon: KeyboardArrowUpIcon },
            { target: movableMonths[position + 1], label: 'Nach unten', Icon: KeyboardArrowDownIcon },
          ];

          return (
            <Paper component="li" key={month} variant="outlined" sx={{ p: 2 }}>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={1.5}
                justifyContent="space-between"
                alignItems={{ xs: 'stretch', sm: 'center' }}
              >
                <Box>
                  <Typography component="h3" variant="subtitle1" fontWeight={600}>{label}</Typography>
                  {proposed ? (
                    <Typography>{proposed.isSkipped ? 'Entfällt' : proposed.userDisplayName}</Typography>
                  ) : (
                    <>
                      <Chip label="Bereits vorhanden" size="small" sx={{ mb: 0.5 }} />
                      {existingDuties.map((duty) => (
                        <Typography key={duty.id}>
                          {dayjs(duty.dutyDate).format('DD.MM.YYYY')} · {duty.isSkipped ? 'Entfällt' : duty.userDisplayName}
                        </Typography>
                      ))}
                    </>
                  )}
                </Box>

                {proposed && (
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap' }} useFlexGap>
                    {position >= 0 && (
                      <Stack direction="row">
                        {moveTargets.map(({ target, label: direction, Icon }) => (
                          <IconButton
                            key={direction}
                            aria-label={`${label} · ${direction}`}
                            title={direction}
                            disabled={!editable || !target || target.proposed?.userId === proposed.userId}
                            onClick={() => target && onMoveOrganizer(month, target.month)}
                          >
                            <Icon />
                          </IconButton>
                        ))}
                      </Stack>
                    )}
                    <Button
                      variant="outlined"
                      disabled={!editable}
                      onClick={() => onSkip(month)}
                      aria-label={proposed.isSkipped ? `${label} wieder aufnehmen` : `${label} überspringen`}
                    >
                      {proposed.isSkipped ? 'Wieder aufnehmen' : 'Überspringen'}
                    </Button>
                  </Stack>
                )}
              </Stack>
            </Paper>
          );
        })}
      </Stack>

      {newMonths.length > 0 && (
        <Typography variant="body2" color="text.secondary">
          Gespeicherte Zuweisungen bleiben auch bei späteren Änderungen der Rotation bestehen.
        </Typography>
      )}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <Button variant="outlined" disabled={pending} onClick={onBack}>
          Zurück zur Auswahl
        </Button>
        {stale ? (
          <Button variant="contained" disabled={pending} onClick={onRefresh}>
            Neue Vorschau ohne Änderungen
          </Button>
        ) : (
          <Button variant="contained" disabled={!editable || newMonths.length === 0} onClick={onSave}>
            Termine speichern
          </Button>
        )}
      </Stack>
    </Stack>
  );
}
