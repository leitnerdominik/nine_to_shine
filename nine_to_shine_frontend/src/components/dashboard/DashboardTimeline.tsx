import { useId, useState } from 'react';
import NextLink from 'next/link';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import RemoveRoundedIcon from '@mui/icons-material/RemoveRounded';
import { Alert, Avatar, Box, Button, Card, CardContent, Link, Stack, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import type { OrganizerDutyDto, SeasonEventDto } from '@/definitions/types';

type DashboardTimelineProps = {
  duties: OrganizerDutyDto[] | null;
  events: SeasonEventDto[] | null;
  seasonId: number | null;
  href: string;
  today: Date;
};

type MonthEntries = {
  duties: OrganizerDutyDto[];
  events: SeasonEventDto[];
};

type TimelineSlot = { start: number; end: number };

const slotsPerPage = 24;
const individualGapLimit = 12;

const monthNames = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];

const avatarColors = [
  '#E2EDFF', '#DEF5ED', '#FFF0DD', '#EDE5FF', '#FFE5E8', '#DFF3F2', '#E8E8FF', '#FFF3DA', '#E5F0FF',
];

function getInitials(name: string) {
  const [first, second] = name.split(/\s+/);
  return (second ? first[0] + second[0] : first.slice(0, 2)).toLocaleUpperCase('de');
}

function groupByMonth({ duties, events, seasonId }: DashboardTimelineProps) {
  const months = new Map<number, MonthEntries>();
  const getMonth = (date: string) => {
    const index = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
    const existing = months.get(index);
    if (existing) return existing;

    const month: MonthEntries = { duties: [], events: [] };
    months.set(index, month);
    return month;
  };

  for (const duty of duties ?? []) {
    if (duty.seasonId === seasonId) getMonth(duty.dutyDate).duties.push(duty);
  }
  for (const event of events ?? []) {
    if (event.seasonId === seasonId) getMonth(event.date).events.push(event);
  }

  return months;
}

function getTimelineSlots(populatedMonths: number[], currentMonth: number) {
  const slots: TimelineSlot[] = [];
  const addSlot = (start: number, end = start) => slots.push({ start, end });

  for (const month of populatedMonths) {
    const previous = slots.at(-1);
    if (previous) {
      const gapStart = previous.end + 1;
      const gapEnd = month - 1;
      if (month - gapStart <= individualGapLimit) {
        for (let empty = gapStart; empty < month; empty++) addSlot(empty);
      } else if (currentMonth >= gapStart && currentMonth <= gapEnd) {
        if (gapStart < currentMonth) addSlot(gapStart, currentMonth - 1);
        addSlot(currentMonth);
        if (currentMonth < gapEnd) addSlot(currentMonth + 1, gapEnd);
      } else {
        addSlot(gapStart, gapEnd);
      }
    }
    addSlot(month);
  }

  return slots;
}

function formatMonthWithYear(monthIndex: number) {
  const year = String(Math.floor(monthIndex / 12)).padStart(4, '0');
  return `${monthNames[monthIndex % 12]} ${year}`;
}

