using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Data;

namespace LoopScroller.Scrolling;

public sealed class SpeedSlider : Slider
{
    public const double MinimumSpeed = 1;
    public const double MaximumSpeed = 100;
    private const double LowSpeedLimit = 10;
    private const double LowSpeedStretch = 3;
    private const double LowSpeedEndPosition = MinimumSpeed + (LowSpeedLimit - MinimumSpeed) * LowSpeedStretch;

    public override void OnApplyTemplate()
    {
        base.OnApplyTemplate();
        if (GetTemplateChild("PART_Track") is PlaybackSliderTrack track)
        {
            // Only the track uses positions. The slider and its automation peer expose the actual speed.
            track.SetBinding(Track.ValueProperty, new Binding(nameof(Value))
            {
                Source = this,
                Mode = BindingMode.OneWay,
                Converter = PositionConverter.Instance
            });
        }
    }

    internal static double SpeedFromPosition(double position)
    {
        position = Math.Clamp(position, MinimumSpeed, MaximumSpeed);
        return position <= LowSpeedEndPosition
            ? MinimumSpeed + (position - MinimumSpeed) / LowSpeedStretch
            : LowSpeedLimit + (position - LowSpeedEndPosition) * (MaximumSpeed - LowSpeedLimit) / (MaximumSpeed - LowSpeedEndPosition);
    }

    private sealed class PositionConverter : IValueConverter
    {
        public static PositionConverter Instance { get; } = new();

        public object Convert(object value, Type targetType, object parameter, CultureInfo culture)
        {
            double speed = (double)value;
            return speed <= LowSpeedLimit
                ? MinimumSpeed + (speed - MinimumSpeed) * LowSpeedStretch
                : LowSpeedEndPosition + (speed - LowSpeedLimit) * (MaximumSpeed - LowSpeedEndPosition) / (MaximumSpeed - LowSpeedLimit);
        }

        public object ConvertBack(object value, Type targetType, object parameter, CultureInfo culture) => Binding.DoNothing;
    }
}

public sealed class PlaybackSliderTrack : Track
{
    public override double ValueFromPoint(Point point)
    {
        if (TemplatedParent is not SpeedSlider || Thumb is null) return base.ValueFromPoint(point);

        Point center = Thumb.TranslatePoint(new Point(Thumb.ActualWidth / 2, Thumb.ActualHeight / 2), this);
        double distance = base.ValueFromDistance(point.X - center.X, point.Y - center.Y);
        return SpeedSlider.SpeedFromPosition(Value + distance);
    }

    public override double ValueFromDistance(double horizontal, double vertical)
    {
        double distance = base.ValueFromDistance(horizontal, vertical);
        return TemplatedParent is SpeedSlider slider
            ? SpeedSlider.SpeedFromPosition(Value + distance) - slider.Value
            : distance;
    }
}
