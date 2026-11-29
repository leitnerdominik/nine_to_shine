using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using NineToShineApi.Controllers;
using NineToShineApi.Data;
using NineToShineApi.Models;
using NineToShineApi.Tests.Support;

namespace NineToShineApi.Tests;

public sealed class OrganizerScheduleTests(PostgresFixture postgres) : IntegrationTestBase(postgres)
{
    private const string GeneratePath = "/api/OrganizerDuty/generate";

    [Fact]
    public async Task Preview_uses_active_members_and_confirmation_saves_the_edited_schedule()
    {
        var season = TestSeason();
        var anna = TestUser("Anna", "anna@example.test");
        var ben = TestUser("Ben", "ben@example.test");
        var clara = TestUser("Clara", "clara@example.test");
        var inactive = TestUser("Aaron", "aaron@example.test");
        inactive.IsActive = false;
        await SeedAsync(season, clara, ben, inactive, anna);

        var request = Request(season, 4);
        var original = await Preview(request);
        original.AssignmentSource.Should().Be("activeMembers");
        original.Months.Select(row => row.Proposed!.UserId).Should().Equal(anna.Id, ben.Id, clara.Id, anna.Id);
        (await WithDbContextAsync(db => db.OrganizerDuties.CountAsync())).Should().Be(0);

        request.SkippedMonths = ["2026-02"];
        var skipped = await Preview(request);
        skipped.Months[1].Proposed!.IsSkipped.Should().BeTrue();
        skipped.Months[2].Proposed!.UserId.Should().Be(ben.Id);
        skipped.Months[3].Proposed!.UserId.Should().Be(clara.Id);

        request.Overrides = [new("2026-01", ben.Id), new("2026-03", anna.Id)];
        var swapped = await Preview(request);
        swapped.Months.Select(row => row.Proposed!.UserId).Should().Equal(ben.Id, ben.Id, anna.Id, clara.Id);
        request.SkippedMonths = [];
        var restored = await Preview(request);
        restored.Months[1].Proposed!.IsSkipped.Should().BeFalse();
        restored.Months[0].Proposed!.UserId.Should().Be(ben.Id);
        restored.Months[2].Proposed!.UserId.Should().Be(anna.Id);

        request.SkippedMonths = ["2026-02"];
        request.DraftVersion = swapped.Version;
        var response = await Client.PostAsJsonAsync(GeneratePath, request);
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var result = (await response.Content.ReadFromJsonAsync<GenerateOrganizerDutiesResponse>())!;
        result.CreatedCount.Should().Be(4);
        result.Duties.Select(d => d.UserId).Should().Equal(ben.Id, null, anna.Id, clara.Id);
        result.Duties.Should().OnlyContain(d => d.IsManualOverride);
        (await WithDbContextAsync(db => db.OrganizerRotationMembers.CountAsync())).Should().Be(0);

        var savedSkipped = result.Duties[1];
        var rotation = await Client.PutAsJsonAsync($"/api/OrganizerDuty/rotation/{season.Id}",
            new { userIds = new[] { clara.Id, anna.Id, ben.Id } });
        rotation.StatusCode.Should().Be(HttpStatusCode.OK);
        var unskip = await Client.PatchAsJsonAsync($"/api/OrganizerDuty/{savedSkipped.Id}/skip", new { isSkipped = false });
        unskip.StatusCode.Should().Be(HttpStatusCode.OK);
        var duties = await Client.GetFromJsonAsync<OrganizerDutyDto[]>("/api/OrganizerDuty");
        duties!.Select(d => d.UserId).Should().Equal(ben.Id, ben.Id, anna.Id, clara.Id);
    }

    [Fact]
    public async Task Preview_shows_existing_entries_and_projects_assignment_shifts_outside_the_range()
    {
        var season = TestSeason();
        var anna = TestUser("Anna", "anna@example.test");
        var ben = TestUser("Ben", "ben@example.test");
        await SeedAsync(season, anna, ben);
        var feb = new OrganizerDuty { SeasonId = season.Id, UserId = anna.Id, DutyDate = new DateTime(2026, 2, 17) };
        var mar = new OrganizerDuty { SeasonId = season.Id, UserId = anna.Id, DutyDate = new DateTime(2026, 3, 1) };
        await SeedAsync(
            new OrganizerRotationMember { SeasonId = season.Id, UserId = anna.Id, SortOrder = 1 },
            new OrganizerRotationMember { SeasonId = season.Id, UserId = ben.Id, SortOrder = 2 },
            feb, mar);

        var request = Request(season, 2);
        var preview = await Preview(request);
        preview.AssignmentSource.Should().Be("rotation");
        preview.Months[0].Proposed!.UserId.Should().Be(anna.Id);
        preview.Months[1].Proposed.Should().BeNull();
        preview.Months[1].ExistingDuties.Should().ContainSingle().Which.UserId.Should().Be(ben.Id);
        preview.AssignmentChanges.Select(change => change.Id).Should().Equal(feb.Id, mar.Id);
        preview.AssignmentChanges[1].ProjectedOrganizer.Should().Be("Anna");

        request.SkippedMonths = ["2026-02"];
        var invalidSkip = await Client.PostAsJsonAsync($"{GeneratePath}/preview", request);
        invalidSkip.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        request.SkippedMonths = null;
        request.DraftVersion = preview.Version;
        var response = await Client.PostAsJsonAsync(GeneratePath, request);
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var result = (await response.Content.ReadFromJsonAsync<GenerateOrganizerDutiesResponse>())!;
        result.CreatedCount.Should().Be(1);
        result.ExistingCount.Should().Be(1);
        result.Duties.Select(d => d.UserId).Should().Equal(anna.Id, ben.Id, anna.Id);
        var existing = await WithDbContextAsync(db => db.OrganizerDuties.SingleAsync(d => d.Id == feb.Id));
        existing.UserId.Should().Be(anna.Id);
        existing.IsSkipped.Should().BeFalse();
        existing.IsManualOverride.Should().BeFalse();
    }

