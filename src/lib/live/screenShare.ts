export class TabCapture {
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private timer: number | null = null;

  async start(opts: {
    fps?: number;
    onFrame: (jpegBase64: string) => void;
    onEnded: () => void;
  }): Promise<MediaStream> {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      throw new Error('Tab sharing is not supported on this device/browser. Use Text mode or paste a screenshot.');
    }

    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        frameRate: { ideal: 2, max: 5 },
      },
      audio: false,
    });
    this.stream = stream;

    const videoTrack = stream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.onended = () => {
        this.stop();
        opts.onEnded();
      };
    }

    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();
    this.video = video;

    const canvas = document.createElement('canvas');
    this.canvas = canvas;

    const intervalMs = Math.round(1000 / (opts.fps ?? 1));
    this.timer = window.setInterval(() => {
      if (!this.video || !this.canvas) return;
      const vw = this.video.videoWidth;
      const vh = this.video.videoHeight;
      if (!vw || !vh) return;

      const maxWidth = 1024;
      const scale = vw > maxWidth ? maxWidth / vw : 1;
      const cw = Math.round(vw * scale);
      const ch = Math.round(vh * scale);

      if (this.canvas.width !== cw || this.canvas.height !== ch) {
        this.canvas.width = cw;
        this.canvas.height = ch;
      }

      const ctx = this.canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(this.video, 0, 0, cw, ch);
      const dataUrl = this.canvas.toDataURL('image/jpeg', 0.72);
      const base64 = dataUrl.split(',')[1];
      if (base64) {
        opts.onFrame(base64);
      }
    }, intervalMs);

    return stream;
  }

  stop() {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.video) {
      this.video.srcObject = null;
      this.video = null;
    }
    this.canvas = null;
  }
}
