using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NineToShineApi.Data;
using NineToShineApi.Models;
using Npgsql;

namespace NineToShineApi.Controllers;

[ApiController]
[Route("api/season/{seasonId:long}/events")]
[Authorize]
public class SeasonEventsController(AppDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<SeasonEventDto>>> GetAll(long seasonId, CancellationToken ct)
    {
        if (!await SeasonExists(seasonId, ct))
            return NotFound();

        return await EventsFor(seasonId)
            .AsNoTracking()
            .OrderBy(x => x.Date)
            .ThenBy(x => x.Id)
            .Select(x => new SeasonEventDto(x.Id, x.SeasonId, x.Title, x.Date))
            .ToListAsync(ct);
    }

    [HttpGet("{eventId:long}")]
    public async Task<ActionResult<SeasonEventDto>> GetById(long seasonId, long eventId, CancellationToken ct)
    {
        var item = await EventsFor(seasonId).AsNoTracking().FirstOrDefaultAsync(x => x.Id == eventId, ct);
        return item is null ? NotFound() : ToDto(item);
    }

    [HttpPost]
    public async Task<ActionResult<SeasonEventDto>> Create(long seasonId, SaveSeasonEventRequest body, CancellationToken ct)
    {
        if (!await SeasonExists(seasonId, ct))
            return NotFound();

        var item = new SeasonEvent { SeasonId = seasonId, Title = body.Title, Date = body.Date };
        db.SeasonEvents.Add(item);

        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.ForeignKeyViolation })
        {
            return NotFound();
        }

        return CreatedAtAction(nameof(GetById), new { seasonId, eventId = item.Id }, ToDto(item));
    }

    [HttpPut("{eventId:long}")]
    public async Task<ActionResult<SeasonEventDto>> Update(
        long seasonId, long eventId, SaveSeasonEventRequest body, CancellationToken ct)
    {
        var item = await EventsFor(seasonId).FirstOrDefaultAsync(x => x.Id == eventId, ct);
        if (item is null)
            return NotFound();

        item.Title = body.Title;
        item.Date = body.Date;

        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return NotFound();
        }

        return ToDto(item);
    }

    [HttpDelete("{eventId:long}")]
    public async Task<IActionResult> Delete(long seasonId, long eventId, CancellationToken ct)
    {
        var deleted = await EventsFor(seasonId).Where(x => x.Id == eventId).ExecuteDeleteAsync(ct);
        return deleted == 0 ? NotFound() : NoContent();
    }

    private IQueryable<SeasonEvent> EventsFor(long seasonId) => db.SeasonEvents.Where(x => x.SeasonId == seasonId);

    private Task<bool> SeasonExists(long seasonId, CancellationToken ct) => db.Season.AnyAsync(x => x.Id == seasonId, ct);

    private static SeasonEventDto ToDto(SeasonEvent item) => new(item.Id, item.SeasonId, item.Title, item.Date);
}

public record SeasonEventDto(long Id, long SeasonId, string Title, DateOnly Date);

public sealed class SaveSeasonEventRequest : IValidatableObject
{
    private readonly string _title = string.Empty;

    [Required, StringLength(200)]
    public string Title
    {
        get => _title;
        init => _title = value?.Trim() ?? string.Empty;
    }

    public required DateOnly Date { get; init; }

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (Title.Contains('\0'))
            yield return new ValidationResult("The title must not contain a null character.", [nameof(Title)]);
    }
}
