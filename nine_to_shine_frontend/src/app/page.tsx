'use client';

import { useEffect, useState } from 'react';
import { Box, Typography } from '@mui/material';
import dayjs from 'dayjs';
import 'dayjs/locale/de';

import Layout from '@/components/Layout';
import {
  apiRanking,
  apiOrganizerDuty,
  apiSeason,
  apiSeasonEvent,
  apiFinance,
} from '@/definitions/commands';
import type {
  GameDuesStatusDto,
  TopRankedDto,
  OrganizerDutyDto,
  SeasonEventDto,
} from '@/definitions/types';
import { useSnackbar } from 'notistack';
import DashboardSkeleton from '@/components/dashboard/DashboardSkeleton';
import DashboardTimeline from '@/components/dashboard/DashboardTimeline';
import { routes } from '@/common/routes';
import {
  DashboardLeaderCard,
  DashboardStatusCard,
  type DashboardStatusTone,
} from '@/components/dashboard/DashboardCards';

dayjs.locale('de');

export default function DashboardPage() {
  const [loading, setLoading] = useState(true);

  const [topPlayer, setTopPlayer] = useState<TopRankedDto | null>(null);
  const [duties, setDuties] = useState<OrganizerDutyDto[] | null>(null);
  const [events, setEvents] = useState<SeasonEventDto[] | null>(null);
  const [currentSeasonId, setCurrentSeasonId] = useState<number | null>(null);
  const [currentSeasonNumber, setCurrentSeasonNumber] = useState<number | null>(
    null
  );
  const [openDuesCount, setOpenDuesCount] = useState<number | null>(null);
  const [openDuesGameCount, setOpenDuesGameCount] = useState<number | null>(
    null
  );

  const { enqueueSnackbar } = useSnackbar();

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const seasons = await apiSeason.getAll();
        if (!active) return;

        const currentSeason = [...seasons].sort(
          (a, b) => b.seasonNumber - a.seasonNumber
        )[0];
        setCurrentSeasonId(currentSeason?.id ?? null);
        setCurrentSeasonNumber(currentSeason?.seasonNumber ?? null);

        const [topResult, dutiesResult, duesResult, eventsResult] = await Promise.allSettled([
          apiRanking.getTopRanked(currentSeason?.id),
          currentSeason ? apiOrganizerDuty.getAll() : Promise.resolve([] as OrganizerDutyDto[]),
          currentSeason
            ? apiFinance.getDuesStatus(currentSeason.id)
            : Promise.resolve([] as GameDuesStatusDto[]),
          currentSeason ? apiSeasonEvent.getAll(currentSeason.id) : Promise.resolve([] as SeasonEventDto[]),
        ]);
        if (!active) return;

        if (topResult.status === 'fulfilled') setTopPlayer(topResult.value);
        if (dutiesResult.status === 'fulfilled') setDuties(dutiesResult.value);
        if (eventsResult.status === 'fulfilled') setEvents(eventsResult.value);
        if (duesResult.status === 'fulfilled') {
          const unpaidGames = duesResult.value.filter((game) => game.unpaidMembers.length > 0);
          setOpenDuesCount(unpaidGames.reduce((total, game) => total + game.unpaidMembers.length, 0));
          setOpenDuesGameCount(unpaidGames.length);
        }
        if (topResult.status === 'rejected' || duesResult.status === 'rejected') {
          enqueueSnackbar('Fehler beim Laden des Dashboards', { variant: 'error' });
        }
      } catch {
        if (active) enqueueSnackbar('Fehler beim Laden des Dashboards', { variant: 'error' });
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [enqueueSnackbar]);

  if (loading) {
    return (
      <Layout>
        <DashboardSkeleton />
      </Layout>
    );
  }

  const hasOpenDues = openDuesCount !== null && openDuesCount > 0;
  const today = dayjs();
  const duesTone: DashboardStatusTone =
    openDuesCount === null ? 'neutral' : hasOpenDues ? 'warning' : 'success';

  return (
    <Layout>
      <Box sx={{ width: '100%', maxWidth: 1000, mx: 'auto' }}>
        <Typography
          component="h1"
          variant="overline"
          color="text.secondary"
          sx={{ display: 'block', mb: { xs: 1.5, sm: 2 } }}
        >
          {currentSeasonNumber !== null
            ? `Saison ${currentSeasonNumber} · ${today.year()}`
            : 'Saison –'}
        </Typography>

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: {
              xs: 'minmax(0, 1fr)',
              md: 'minmax(0, 5fr) minmax(0, 7fr)',
            },
            gap: { xs: 1.5, sm: 2, md: 2.5 },
            alignItems: 'stretch',
          }}
        >
          <DashboardLeaderCard
            label="Platz #1"
            name={topPlayer?.userDisplayName ?? null}
            points={topPlayer ? `${topPlayer.totalPoints} Punkte` : null}
            emptyText="Noch keine Punkte"
            href={routes.rankings}
          />

          <Box sx={{ minWidth: 0 }}>
            <DashboardStatusCard
              label="OFFENE SPIELBEITRÄGE"
              value={
                openDuesCount === null
                  ? 'Nicht verfügbar'
                  : hasOpenDues
                    ? `${openDuesCount} offen`
                    : 'Alles bezahlt'
              }
              detail={
                openDuesCount === null
                  ? 'Status konnte nicht geladen werden'
                  : hasOpenDues
                    ? `${openDuesGameCount} ${
                        openDuesGameCount === 1 ? 'Spiel' : 'Spiele'
                      } betroffen`
                    : 'Keine offenen Spielbeiträge'
              }
              href={routes.duesOverview}
              tone={duesTone}
            />
          </Box>
        </Box>

        <Box sx={{ mt: { xs: 1.5, sm: 2, md: 2.5 } }}>
          <DashboardTimeline
            duties={duties}
            events={events}
            seasonId={currentSeasonId}
            href={routes.organizeduties}
            today={today.toDate()}
          />
        </Box>
      </Box>
    </Layout>
  );
}
