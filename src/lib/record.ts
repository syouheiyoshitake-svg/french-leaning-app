import { MAX_SECONDS } from "./azure-limits";

export type Recording = { wav: Blob; url: string; seconds: number };

/** Writes sound samples as a 16 kHz mono WAV file, the format Azure expects. */
export function encodeWav(samples: Float32Array, rate = 16000): Blob {
  const buf = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (o: number, s: string) => [...s].forEach((c, i) => buf.setUint8(o + i, c.charCodeAt(0)));
  text(0, "RIFF");
  buf.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  buf.setUint32(16, 16, true);
  buf.setUint16(20, 1, true);
  buf.setUint16(22, 1, true);
  buf.setUint32(24, rate, true);
  buf.setUint32(28, rate * 2, true);
  buf.setUint16(32, 2, true);
  buf.setUint16(34, 16, true);
  text(36, "data");
  buf.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => buf.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  return new Blob([buf], { type: "audio/wav" });
}

/** Starts the microphone. Stops by itself at the length limit. */
export async function startRecording(onAutoStop: () => void): Promise<{ stop: () => Promise<Recording>; cancel: () => void }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  const recorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);
  const ended = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));
  recorder.start();
  const timer = setTimeout(onAutoStop, MAX_SECONDS * 1000 - 300);
  const release = () => {
    clearTimeout(timer);
    if (recorder.state !== "inactive") recorder.stop();
    stream.getTracks().forEach((t) => t.stop());
  };
  return {
    cancel: release,
    async stop() {
      release();
      await ended;
      const context = new AudioContext();
      const decoded = await context.decodeAudioData(await new Blob(chunks, { type: recorder.mimeType }).arrayBuffer());
      void context.close();
      const seconds = Math.min(decoded.duration, MAX_SECONDS);
      const offline = new OfflineAudioContext(1, Math.max(1, Math.floor(seconds * 16000)), 16000);
      const source = offline.createBufferSource();
      source.buffer = decoded;
      source.connect(offline.destination);
      source.start();
      const wav = encodeWav((await offline.startRendering()).getChannelData(0));
      return { wav, url: URL.createObjectURL(wav), seconds };
    },
  };
}
