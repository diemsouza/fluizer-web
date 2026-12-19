import { z, ZodError } from "zod";
import { assertDevRequest } from "@/src/lib/dev-guard";
import {
  closeDevActivitySummary,
  dryRunDevActivitySummary,
  findDevActivityOwner,
  previewDevActivitySummary,
} from "@/src/services/dev-test-service";

const InputSchema = z.object({ activityId: z.string().trim().min(1) });
const RunSchema = InputSchema.extend({ dryRun: z.boolean().default(false) });

const NOT_FOUND = (): Response => new Response(null, { status: 404 });

function toErrorResponse(label: string, error: unknown): Response {
  if (error instanceof ZodError || error instanceof SyntaxError) {
    return Response.json({ error: "invalid payload" }, { status: 400 });
  }
  console.error(label, error);
  return Response.json({ error: "internal error" }, { status: 500 });
}

// So le, entao aceita qualquer conta do banco local: e com atividade real que a
// regra e calibrada.
export async function GET(request: Request): Promise<Response> {
  const denied = await assertDevRequest();
  if (denied) return denied;
  try {
    const { activityId } = InputSchema.parse({
      activityId: new URL(request.url).searchParams.get("activityId"),
    });
    const owner = await findDevActivityOwner(activityId);
    if (!owner) return NOT_FOUND();
    return Response.json(await previewDevActivitySummary(activityId, owner));
  } catch (error: unknown) {
    return toErrorResponse("[get/api/dev/activity-summary]", error);
  }
}

// Roda a chamada 1 de verdade. Sem dryRun grava nota, agregado e resumo, tambem em
// qualquer conta do banco local: e assim que atividade ja existente e preenchida.
export async function POST(request: Request): Promise<Response> {
  const denied = await assertDevRequest();
  if (denied) return denied;
  try {
    const { activityId, dryRun } = RunSchema.parse(await request.json());
    const owner = await findDevActivityOwner(activityId);
    if (!owner) return NOT_FOUND();
    if (dryRun) {
      return Response.json(await dryRunDevActivitySummary(activityId, owner));
    }
    return Response.json(await closeDevActivitySummary(activityId, owner));
  } catch (error: unknown) {
    return toErrorResponse("[post/api/dev/activity-summary]", error);
  }
}