export default function DashboardTimeline(props: DashboardTimelineProps) {
  const { duties, events, href, today } = props;
  const titleId = useId();
  const [pageIndex, setPageIndex] = useState(0);
  const currentYear = today.getFullYear();
  const currentMonthIndex = currentYear * 12 + today.getMonth();
  const months = groupByMonth(props);
  const populatedMonths = [...months.keys()].sort((a, b) => a - b);
  const slots = getTimelineSlots(populatedMonths, currentMonthIndex);
  const pageCount = Math.ceil(slots.length / slotsPerPage);
  const page = Math.min(pageIndex, Math.max(0, pageCount - 1));
  const visibleSlots = slots.slice(page * slotsPerPage, (page + 1) * slotsPerPage);
  const isScrollable = visibleSlots.length > 12;
  const incomplete = (duties === null) !== (events === null);
  const unavailable = duties === null && events === null;
  const showYears = populatedMonths.some((month) => Math.floor(month / 12) !== currentYear);

  return (
    <Card
      component="section"
      aria-labelledby={titleId}
      elevation={0}
      sx={{
        borderRadius: '18px',
        border: 1,
        borderColor: 'divider',
        boxShadow: '0 10px 28px rgba(7, 17, 47, 0.06)',
        minWidth: 0,
      }}
    >
      <CardContent sx={{ p: { xs: 2, sm: 2.5, md: 3 } }}>
        <Typography id={titleId} component="h2" variant="overline" sx={{ fontWeight: 800, textTransform: 'none' }}>
          <Link component={NextLink} href={href} color="inherit" underline="hover">
            Kalender
          </Link>
        </Typography>

        {incomplete && (
          <Alert severity="warning" sx={{ mt: 1.5 }}>
            Die Saisonübersicht ist unvollständig.
          </Alert>
        )}
        {unavailable && (
          <Alert severity="error" sx={{ mt: 1.5 }}>
            Die Saisonübersicht konnte nicht geladen werden.
          </Alert>
        )}
        {slots.length === 0 && !incomplete && !unavailable && (
          <Typography color="text.secondary" sx={{ mt: 1.5 }}>
            Keine Einträge für diese Saison.
          </Typography>
        )}

        {pageCount > 1 && (
          <Stack direction="row" alignItems="center" spacing={1} role="group" aria-label="Kalenderseiten" sx={{ mt: 1.5 }}>
            <Button size="small" disabled={page === 0} onClick={() => setPageIndex(page - 1)}>Zurück</Button>
            <Typography variant="caption" role="status">Seite {page + 1} von {pageCount}</Typography>
            <Button size="small" disabled={page === pageCount - 1} onClick={() => setPageIndex(page + 1)}>Weiter</Button>
          </Stack>
        )}

        {visibleSlots.length > 0 && (
          <Box
            key={page}
            role={isScrollable ? 'region' : undefined}
            aria-label={isScrollable ? 'Saisonübersicht' : undefined}
            tabIndex={isScrollable ? 0 : undefined}
            sx={{ mt: { xs: 1.5, md: 3 }, overflowX: { md: isScrollable ? 'auto' : 'visible' } }}
          >
            <Box
              component="ol"
              aria-label="Monate der Übersicht"
              sx={{
                display: 'grid',
                gridTemplateColumns: {
                  xs: 'minmax(0, 1fr)',
                  md: `repeat(${visibleSlots.length}, minmax(0, 1fr))`,
                },
                gridTemplateRows: { md: 'minmax(110px, auto) 28px auto' },
                minWidth: { md: isScrollable ? visibleSlots.length * 76 : 0 },
                listStyle: 'none',
                m: 0,
                p: 0,
              }}
            >
              {visibleSlots.map(({ start: monthIndex, end }, index) => {
                const calendarMonth = monthIndex % 12;
                const isRange = end !== monthIndex;
                const firstLabel = formatMonthWithYear(monthIndex);
                const fullLabel = isRange ? `${firstLabel} – ${formatMonthWithYear(end)}` : firstLabel;
                const entries = months.get(monthIndex);
                const names = [...new Set(
                  (entries?.duties ?? [])
                    .filter((duty) => !duty.isSkipped)
                    .map((duty) => duty.userDisplayName?.trim())
                    .filter((name): name is string => Boolean(name))
                )];
                const monthEvents = [...(entries?.events ?? [])].sort(
                  (a, b) => a.date.localeCompare(b.date) || a.id - b.id
                );
                const isFree = names.length === 0 && monthEvents.length === 0 && !incomplete;
                const isFirst = index === 0;
                const isLast = index === visibleSlots.length - 1;
                const isCurrentMonth = monthIndex === currentMonthIndex;

                return (
                  <Box
                    component="li"
                    key={monthIndex}
                    aria-label={fullLabel}
                    aria-current={isCurrentMonth ? 'date' : undefined}
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: { xs: '24px minmax(0, 1fr)', md: 'minmax(0, 1fr)' },
                      gridRow: { md: '1 / -1' },
                      gridTemplateRows: { xs: 'auto auto', md: 'minmax(110px, 1fr) 28px 3rem' },
                      '@supports (grid-template-rows: subgrid)': {
                        gridTemplateRows: { md: 'subgrid' },
                      },
                      gridTemplateAreas: {
                        xs: '"track month" "track info"',
                        md: '"info" "track" "month"',
                      },
                      columnGap: { xs: 1, md: 0 },
                      minWidth: 0,
                      minHeight: { xs: 72, md: 0 },
                      py: { md: 1.5 },
                      borderRadius: 2,
                      bgcolor: isCurrentMonth ? (theme) => alpha(theme.palette.primary.main, 0.10) : undefined,
                    }}
                  >
                    <Stack
                      direction={{ xs: 'row', md: 'column' }}
                      alignItems="center"
                      justifyContent={{ md: 'flex-end' }}
                      spacing={{ xs: 1, md: 0.75 }}
                      sx={{ gridArea: 'info', px: { md: 0.5 }, minWidth: 0, mb: { xs: 1.25, md: 0 } }}
                    >
                      <Avatar
                        aria-hidden="true"
                        sx={{
                          width: { xs: 32, md: 36 },
                          height: { xs: 32, md: 36 },
                          flexShrink: 0,
                          bgcolor: avatarColors[calendarMonth % avatarColors.length],
                          color: 'text.primary',
                          fontSize: '0.7rem',
                          fontWeight: 800,
                        }}
                      >
                        {names.length > 0 ? getInitials(names[0]) : monthEvents.length > 0
                          ? <CalendarMonthRoundedIcon fontSize="small" />
                          : <RemoveRoundedIcon fontSize="small" />}
                      </Avatar>

                      <Stack
                        spacing={0.25}
                        sx={{
                          minWidth: 0,
                          width: '100%',
                          overflowWrap: 'anywhere',
                          textAlign: { xs: 'left', md: 'center' },
                        }}
                      >
                        {names.length > 0 && <Typography variant="caption">{names.join(', ')}</Typography>}
                        {isFree && <Typography variant="caption">Frei</Typography>}
                        {monthEvents.map((event) => (
                          <Typography key={event.id} variant="caption" sx={{ fontWeight: 700 }}>
                            <time dateTime={event.date}>
                              {event.date.slice(8, 10)}.{event.date.slice(5, 7)}.
                            </time>
                            {' '}{event.title}
                          </Typography>
                        ))}
                      </Stack>
                    </Stack>

                    <Box
                      aria-hidden="true"
                      sx={{
                        gridArea: 'track',
                        position: 'relative',
                        display: 'grid',
                        placeItems: 'center',
                        ...(visibleSlots.length > 1 && {
                          '&::before': {
                            content: '""',
                            position: 'absolute',
                            left: { xs: '50%', md: isFirst ? '50%' : 0 },
                            right: { md: isLast ? '50%' : 0 },
                            top: { xs: isFirst ? '50%' : 0, md: '50%' },
                            bottom: { xs: isLast ? '50%' : 0, md: 'auto' },
                            width: { xs: 3, md: 'auto' },
                            height: { xs: 'auto', md: 3 },
                            transform: { xs: 'translateX(-50%)', md: 'translateY(-50%)' },
                            bgcolor: 'primary.main',
                          },
                        }),
                      }}
                    >
                      <Box sx={{
                        position: 'relative',
                        width: 16,
                        height: 16,
                        borderRadius: '50%',
                        border: '3px solid',
                        borderColor: 'background.paper',
                        bgcolor: 'primary.main',
                        boxShadow: isCurrentMonth
                          ? (theme) => `0 0 0 3px ${alpha(theme.palette.primary.main, 0.35)}`
                          : undefined,
                      }} />
                    </Box>

                    <Typography
                      variant="caption"
                      sx={{
                        gridArea: 'month',
                        alignSelf: { xs: 'end', md: 'start' },
                        mt: { xs: 1.25, md: 0.5 },
                        color: isCurrentMonth ? 'text.primary' : 'text.secondary',
                        fontWeight: isCurrentMonth ? 800 : { xs: 700, md: 400 },
                        textAlign: { md: 'center' },
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {isRange || showYears ? fullLabel : monthNames[calendarMonth]}
                    </Typography>
                  </Box>
                );
              })}
            </Box>
          </Box>
        )}
      </CardContent>
    </Card>
  );
}
