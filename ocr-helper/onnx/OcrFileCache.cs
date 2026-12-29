using OpenCvSharp;

// 仓库一张图常要读上百个小框，重复解码同一张 PNG 比识别标签本身还慢。
// 临时路径可以复用，必须比较文件内容。只保留最近一张分区识别的图，空闲后释放。
internal sealed class OcrFileCache : IDisposable
{
    private readonly object gate = new();
    private readonly Timer idle;
    private byte[]? encoded;
    private Mat? decoded;

    public OcrFileCache() => idle = new Timer(_ => Clear());

    public Mat Read(string file, bool cropped)
    {
        var bytes = File.ReadAllBytes(file);
        lock (gate)
        {
            if (!cropped || decoded == null || !bytes.AsSpan().SequenceEqual(encoded))
            {
                Clear();
                var image = Cv2.ImDecode(bytes, ImreadModes.Color | ImreadModes.IgnoreOrientation);
                if (!cropped || image.Empty() || bytes.Length > 32 * 1024 * 1024 ||
                    image.Total() > 16_777_216) return image;
                encoded = bytes;
                decoded = image;
            }
            idle.Change(5000, Timeout.Infinite);
            // 单独的 Mat 头持有像素引用，即使空闲计时器触发也不会释放正在推理的图。
            return new Mat(decoded, new Rect(0, 0, decoded.Width, decoded.Height));
        }
    }

    private void Clear()
    {
        lock (gate)
        {
            decoded?.Dispose();
            decoded = null;
            encoded = null;
        }
    }

    public void Dispose()
    {
        idle.Dispose();
        Clear();
    }
}
