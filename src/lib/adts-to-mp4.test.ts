import { describe, expect, it } from "vitest";
import { buildAudioSpecificConfig, parseAdtsFrames } from "./adts-to-mp4";

// AAC LC (profile 1), 24 kHz (indice 6), mono.
function adtsFrame(payload: number[], hasCrc = false): number[] {
  const headerSize = hasCrc ? 9 : 7;
  const frameSize = headerSize + payload.length;
  const header = [
    0xff,
    hasCrc ? 0xf0 : 0xf1,
    (1 << 6) | (6 << 2) | 0,
    (1 << 6) | ((frameSize >> 11) & 0x03),
    (frameSize >> 3) & 0xff,
    ((frameSize & 0x07) << 5) | 0x1f,
    0xfc,
  ];
  return [...header, ...(hasCrc ? [0xab, 0xcd] : []), ...payload];
}

describe("parseAdtsFrames", () => {
  it("reads config and strips 7-byte headers", () => {
    const data = new Uint8Array([
      ...adtsFrame([1, 2, 3]),
      ...adtsFrame([4, 5]),
    ]);
    const stream = parseAdtsFrames(data);
    expect(stream.objectType).toBe(2);
    expect(stream.sampleRate).toBe(24000);
    expect(stream.channels).toBe(1);
    expect(stream.frames.map((f) => Array.from(f))).toEqual([
      [1, 2, 3],
      [4, 5],
    ]);
  });

  it("strips the CRC of 9-byte headers", () => {
    const stream = parseAdtsFrames(new Uint8Array(adtsFrame([7, 8], true)));
    expect(stream.frames.map((f) => Array.from(f))).toEqual([[7, 8]]);
  });

  it("throws on missing sync word and truncated frame", () => {
    expect(() => parseAdtsFrames(new Uint8Array([0, 1, 2, 3, 4, 5, 6]))).toThrow(
      "no sync word",
    );
    const frame = adtsFrame([1, 2, 3]);
    expect(() =>
      parseAdtsFrames(new Uint8Array(frame.slice(0, frame.length - 1))),
    ).toThrow("truncated");
  });
});

describe("buildAudioSpecificConfig", () => {
  it("encodes AAC LC 24 kHz mono", () => {
    const config = buildAudioSpecificConfig({
      objectType: 2,
      sampleRateIndex: 6,
      channels: 1,
    });
    expect(Array.from(config)).toEqual([0x13, 0x08]);
  });
});
