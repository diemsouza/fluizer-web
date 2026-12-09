import { postJson } from "@/src/lib/api-client";
import type { NewActivityFeedback } from "./new-activity-outcome";
import type { ListReview } from "@/src/types/list-terms";

type ListValidationBody = Partial<ListReview> & { status?: string };

function toFeedback(status: string | undefined): NewActivityFeedback {
  if (status === "plan_expired") {
    return { kind: "error", messageKey: "plan_expired" };
  }
  if (status === "too_many") {
    return { kind: "error", messageKey: "list_too_many" };
  }
  if (status === "full") return { kind: "error", messageKey: "list_full" };
  return { kind: "error", messageKey: "generic" };
}

export async function requestListReview(
  url: string,
  text: string,
): Promise<{ review: ListReview } | { feedback: NewActivityFeedback }> {
  const { ok, body } = await postJson<ListValidationBody>(url, { text });
  if (ok && body.status === "ok" && body.items && body.discarded) {
    return {
      review: {
        items: body.items,
        discarded: body.discarded,
        canCreate: body.canCreate ?? false,
      },
    };
  }
  return { feedback: toFeedback(body.status) };
}
