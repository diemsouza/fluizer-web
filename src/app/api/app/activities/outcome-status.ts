export type ActivityOutcomeStatus =
  | "created"
  | "plan_expired"
  | "daily_limit"
  | "already_creating"
  | "blocked"
  | "needs_more"
  | "insufficient_content"
  | "invalid_item"
  | "unavailable";

const HTTP_STATUS: Record<ActivityOutcomeStatus, number> = {
  created: 200,
  plan_expired: 403,
  daily_limit: 429,
  already_creating: 409,
  blocked: 422,
  needs_more: 422,
  insufficient_content: 422,
  invalid_item: 400,
  unavailable: 409,
};

export function toActivityOutcomeResponse(
  body: { status: ActivityOutcomeStatus } & Record<string, unknown>,
): Response {
  return Response.json(body, { status: HTTP_STATUS[body.status] });
}

const LIST_HTTP_STATUS = {
  ok: 200,
  plan_expired: 403,
  too_few: 422,
  too_many: 422,
  full: 422,
  failed: 502,
  not_found: 404,
  not_list: 409,
} as const;

export function toListOutcomeResponse(
  body: { status: keyof typeof LIST_HTTP_STATUS } & Record<string, unknown>,
): Response {
  return Response.json(body, { status: LIST_HTTP_STATUS[body.status] });
}
