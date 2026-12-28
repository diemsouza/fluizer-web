import { afterEach, describe, expect, it, vi } from "vitest";
import { generateSpeechByOpenAi } from "./tts.vendor";

vi.mock("../lib/adts-to-mp4", () => ({
  remuxAdtsToMp4: async (adts: Uint8Array): Promise<Uint8Array> => adts,
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("generateSpeechByOpenAi", () => {
  it.each(["slow", "normal"] as const)(
    "envia so a frase em input no ritmo %s",
    async (pace) => {
      const fetchMock = vi.fn(
        async (_url: string, _init: RequestInit) =>
          new Response(new Uint8Array([1])),
      );
      vi.stubGlobal("fetch", fetchMock);
      const text = 'She said "good evening" to me.';

      const result = await generateSpeechByOpenAi(text, pace);

      expect(result.status).toBe("success");
      const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
      expect(body.input).toBe(text);
    },
  );
});
