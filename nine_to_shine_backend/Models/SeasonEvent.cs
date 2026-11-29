namespace NineToShineApi.Models;

public class SeasonEvent
{
    public long Id { get; set; }
    public long SeasonId { get; set; }
    public string Title { get; set; } = string.Empty;
    public DateOnly Date { get; set; }
}
