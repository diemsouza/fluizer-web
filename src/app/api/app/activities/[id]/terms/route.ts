import { z, ZodError } from "zod";
import { requireAuth } from "@/src/lib/auth/current-user";
import { UnauthorizedError } from "@/src/lib/custom-errors";
import { addListTerms, findListTerms } from "@/src/services/list-service";
import { toListOutcomeResponse } from "../../outcome-status";
import { ListItemsSchema } from "../../list-schema";

type RouteContext = { params: Promise<{ id: string }> };

const AddTermsSchema = z.object({ items: ListItemsSchema });

const ADD_HTTP_STATUS = {
  added: 200,
  not_found: 404,
  not_list: 409,
  full: 422,
  too_many: 422,
  empty: 422,
} as const;

function handleError(error: unknown, route: string): Response {
  if (error instanceof UnauthorizedError) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (error instanceof ZodError) {
    return Response.json({ error: "invalid payload" }, { status: 400 });
  }
  console.error(route, error);
  return Response.json({ error: "internal error" }, { status: 500 });
}

export async function GET(
  _request: Request,
  { params }: RouteContext,
): Promise<Response> {
  try {
    const user = await requireAuth();
    const { id } = await params;
    const state = await findListTerms(user.id, id);
    if ("status" in state) return toListOutcomeResponse(state);
    return Response.json(state);
  } catch (error) {
    return handleError(error, "[get/api/app/activities/[id]/terms]");
  }
}

export async function POST(
  request: Request,
  { params }: RouteContext,
): Promise<Response> {
  try {
    const user = await requireAuth();
    const { id } = await params;
    const { items } = AddTermsSchema.parse(await request.json());
    const outcome = await addListTerms(user, id, items);
    return Response.json(outcome, { status: ADD_HTTP_STATUS[outcome.status] });
  } catch (error) {
    return handleError(error, "[post/api/app/activities/[id]/terms]");
  }
}
