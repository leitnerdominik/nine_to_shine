using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using NineToShineApi.Controllers;
using NineToShineApi.Models;
using NineToShineApi.Tests.Support;

namespace NineToShineApi.Tests;

public sealed class SeasonEventsControllerTests(PostgresFixture postgres) : IntegrationTestBase(postgres)
{
    [Fact]
    public async Task Events_are_sorted_and_can_only_be_managed_in_their_own_season()
    {
        var season = TestSeason(8);
        var otherSeason = TestSeason(9);
        await SeedAsync(season, otherSeason);
        var path = EventsPath(season.Id);

        var createResponse = await Client.PostAsJsonAsync(path, new { title = "  Sommerfest  ", date = "2027-06-21" });
        createResponse.StatusCode.Should().Be(HttpStatusCode.Created);
        var created = (await createResponse.Content.ReadFromJsonAsync<SeasonEventDto>())!;
        created.Should().Be(new SeasonEventDto(created.Id, season.Id, "Sommerfest", new DateOnly(2027, 6, 21)));
        var individualPath = createResponse.Headers.Location!;
        var item = await Client.GetFromJsonAsync<JsonElement>(individualPath);
        item.GetProperty("date").GetString().Should().Be("2027-06-21");

        (await Client.PostAsJsonAsync(path, new { title = "Treffen", date = "2027-06-21" }))
            .StatusCode.Should().Be(HttpStatusCode.Created);
        (await Client.PostAsJsonAsync(path, new { title = "Frühstück", date = "2027-05-01" }))
            .StatusCode.Should().Be(HttpStatusCode.Created);
        var events = await Client.GetFromJsonAsync<SeasonEventDto[]>(path);
        events!.Select(x => x.Title).Should().Equal("Frühstück", "Sommerfest", "Treffen");

        var otherPath = EventsPath(otherSeason.Id);
        (await Client.GetFromJsonAsync<SeasonEventDto[]>(otherPath)).Should().BeEmpty();
        var wrongItemPath = $"{otherPath}/{created.Id}";
        var update = new { title = "  Ausflug  ", date = "2027-07-01" };
        (await Client.GetAsync(wrongItemPath)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await Client.PutAsJsonAsync(wrongItemPath, update)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await Client.DeleteAsync(wrongItemPath)).StatusCode.Should().Be(HttpStatusCode.NotFound);

        var updateResponse = await Client.PutAsJsonAsync(individualPath, update);
        updateResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var updated = await Client.GetFromJsonAsync<SeasonEventDto>(individualPath);
        updated.Should().Be(new SeasonEventDto(created.Id, season.Id, "Ausflug", new DateOnly(2027, 7, 1)));

        var blocked = await Client.DeleteAsync($"/api/season/{season.Id}");
        blocked.StatusCode.Should().Be(HttpStatusCode.Conflict);
        var conflict = await blocked.Content.ReadFromJsonAsync<JsonElement>();
        conflict.GetProperty("dependencies")[0].GetString().Should().Be("events");

        (await Client.DeleteAsync(individualPath)).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await Client.GetAsync(individualPath)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await Client.DeleteAsync(individualPath)).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task All_event_endpoints_require_authentication_and_missing_seasons_return_not_found()
    {
        var season = TestSeason();
        await SeedAsync(season);
        var path = EventsPath(season.Id);
        var body = new { title = "Meeting", date = "2027-01-01" };

        using var anonymous = Factory.CreateClient();
        (await anonymous.GetAsync(path)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await anonymous.GetAsync($"{path}/1")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await anonymous.PostAsJsonAsync(path, body)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await anonymous.PutAsJsonAsync($"{path}/1", body)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await anonymous.DeleteAsync($"{path}/1")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        var missing = EventsPath(season.Id + 999);
        (await Client.GetAsync(missing)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await Client.PostAsJsonAsync(missing, body)).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Theory]
    [InlineData("  ", "2027-02-01")]
    [InlineData(null, "2027-02-01")]
    [InlineData("Ausflug", "2027-02-29")]
    [InlineData("Ausflug", "2027-02-01T00:00:00Z")]
    [InlineData("Ausflug", null)]
    public async Task Invalid_titles_and_dates_are_rejected(string? title, string? date)
    {
        var season = TestSeason();
        await SeedAsync(season);
        var response = await Client.PostAsJsonAsync(EventsPath(season.Id), new { title, date });
        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Title_length_is_measured_after_trimming_and_the_date_is_required()
    {
        var season = TestSeason();
        await SeedAsync(season);
        var path = EventsPath(season.Id);
        var title = new string('a', 200);

        (await Client.PostAsJsonAsync(path, new { title = $"  {title}  ", date = "2027-02-01" }))
            .StatusCode.Should().Be(HttpStatusCode.Created);
        (await Client.PostAsJsonAsync(path, new { title = title + "a", date = "2027-02-01" }))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await Client.PostAsJsonAsync(path, new { title })).StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task A_null_character_in_a_title_returns_a_validation_error_without_saving()
    {
        var season = TestSeason();
        await SeedAsync(season);
        var path = EventsPath(season.Id);
        var invalid = new { title = "Sommer\0fest", date = "2027-07-01" };

        var invalidCreate = await Client.PostAsJsonAsync(path, invalid);
        invalidCreate.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var createProblem = await invalidCreate.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        createProblem!.Errors.Should().ContainKey(nameof(SaveSeasonEventRequest.Title));

        var created = await Client.PostAsJsonAsync(path, new { title = "Sommerfest", date = "2027-06-21" });
        created.StatusCode.Should().Be(HttpStatusCode.Created);
        var invalidUpdate = await Client.PutAsJsonAsync(created.Headers.Location!, invalid);
        invalidUpdate.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var updateProblem = await invalidUpdate.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        updateProblem!.Errors.Should().ContainKey(nameof(SaveSeasonEventRequest.Title));

        var events = await Client.GetFromJsonAsync<SeasonEventDto[]>(path);
        events.Should().ContainSingle().Which.Should().Match<SeasonEventDto>(
            item => item.Title == "Sommerfest" && item.Date == new DateOnly(2027, 6, 21));
    }

    [Fact]
    public async Task Migration_adds_events_and_preserves_existing_seasons_and_organizer_duties()
    {
        await Factory.ResetDatabaseAsync("20260912170000_EnforceGameFinanceSeasonConsistency");
        var season = TestSeason(9);
        var organizer = TestUser();
        await SeedAsync(season, organizer);
        await SeedAsync(new OrganizerDuty
        {
            DutyDate = new DateTime(2026, 5, 1),
            SeasonId = season.Id,
            UserId = organizer.Id
        });

        await WithDbContextAsync(async db =>
        {
            await db.GetService<IMigrator>().MigrateAsync();
            (await db.Season.AsNoTracking().SingleAsync()).SeasonNumber.Should().Be(9);
            var duty = await db.OrganizerDuties.AsNoTracking().SingleAsync();
            duty.SeasonId.Should().Be(season.Id);
            duty.UserId.Should().Be(organizer.Id);
            duty.DutyDate.Should().Be(new DateTime(2026, 5, 1));
            (await db.SeasonEvents.CountAsync()).Should().Be(0);
            return true;
        });

        (await Client.PostAsJsonAsync(EventsPath(season.Id), new { title = "Treffen", date = "2026-07-01" }))
            .StatusCode.Should().Be(HttpStatusCode.Created);
    }

    private static string EventsPath(long seasonId) => $"/api/season/{seasonId}/events";
}
