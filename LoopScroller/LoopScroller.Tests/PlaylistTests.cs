using LoopScroller.Scrolling;

internal static class PlaylistTests
{
    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }

    public static void DragMath()
    {
        Check(PlaylistDragMath.TargetIndex(1, 0, 4) == 0 && PlaylistDragMath.TargetIndex(1, 4, 4) == 3,
            "Moving to the first and last gaps uses the correct final index");
        Check(PlaylistDragMath.TargetIndex(1, 1, 4) == 1 && PlaylistDragMath.TargetIndex(1, 2, 4) == 1,
            "Both gaps adjacent to the source are no-ops");
        Check(PlaylistDragMath.EdgeVelocity(0, 300) < 0 && PlaylistDragMath.EdgeVelocity(150, 300) == 0 &&
            PlaylistDragMath.EdgeVelocity(300, 300) > 0, "Dragging to either edge scrolls in that direction");
    }
}
