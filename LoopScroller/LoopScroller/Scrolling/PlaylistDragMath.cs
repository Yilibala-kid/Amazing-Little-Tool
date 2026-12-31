namespace LoopScroller.Scrolling;

internal static class PlaylistDragMath
{
    // Slots are the gaps before, between and after rows; remove the source first.
    internal static int TargetIndex(int source, int slot, int count) =>
        source < 0 || source >= count || slot < 0 || slot > count ? -1 : slot > source ? slot - 1 : slot;

    internal static double EdgeVelocity(double y, double height)
    {
        if (height <= 0 || y < 0 || y > height) return 0;
        double band = Math.Min(40, height / 3);
        if (y < band) return -600 * Math.Pow(1 - y / band, 2);
        if (y > height - band) return 600 * Math.Pow(1 - (height - y) / band, 2);
        return 0;
    }
}
