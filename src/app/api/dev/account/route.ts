import { z, ZodError } from "zod";
import { assertDevRequest } from "@/src/lib/dev-guard";
import { ensureTestAccount } from "@/src/services/dev-test-service";

const BodySchema = z.object({ roundId: z.string().trim().min(1).max(100) });

export async function POST(request: Request): Promise<Response> {
  const denied = await assertDevRequest();
  if (denied) return denied;
  try {
    const { roundId } = BodySchema.parse(await request.json());
    return Response.json(await ensureTestAccount(roundId));
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return Response.json({ error: "invalid payload" }, { status: 400 });
    }
    console.error("[post/api/dev/account]", error);
    return Response.json({ error: "internal error" }, { status: 500 });
  }
}
