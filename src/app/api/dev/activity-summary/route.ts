import { z, ZodError } from "zod";
import { assertDevRequest } from "@/src/lib/dev-guard";
import {
  closeDevActivitySummary,
  findDevActivityOwner,
  previewDevActivitySummary,
} from "@/src/services/dev-test-service";

const InputSchema = z.object({ activityId: z.string().trim().min(1) });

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

export async function POST(request: Request): Promise<Response> {
  const denied = await assertDevRequest();
  if (denied) return denied;
  try {
    const { activityId } = InputSchema.parse(await request.json());
    const owner = await findDevActivityOwner(activityId);
    if (!owner) return NOT_FOUND();
    const deniedTarget = await assertDevRequest(owner);
    if (deniedTarget) return deniedTarget;
    return Response.json(await closeDevActivitySummary(activityId, owner));
  } catch (error: unknown) {
    return toErrorResponse("[post/api/dev/activity-summary]", error);
  }
}
