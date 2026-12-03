import "dotenv/config";
import { writeFile, mkdir, access } from "node:fs/promises";
import path from "node:path";
import { generateSpeech } from "@/src/vendors/tts.vendor";
import { SIMULATOR_AUDIO_ITEMS } from "@/src/components/home/simulator/roteiro-data";
import { audioExtensionForMime } from "@/src/core/voice-note";

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  const outDir = path.join(process.cwd(), "public", "audio", "simulator");
  await mkdir(outDir, { recursive: true });
  const isForce = process.argv.includes("--force");

  for (const item of SIMULATOR_AUDIO_ITEMS) {
    const label = `${item.domainId}-${item.turn}`;
    const filePath = path.join(outDir, `${label}.ogg`);

    if (!isForce && (await fileExists(filePath))) {
      console.log(`[${label}] ja existe, pulando`);
      continue;
    }

    const result = await generateSpeech(item.text);

    if (result.status === "error") {
      console.error(`[${label}] falhou: ${result.reason}`);
      process.exitCode = 1;
      continue;
    }

    // simulatorAudioUrl fixa .ogg; o TTS hoje devolve outro formato, entao o
    // arquivo sai com a extensao real e a URL precisa ser trocada a mao.
    const outPath = path.join(
      outDir,
      `${label}.${audioExtensionForMime(result.mimeType)}`,
    );
    await writeFile(outPath, result.audio);
    console.log(`[${label}] gerado em ${outPath}`);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
