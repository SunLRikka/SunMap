using OpenCvSharp;

internal static class ItemTooltip
{
    // 边缘物品的提示框可向左或向下移动。先找实心黑底，避免把旁边的红球、金鸡等格名送进匹配。
    internal static Mat? Find(Mat image, ref int x, ref int y)
    {
        using var mask = new Mat();
        Cv2.InRange(image, Scalar.All(0), Scalar.All(10), mask);
        Cv2.FindContours(mask, out Point[][] contours, out _, RetrievalModes.External, ContourApproximationModes.ApproxSimple);
        Rect best = default;
        double score = 0;
        foreach (var contour in contours)
        {
            var r = Cv2.BoundingRect(contour);
            if (r.Height < 22 || r.Height > image.Height * .8 || r.Width < r.Height || r.Width < 44) continue;
            if (Cv2.ContourArea(contour) < .91 * r.Width * r.Height) continue;
            using var part = new Mat(mask, r);
            var density = (double)Cv2.CountNonZero(part) / (r.Width * r.Height);
            if (density < .60 || density > .99) continue;
            if (r.Width * density <= score) continue;
            score = r.Width * density;
            best = r;
        }
        if (score == 0) return null;
        x += best.X;
        y += best.Y;
        return new Mat(image, best);
    }
}
