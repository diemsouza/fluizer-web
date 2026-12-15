import { z, ZodError } from "zod";
import { assertDevRequest } from "@/src/lib/dev-guard";
import { resetTestAccountDailyUsage } from "@/src/services/dev-test-service";

const BodySchema = z.object({ userId: z.string().trim().min(1) });

export async function POST(request: Request): Promise<Response> {
  const denied = await assertDevRequest();
  if (denied) return denied;
  try {
    const { userId } = BodySchema.parse(await request.json());
    const deniedTarget = await assertDevRequest(userId);
    if (deniedTarget) return deniedTarget;
    await resetTestAccountDailyUsage(userId);
    return Response.json({ ok: true });
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return Response.json({ error: "invalid payload" }, { status: 400 });
    }
    console.error("[post/api/dev/usage/reset]", error);
    return Response.json({ error: "internal error" }, { status: 500 });
  }
}
