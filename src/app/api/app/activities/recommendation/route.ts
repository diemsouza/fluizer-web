import { requireAuth } from "@/src/lib/auth/current-user";
import { UnauthorizedError } from "@/src/lib/custom-errors";
import { getActivityRecommendation } from "@/src/services/activity-suggestion-service";

// Pode chamar o modelo (diagnostico e sugestao sob demanda): a modal pede em
// segundo plano e some com a opcao se demorar.
export const maxDuration = 60;

export async function GET(): Promise<Response> {
  try {
    const user = await requireAuth();
    return Response.json({ recommendation: await getActivityRecommendation(user.id) });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
    console.error("[get/api/app/activities/recommendation]", error);
    return Response.json({ error: "internal error" }, { status: 500 });
  }
}
