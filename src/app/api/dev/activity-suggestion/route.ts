import { z, ZodError } from "zod";
import { assertDevRequest } from "@/src/lib/dev-guard";
import {
  findDevActivityOwner,
  runDevActivitySuggestion,
} from "@/src/services/dev-test-service";

const RunSchema = z.object({
  activityId: z.string().trim().min(1),
  dryRun: z.boolean().default(false),
});

const NOT_FOUND = (): Response => new Response(null, { status: 404 });

// Roda a chamada 2 sobre atividade que ja existe, em qualquer conta do banco
// local, como a rota do resumo. dryRun nao grava; sem ele devolve a gravada ou
// gera e grava.
export async function POST(request: Request): Promise<Response> {
  const denied = await assertDevRequest();
  if (denied) return denied;
  try {
    const { activityId, dryRun } = RunSchema.parse(await request.json());
    const owner = await findDevActivityOwner(activityId);
    if (!owner) return NOT_FOUND();
    const run = await runDevActivitySuggestion(activityId, owner, dryRun);
    if (!run) return NOT_FOUND();
    return Response.json(run);
  } catch (error: unknown) {
    if (error instanceof ZodError || error instanceof SyntaxError) {
      return Response.json({ error: "invalid payload" }, { status: 400 });
    }
    console.error("[post/api/dev/activity-suggestion]", error);
    return Response.json({ error: "internal error" }, { status: 500 });
  }
}
