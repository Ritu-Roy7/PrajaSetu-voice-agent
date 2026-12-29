/**
 * Raw 16-bit PCM little-endian helpers for Gemini Live API
 * Input: 16kHz mono PCM -> base64
 * Output: 24kHz mono PCM base64 -> Float32 AudioBuffer
 */

export function float32ToPcm16Base64(float32Array: Float32Array): string {
  const buffer = new ArrayBuffer(float32Array.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32Array.length; i++) {
    const s = Math.max(-1, Math.min(1, float32Array[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function pcm16Base64ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  if (!base64) return new Float32Array(new ArrayBuffer(0));
  let binary: string;
  try {
    binary = atob(base64);
  } catch {
    return new Float32Array(new ArrayBuffer(0));
  }
  const byteLength = binary.length;
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(byteLength / 2);
  const outBuffer = new ArrayBuffer(sampleCount * 4);
  const float32 = new Float32Array(outBuffer);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(i * 2, true);
    float32[i] = int16 / 32768;
  }
  return float32;
}

export function computeRmsLevel(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  const rms = Math.sqrt(sum / samples.length);
  return Math.min(1, rms * 4.2);
}

/**
 * Downsamples arbitrary AudioContext sample rate buffer to 16kHz PCM
 * when the browser ignores { sampleRate: 16000 }.
 */
export function downsampleBuffer(
  buffer: Float32Array,
  inputRate: number,
  targetRate = 16000
): Float32Array {
  if (inputRate === targetRate) return buffer;
  const ratio = inputRate / targetRate;
  const newLength = Math.round(buffer.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
      accum += buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

/**
 * Joins streaming transcript fragments cleanly when Telugu and English scripts
 * appear side by side in the same utterance (e.g. "నాకు" + "birth certificate" + "కావాలి").
 */
export function appendTranscriptChunk(existing: string, incoming: string): string {
  if (!existing) return incoming;
  if (!incoming) return existing;

  const prevChar = existing[existing.length - 1];
  const nextChar = incoming[0];
  const alreadyHasSpace = /\s/.test(prevChar) || /\s/.test(nextChar);
  const nextIsPunct = /^[.,!?;:)\]]/.test(nextChar);

  const isTelugu = (ch: string) => /[\u0C00-\u0C7F]/.test(ch);
  const isLatin = (ch: string) => /[A-Za-z0-9]/.test(ch);

  const scriptBoundary =
    (isTelugu(prevChar) && isLatin(nextChar)) ||
    (isLatin(prevChar) && isTelugu(nextChar));

  if (!alreadyHasSpace && !nextIsPunct && scriptBoundary) {
    return `${existing} ${incoming}`;
  }

  return `${existing}${incoming}`;
}
