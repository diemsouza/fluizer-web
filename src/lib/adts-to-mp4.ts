import {
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacket,
  Mp4OutputFormat,
  Output,
} from "mediabunny";

const ADTS_SAMPLE_RATES = [
  96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025,
  8000, 7350,
];
const AAC_SAMPLES_PER_FRAME = 1024;

export type AdtsStream = {
  objectType: number;
  sampleRateIndex: number;
  sampleRate: number;
  channels: number;
  frames: Uint8Array[];
};

// Cabecalho ADTS: 7 bytes, 9 quando protection_absent = 0 (traz CRC).
export function parseAdtsFrames(data: Uint8Array): AdtsStream {
  const frames: Uint8Array[] = [];
  let stream: Omit<AdtsStream, "frames"> | null = null;
  let offset = 0;

  while (offset < data.length) {
    if (
      offset + 7 > data.length ||
      data[offset] !== 0xff ||
      (data[offset + 1] & 0xf6) !== 0xf0
    ) {
      throw new Error(`adts: no sync word at byte ${offset}`);
    }
    const headerSize = (data[offset + 1] & 0x01) === 1 ? 7 : 9;
    const frameSize =
      ((data[offset + 3] & 0x03) << 11) |
      (data[offset + 4] << 3) |
      (data[offset + 5] >> 5);
    if (frameSize <= headerSize || offset + frameSize > data.length) {
      throw new Error(`adts: truncated frame at byte ${offset}`);
    }

    if (!stream) {
      const sampleRateIndex = (data[offset + 2] >> 2) & 0x0f;
      const sampleRate = ADTS_SAMPLE_RATES[sampleRateIndex];
      if (!sampleRate) throw new Error("adts: invalid sample rate index");
      stream = {
        objectType: (data[offset + 2] >> 6) + 1,
        sampleRateIndex,
        sampleRate,
        channels:
          ((data[offset + 2] & 0x01) << 2) | (data[offset + 3] >> 6),
      };
    }

    frames.push(data.subarray(offset + headerSize, offset + frameSize));
    offset += frameSize;
  }

  if (!stream || frames.length === 0) throw new Error("adts: no frames");
  return { ...stream, frames };
}

export function buildAudioSpecificConfig(
  stream: Pick<AdtsStream, "objectType" | "sampleRateIndex" | "channels">,
): Uint8Array {
  const value =
    (stream.objectType << 11) |
    (stream.sampleRateIndex << 7) |
    (stream.channels << 3);
  return new Uint8Array([value >> 8, value & 0xff]);
}

// Troca so o container: os quadros AAC saem do ADTS e entram no MP4 sem
// recodificar. Fast start em memoria poe o moov (tabela de amostras e duracao
// exata) antes do mdat, o que o Safari precisa para nao estimar a duracao.
export async function remuxAdtsToMp4(data: Uint8Array): Promise<Uint8Array> {
  const stream = parseAdtsFrames(data);
  const frameDuration = AAC_SAMPLES_PER_FRAME / stream.sampleRate;

  const target = new BufferTarget();
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target,
  });
  const source = new EncodedAudioPacketSource("aac");
  output.addAudioTrack(source);
  await output.start();

  const decoderConfig = {
    codec: `mp4a.40.${stream.objectType}`,
    sampleRate: stream.sampleRate,
    numberOfChannels: stream.channels,
    description: buildAudioSpecificConfig(stream),
  };
  for (let index = 0; index < stream.frames.length; index++) {
    const packet = new EncodedPacket(
      stream.frames[index],
      "key",
      index * frameDuration,
      frameDuration,
    );
    await source.add(packet, index === 0 ? { decoderConfig } : undefined);
  }

  await output.finalize();
  if (!target.buffer) throw new Error("remux: no output");
  return new Uint8Array(target.buffer);
}
