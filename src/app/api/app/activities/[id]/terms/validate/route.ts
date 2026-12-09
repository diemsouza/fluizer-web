import { ZodError } from "zod";
import { requireAuth } from "@/src/lib/auth/current-user";
import { UnauthorizedError } from "@/src/lib/custom-errors";
import { validateListTerms } from "@/src/services/list-service";
import { toListOutcomeResponse } from "../../../outcome-status";
import { ListValidateSchema } from "../../../list-schema";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const user = await requireAuth();
    const { id } = await params;
    const { text } = ListValidateSchema.parse(await request.json());
    return toListOutcomeResponse(await validateListTerms(user, id, text));
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
    if (error instanceof ZodError) {
      return Response.json({ error: "invalid payload" }, { status: 400 });
    }
    console.error("[post/api/app/activities/[id]/terms/validate]", error);
    return Response.json({ error: "internal error" }, { status: 500 });
  }
}
