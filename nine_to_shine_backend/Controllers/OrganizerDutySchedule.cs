using System.Data;
using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NineToShineApi.Models;

namespace NineToShineApi.Controllers;

public partial class OrganizerDutyController
{
    [HttpPost("generate/preview")]
    public async Task<ActionResult<OrganizerSchedulePreview>> PreviewSchedule(
        [FromBody] GenerateOrganizerDutiesRequest body, CancellationToken ct)
    {
        var months = GetTargetMonths(body);
        if (months is null)
            return BadRequest(new { error = "Select a valid start month and 1 to 36 months." });

        await using var transaction = await _db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        var (preview, error) = await BuildSchedulePreview(body, months, ct);
        await transaction.CommitAsync(ct);
        return preview is null ? BadRequest(new { error }) : Ok(preview);
    }

    private async Task<ActionResult<GenerateOrganizerDutiesResponse>> ConfirmSchedule(
        GenerateOrganizerDutiesRequest body, DateTime[] months, CancellationToken ct)
    {
        var (preview, _) = await BuildSchedulePreview(body, months, ct);
        if (preview is null || preview.Version != body.DraftVersion)
            return DraftConflict();

        var entries = preview.Months
            .Zip(months)
            .Where(pair => pair.First.Proposed is not null)
            .Select(pair => new OrganizerDuty
            {
                SeasonId = body.SeasonId,
                DutyDate = pair.Second,
                UserId = pair.First.Proposed!.UserId,
                IsSkipped = pair.First.Proposed.IsSkipped,
                IsManualOverride = true
            })
            .ToArray();

        if (entries.Length > 0)
        {
            _db.OrganizerDuties.AddRange(entries);
            await _db.SaveChangesAsync(ct);
        }

        var duties = await BuildOrganizerDutyDtosAsync(SeasonDuties(body.SeasonId), ct);
        return Ok(new GenerateOrganizerDutiesResponse(entries.Length, months.Length - entries.Length, duties));
    }

