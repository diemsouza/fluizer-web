import "dotenv/config";
import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { IMAGE_MODEL, requestImage } from "@/src/vendors/image.vendor";
import {
  PROGRESS_IMAGE_HEIGHT,
  PROGRESS_IMAGE_WIDTH,
  isProgressImageMilestone,
  type ProgressImageMilestone,
} from "@/src/core/activity-progress";

const CANDIDATES_DIR = path.join(process.cwd(), ".image-candidates", "progress");
const FINAL_DIR = path.join(process.cwd(), "public", "images", "progress");
const WEBP_QUALITY = 80;
const VARIATIONS = 3;

// buildImagePrompt anexa o estilo de foto realista das perguntas; aqui o estilo
// e Corporate Memphis, entao o prompt vai inteiro para requestImage.
// O provedor so entrega 3:2: o corte para 2:1 tira topo e base, por isso o
// personagem e a plateia ficam na faixa central.
const CHARACTER =
  "The same runner in every image: a young adult with short curly dark brown hair, a mint green t-shirt, navy blue shorts and white sneakers with coral laces, drawn in Corporate Memphis style with a purple-blue skin tone, a small head, long elongated arms and legs, oversized hands and feet and a minimal face.";

const STYLE =
  "Corporate Memphis illustration style (also called Alegria or flat human style): flat vector shapes, no outlines, no shading or gradients, solid bold colors, exaggerated stretched limbs, small heads, simplified faces, people with unnatural skin colors such as purple, blue, orange and pink. Limited palette: mint green, navy blue, coral, purple and warm yellow, on a warm off-white background, with a soft terracotta running track. Scenery kept simple: the track, the marker described and the crowd described, no buildings. The runner is the clear main subject, in the foreground, larger than the crowd figures: the whole runner, from the top of the hair to the soles of the shoes, fits inside the middle 60% of the image height. The crowd sits behind the track at mid height, never above the runner's head line. Keep a band of plain background above (at least 20% of the height) and a band of empty track below the feet (at least 20% of the height). Nothing important near the top or bottom edges, because the image will be cropped to a wide 2:1 banner. Wide landscape composition. Absolutely no text, numbers, letters, logos, banners or signs anywhere in the image.";

const RUNNER_SCENES = {
  first_round_half:
    "The runner jogging at a steady, relaxed pace along the track, seen from the side, moving to the right. Just behind the runner, on the left, a simple coral flag on a short pole marks the halfway point of the course. Calm, focused expression, light smile. In the background, behind a low barrier, a small crowd of spectators in the same style watches and cheers calmly, some clapping, some waving.",
  review_half:
    "The runner sprinting with energy along the track, seen from the side, moving to the right, leaning forward with a big smile. Just ahead of the runner, on the right, the finish line painted across the track with a coral ribbon stretched between two short posts, about to be crossed. In the background, behind a low barrier, a crowd of spectators in the same style celebrates the victory: arms raised, jumping, cheering. Colorful confetti (mint, coral, purple, yellow, navy) falls across the whole scene.",
};

function withRunner(scene: string): string {
  return `${scene}\n\n${CHARACTER}\n\n${STYLE}`;
}

// Card de sugestao de nova atividade: cena propria, sem a pista do corredor, com
// o mesmo traco Corporate Memphis e o mesmo cuidado com o corte para 2:1.
const ACTIVITY_SUGGESTION_PROMPT = [
  "Flat vector illustration, wide 2:1. A cheerful person with short curly hair, purple-toned skin, mint green t-shirt, navy shorts and white sneakers steps through an open door into a bright new landscape with a winding path, small hills and a rising sun. The person looks forward, smiling, one hand on the door. A few colorful confetti pieces float around. Warm cream background, muted palette of terracotta, coral, mint green, mustard yellow, lavender and navy. Simple geometric shapes, no outlines, soft minimal shadows, generous empty space. No text, no letters, no logos.",
  "Corporate Memphis illustration style: a small head, long elongated arms and legs, oversized hands and feet and a minimal face.",
  "The person and the door are the clear main subject, in the foreground: the whole person, from the top of the hair to the soles of the shoes, and the whole door fit inside the middle 60% of the image height. Keep a band of plain background above (at least 20% of the height) and below (at least 20% of the height). Nothing important near the top or bottom edges, because the image will be cropped to a wide 2:1 banner. Wide landscape composition.",
].join("\n\n");

const PROMPTS: Record<ProgressImageMilestone, string> = {
  first_round_half: withRunner(RUNNER_SCENES.first_round_half),
  review_half: withRunner(RUNNER_SCENES.review_half),
  activity_suggestion: ACTIVITY_SUGGESTION_PROMPT,
};

function candidatePath(milestone: ProgressImageMilestone, variation: number): string {
  return path.join(CANDIDATES_DIR, `${milestone}-${variation}.webp`);
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function generateCandidate(
  milestone: ProgressImageMilestone,
  variation: number,
): Promise<void> {
  const label = `${milestone}-${variation}`;
  const { result } = await requestImage(PROMPTS[milestone], {
    model: IMAGE_MODEL,
    quality: "medium",
    outputFormat: "webp",
    outputCompression: 100,
    orientation: "landscape",
    timeoutMs: 180_000,
  });

  if (result.status === "error") {
    console.error(`[${label}] falhou: ${result.reason}`);
    process.exitCode = 1;
    return;
  }

  await writeFile(candidatePath(milestone, variation), result.image);
  console.log(`[${label}] gerado`);
}

async function generateCandidates(isForce: boolean): Promise<void> {
  await mkdir(CANDIDATES_DIR, { recursive: true });

  for (const milestone of Object.keys(PROMPTS) as ProgressImageMilestone[]) {
    for (let variation = 1; variation <= VARIATIONS; variation++) {
      if (!isForce && (await fileExists(candidatePath(milestone, variation)))) {
        console.log(`[${milestone}-${variation}] ja existe, pulando`);
        continue;
      }
      await generateCandidate(milestone, variation);
    }
  }
  console.log(`Candidatas em ${CANDIDATES_DIR}`);
}

function parsePick(arg: string): {
  milestone: ProgressImageMilestone;
  variation: number;
} {
  const [milestone, variation] = arg.split("=");
  const variationNumber = Number(variation);
  if (
    !isProgressImageMilestone(milestone) ||
    !Number.isInteger(variationNumber) ||
    variationNumber < 1 ||
    variationNumber > VARIATIONS
  ) {
    throw new Error(`Escolha invalida: ${arg}. Use, por exemplo, review_half=2`);
  }
  return { milestone, variation: variationNumber };
}

async function promotePick(arg: string): Promise<void> {
  const { milestone, variation } = parsePick(arg);
  const output = path.join(FINAL_DIR, `${milestone}.webp`);
  const info = await sharp(candidatePath(milestone, variation))
    .resize(PROGRESS_IMAGE_WIDTH, PROGRESS_IMAGE_HEIGHT, {
      fit: "cover",
      position: "centre",
    })
    .webp({ quality: WEBP_QUALITY })
    .toFile(output);
  console.log(`[${milestone}] ${output} (${Math.round(info.size / 1024)} kB)`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const pickIndex = args.indexOf("--pick");

  if (pickIndex === -1) {
    await generateCandidates(args.includes("--force"));
    return;
  }

  await mkdir(FINAL_DIR, { recursive: true });
  for (const arg of args.slice(pickIndex + 1)) {
    await promotePick(arg);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
