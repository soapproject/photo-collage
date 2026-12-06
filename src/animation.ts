/**
 * 動圖解碼:用 WebCodecs ImageDecoder(WebView2 / Chromium 內建)拆幀,不靠第三方套件。
 * GIF、動態 WebP、APNG 都走這裡;單幀圖回傳 null。
 */

function canDecode(type: string): boolean {
  return typeof ImageDecoder !== 'undefined' && !!type;
}

async function openDecoder(blob: Blob): Promise<ImageDecoder | null> {
  if (!canDecode(blob.type)) return null;
  if (!(await ImageDecoder.isTypeSupported(blob.type))) return null;
  const decoder = new ImageDecoder({ data: await blob.arrayBuffer(), type: blob.type });
  await decoder.tracks.ready;
  await decoder.completed; // frameCount 在完整讀完前可能不準
  return decoder;
}

/** 讀出每幀時長;不是多幀動圖就回 null */
export async function probeAnimation(file: Blob): Promise<{ frameDurations: number[] } | null> {
  let decoder: ImageDecoder | null = null;
  try {
    decoder = await openDecoder(file);
    const track = decoder?.tracks.selectedTrack;
    if (!decoder || !track || !track.animated || track.frameCount < 2) return null;
    const frameDurations: number[] = [];
    for (let i = 0; i < track.frameCount; i++) {
      const { image } = await decoder.decode({ frameIndex: i });
      frameDurations.push((image.duration ?? 0) / 1000); // µs → ms
      image.close();
    }
    return { frameDurations };
  } catch (err) {
    console.warn('probeAnimation failed, treating as still image', err);
    return null;
  } finally {
    decoder?.close();
  }
}

/**
 * 匯出時按需取幀。匯出時間軸是遞增的,所以只快取最近一幀;
 * 呼叫端拿到的 VideoFrame 由 reader 管理,不要自行 close。
 */
export class FrameReader {
  private cache: { index: number; frame: VideoFrame } | null = null;
  private decoder: ImageDecoder;
  private constructor(decoder: ImageDecoder) {
    this.decoder = decoder;
  }

  static async open(src: string): Promise<FrameReader> {
    const blob = await (await fetch(src)).blob();
    const decoder = await openDecoder(blob);
    if (!decoder) throw new Error('無法解碼動圖');
    return new FrameReader(decoder);
  }

  async frame(index: number): Promise<VideoFrame> {
    if (this.cache?.index === index) return this.cache.frame;
    const { image } = await this.decoder.decode({ frameIndex: index });
    this.cache?.frame.close();
    this.cache = { index, frame: image };
    return image;
  }

  close(): void {
    this.cache?.frame.close();
    this.cache = null;
    this.decoder.close();
  }
}
