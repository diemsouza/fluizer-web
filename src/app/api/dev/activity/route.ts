import { z, ZodError } from "zod";
import { assertDevRequest } from "@/src/lib/dev-guard";
import { getTestAccountActivityDump } from "@/src/services/dev-test-service";

const QuerySchema = z.object({ userId: z.string().trim().min(1) });

export async function GET(request: Request): Promise<Response> {
  const denied = await assertDevRequest();
  if (denied) return denied;
  try {
    const { userId } = QuerySchema.parse({
      userId: new URL(request.url).searchParams.get("userId"),
    });
    const deniedTarget = await assertDevRequest(userId);
    if (deniedTarget) return deniedTarget;
    return Response.json(await getTestAccountActivityDump(userId));
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return Response.json({ error: "invalid payload" }, { status: 400 });
    }
    console.error("[get/api/dev/activity]", error);
    return Response.json({ error: "internal error" }, { status: 500 });
  }
}