    private async Task<(OrganizerSchedulePreview? Preview, string? Error)> BuildSchedulePreview(
        GenerateOrganizerDutiesRequest body, DateTime[] months, CancellationToken ct)
    {
        var season = await _db.Season.AsNoTracking().SingleOrDefaultAsync(s => s.Id == body.SeasonId, ct);
        if (season is null)
            return (null, "season_id not found.");

        var duties = await SeasonDuties(body.SeasonId).Include(d => d.User).Include(d => d.Season)
            .OrderBy(d => d.DutyDate).ThenBy(d => d.Id).ToListAsync(ct);
        var occupiedMonths = duties.Select(d => MonthKey(d.DutyDate)).ToHashSet();
        var newMonths = months.Where(month => !occupiedMonths.Contains(MonthKey(month))).ToArray();
        var newMonthKeys = newMonths.Select(MonthKey).ToHashSet();

        var rotation = await _db.OrganizerRotationMembers.AsNoTracking()
            .Where(member => member.SeasonId == body.SeasonId)
            .OrderBy(member => member.SortOrder)
            .Select(member => member.User)
            .ToArrayAsync(ct);
        var members = rotation;
        if (rotation.Length == 0 && newMonths.Length > 0)
        {
            var activeMembers = await _db.Users.AsNoTracking().Where(user => user.IsActive).ToArrayAsync(ct);
            members = activeMembers.OrderBy(user => user.DisplayName, StringComparer.OrdinalIgnoreCase)
                .ThenBy(user => user.Id).ToArray();
            if (members.Length == 0)
                return (null, "Keine aktiven Mitglieder verfügbar. Aktiviere mindestens ein Mitglied, um Termine zu erstellen.");
        }

        var memberLookup = members.ToDictionary(user => user.Id);
        var skipped = new HashSet<string>();
        foreach (var month in body.SkippedMonths ?? [])
        {
            if (!newMonthKeys.Contains(month) || !skipped.Add(month))
                return (null, "Skipped months must be unique and refer to new months in the selected range.");
        }

        var overrides = new Dictionary<string, User>();
        foreach (var edit in body.Overrides ?? [])
        {
            if (edit?.Month is not { } month || !newMonthKeys.Contains(month) ||
                !memberLookup.TryGetValue(edit.UserId, out var user) || !overrides.TryAdd(month, user))
                return (null, "Assignment overrides must refer to a new month and an eligible member.");
        }

        var timeline = duties.Select(duty => (Date: duty.DutyDate, Duty: (OrganizerDuty?)duty))
            .Concat(newMonths.Select(month => (Date: month, Duty: (OrganizerDuty?)null)))
            .OrderBy(entry => entry.Date).ThenBy(entry => entry.Duty?.Id).ToArray();
        var existingByMonth = new Dictionary<string, List<OrganizerDutyDto>>();
        var proposals = new Dictionary<string, ProposedOrganizerDuty>();
        var changes = new List<OrganizerAssignmentChange>();
        // Track the original and projected turns separately to report shifts in existing assignments.
        var existingIndex = 0;
        var projectedIndex = 0;

        foreach (var (date, duty) in timeline)
        {
            var month = MonthKey(date);
            if (duty is not null)
            {
                var current = EffectiveOrganizer(duty, rotation, existingIndex);
                var projected = EffectiveOrganizer(duty, rotation, projectedIndex);
                if (current?.Id != projected?.Id)
                    changes.Add(new(duty.Id, duty.DutyDate, current!.DisplayName, projected!.DisplayName));

                if (!existingByMonth.TryGetValue(month, out var existing))
                    existingByMonth.Add(month, existing = []);
                existing.Add(ToDutyDto(duty, projected));

                if (!duty.IsSkipped)
                {
                    existingIndex++;
                    projectedIndex++;
                }
            }
            else
            {
                var user = overrides.GetValueOrDefault(month) ?? members[projectedIndex % members.Length];
                var isSkipped = skipped.Contains(month);
                proposals.Add(month, new(user.Id, user.DisplayName, isSkipped));
                if (!isSkipped)
                    projectedIndex++;
            }
        }

        var rows = months.Select(MonthKey).Select(month => new OrganizerScheduleMonth(
            month, existingByMonth.GetValueOrDefault(month) ?? [], proposals.GetValueOrDefault(month))).ToArray();
        var assignmentSource = rotation.Length > 0 ? "rotation" : members.Length > 0 ? "activeMembers" : "none";
        // Bind confirmation to the roster, saved duties and normalized edits used in this preview.
        var snapshot = new
        {
            season.Id,
            season.SeasonNumber,
            assignmentSource,
            Members = members.Select(m => new { m.Id, m.DisplayName }),
            Duties = duties.Select(d => new { d.Id, d.DutyDate, d.UserId, d.User.DisplayName, d.IsSkipped, d.IsManualOverride }),
            Skips = skipped.Order(StringComparer.Ordinal),
            Overrides = overrides.OrderBy(edit => edit.Key, StringComparer.Ordinal).Select(edit => new { Month = edit.Key, edit.Value.Id }),
            Rows = rows,
            Changes = changes
        };
        var version = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(snapshot)));
        return (new(version, assignmentSource, rows, changes), null);
    }

    private IQueryable<OrganizerDuty> SeasonDuties(long seasonId) =>
        _db.OrganizerDuties.AsNoTracking().Where(duty => duty.SeasonId == seasonId);

    private static DateTime[]? GetTargetMonths(GenerateOrganizerDutiesRequest body)
    {
        var start = body.StartMonth;
        if (start == default || body.MonthCount is < 1 or > 36 ||
            (9999 - start.Year) * 12 + (12 - start.Month) < body.MonthCount - 1)
            return null;

        var month = new DateTime(start.Year, start.Month, 1);
        return Enumerable.Range(0, body.MonthCount).Select(month.AddMonths).ToArray();
    }

    private static string MonthKey(DateTime date) => date.ToString("yyyy-MM", CultureInfo.InvariantCulture);

    private static User? EffectiveOrganizer(OrganizerDuty duty, IReadOnlyList<User> rotation, int index)
    {
        if (duty.IsSkipped)
            return null;
        return duty.IsManualOverride || rotation.Count == 0 ? duty.User : rotation[index % rotation.Count];
    }

    private static OrganizerDutyDto ToDutyDto(OrganizerDuty duty, User? user) => new(
        duty.Id, duty.DutyDate, user?.Id, user?.DisplayName, duty.SeasonId, duty.Season.SeasonNumber,
        duty.IsSkipped, duty.IsManualOverride);

    private ConflictObjectResult DraftConflict() =>
        Conflict(new { error = "Die Termine oder Mitglieder haben sich geändert. Erstelle eine neue Vorschau." });
}

public record OrganizerAssignmentOverride(string Month, long UserId);
public record ProposedOrganizerDuty(long UserId, string UserDisplayName, bool IsSkipped);
public record OrganizerScheduleMonth(string Month, IReadOnlyList<OrganizerDutyDto> ExistingDuties, ProposedOrganizerDuty? Proposed);
public record OrganizerAssignmentChange(long Id, DateTime DutyDate, string PreviousOrganizer, string ProjectedOrganizer);
public record OrganizerSchedulePreview(string Version, string AssignmentSource, IReadOnlyList<OrganizerScheduleMonth> Months,
    IReadOnlyList<OrganizerAssignmentChange> AssignmentChanges);