    [Fact]
    public async Task Confirmation_rejects_a_draft_when_the_rotation_changed()
    {
        var season = TestSeason();
        var anna = TestUser("Anna", "anna@example.test");
        await SeedAsync(season, anna);

        var request = Request(season, 2);
        request.DraftVersion = (await Preview(request)).Version;
        var update = await Client.PutAsJsonAsync($"/api/OrganizerDuty/rotation/{season.Id}", new { userIds = new[] { anna.Id } });
        update.StatusCode.Should().Be(HttpStatusCode.OK);

        var stale = await Client.PostAsJsonAsync(GeneratePath, request);
        stale.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await WithDbContextAsync(db => db.OrganizerDuties.CountAsync())).Should().Be(0);
    }

    [Fact]
    public async Task Concurrent_confirmation_saves_the_approved_months_once()
    {
        var season = TestSeason();
        await SeedAsync(season, TestUser());
        var request = Request(season, 4);
        request.DraftVersion = (await Preview(request)).Version;

        var saveBarrier = new ConcurrentSaveBarrier();
        using var factory = Factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.AddDbContext<AppDbContext>(options => options.AddInterceptors(saveBarrier))));
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(TestAuthHandler.UserIdHeader, "test-user");

        Task<HttpResponseMessage>[] confirmations =
        [
            client.PostAsJsonAsync(GeneratePath, request),
            client.PostAsJsonAsync(GeneratePath, request)
        ];
        await Task.WhenAny(confirmations);
        saveBarrier.ReleaseSecondSave();
        var responses = await Task.WhenAll(confirmations);

        responses.Select(response => response.StatusCode).Should().BeEquivalentTo(new[] { HttpStatusCode.OK, HttpStatusCode.Conflict });
        var months = await WithDbContextAsync(db => db.OrganizerDuties.OrderBy(d => d.DutyDate)
            .Select(d => d.DutyDate.Month).ToListAsync());
        months.Should().Equal(1, 2, 3, 4);
    }

    private sealed class ConcurrentSaveBarrier : SaveChangesInterceptor
    {
        private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(10);
        private readonly TaskCompletionSource _bothSaving = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly TaskCompletionSource _firstCompleted = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _saveCount;

        public void ReleaseSecondSave() => _firstCompleted.SetResult();

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData,
            InterceptionResult<int> result,
            CancellationToken cancellationToken = default)
        {
            if (Interlocked.Increment(ref _saveCount) == 1)
            {
                await _bothSaving.Task.WaitAsync(Timeout, cancellationToken);
            }
            else
            {
                // Both drafts have been validated. Wait for the winner to commit before the second write.
                _bothSaving.SetResult();
                await _firstCompleted.Task.WaitAsync(Timeout, cancellationToken);
            }

            return result;
        }
    }

    [Fact]
    public async Task Preview_requires_a_member_only_if_there_are_new_months()
    {
        var season = TestSeason();
        var inactive = TestUser();
        inactive.IsActive = false;
        await SeedAsync(season, inactive);
        await SeedAsync(new OrganizerDuty { SeasonId = season.Id, UserId = inactive.Id, DutyDate = new DateTime(2026, 1, 8) });

        var noNewMonths = await Preview(Request(season, 1));
        noNewMonths.Months.Should().ContainSingle().Which.Proposed.Should().BeNull();
        var noMembers = await Client.PostAsJsonAsync($"{GeneratePath}/preview", Request(season, 2));
        noMembers.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    private async Task<OrganizerSchedulePreview> Preview(GenerateOrganizerDutiesRequest request)
    {
        var response = await Client.PostAsJsonAsync($"{GeneratePath}/preview", request);
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<OrganizerSchedulePreview>())!;
    }

    private static GenerateOrganizerDutiesRequest Request(Season season, int monthCount) => new()
    {
        SeasonId = season.Id,
        StartMonth = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc),
        MonthCount = monthCount
    };
}
