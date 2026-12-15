import { z, ZodError } from "zod";
import { assertDevRequest } from "@/src/lib/dev-guard";
import { releaseTestAccountReview } from "@/src/services/dev-test-service";

const BodySchema = z.object({
  userId: z.string().trim().min(1),
  rightDays: z.number().int().min(0).max(365).optional(),
  wrongDays: z.number().int().min(0).max(365).optional(),
});

export async function POST(request: Request): Promise<Response> {
  const denied = await assertDevRequest();
  if (denied) return denied;
  try {
    const { userId, rightDays, wrongDays } = BodySchema.parse(
      await request.json(),
    );
    const deniedTarget = await assertDevRequest(userId);
    if (deniedTarget) return deniedTarget;
    return Response.json(
      await releaseTestAccountReview(userId, { rightDays, wrongDays }),
    );
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return Response.json({ error: "invalid payload" }, { status: 400 });
    }
    console.error("[post/api/dev/review/release]", error);
    return Response.json({ error: "internal error" }, { status: 500 });
  }
}
