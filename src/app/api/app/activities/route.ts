import { after } from "next/server";
import { z, ZodError } from "zod";
import { requireAuth } from "@/src/lib/auth/current-user";
import { UnauthorizedError } from "@/src/lib/custom-errors";
import { resolveChannel } from "@/src/lib/channels/resolve-channel";
import {
  ACTIVITY_TEXT_MAX_CHARS,
  DOMAINS,
  MAX_ACTIVITY_FOCUS,
  MATERIAL_TEXT_MAX_CHARS,
  MAX_DOC_ITEMS_PER_DOC,
} from "@/src/lib/constants";
import { isValidFocusKey } from "@/src/core/focus";
import {
  createTextActivity,
  prepareMaterialActivity,
  prepareTextActivity,
  startMaterialActivity,
} from "@/src/services/new-activity-service";
import { createListActivity, prepareListActivity } from "@/src/services/list-service";
import {
  createSuggestedActivity,
  prepareSuggestedActivity,
} from "@/src/services/suggested-activity-service";
import { toActivityOutcomeResponse } from "./outcome-status";
import { ListItemsSchema } from "./list-schema";
import { startOfUserDay } from "@/src/lib/datetime-utils";

const LevelSchema = z.enum(["basic", "intermediate", "advanced"]);
const DomainSchema = z.enum(
  DOMAINS.map((domain) => domain.id) as [
    (typeof DOMAINS)[number]["id"],
    ...(typeof DOMAINS)[number]["id"][],
  ],
);

const CreateActivitySchema = z.discriminatedUnion("source", [
  z.object({
    source: z.literal("text"),
    text: z.string().trim().min(1).max(ACTIVITY_TEXT_MAX_CHARS),
    level: LevelSchema,
    domainKey: DomainSchema,
    focusKeys: z
      .array(z.string().refine(isValidFocusKey))
      .max(MAX_ACTIVITY_FOCUS),
  }),
  z.object({
    source: z.literal("suggestion"),
    activityId: z.string().min(1),
    purpose: z.enum(["advance", "reinforce"]),
  }),
  z.object({
    source: z.literal("list"),
    level: LevelSchema,
    items: ListItemsSchema,
  }),
  z.object({
    source: z.literal("material"),
    level: LevelSchema,
    items: z
      .array(
        z.object({
          messageId: z.string().min(1),
          mediaType: z.enum(["image", "pdf", "text"]),
          fileName: z.string().max(255),
          sizeBytes: z.number().int().nonnegative(),
          text: z.string().max(MATERIAL_TEXT_MAX_CHARS).optional(),
          mediaId: z.string().optional(),
        }),
      )
      .min(1)
      .max(MAX_DOC_ITEMS_PER_DOC),
  }),
]);

export async function POST(request: Request): Promise<Response> {
  try {
    const user = await requireAuth();
    const body = CreateActivitySchema.parse(await request.json());

    if (body.source === "text") {
      const { text, level, domainKey, focusKeys } = body;
      const outcome = await prepareTextActivity(user, {
        text,
        level,
        domainKey,
        focusKeys,
      });
      if (outcome.status !== "created") return toActivityOutcomeResponse(outcome);
      const today = startOfUserDay(new Date(), user.timezone);
      after(() =>
        createTextActivity(user.id, outcome.request, resolveChannel(), today),
      );
      return toActivityOutcomeResponse({ status: "created" });
    }

    if (body.source === "suggestion") {
      const outcome = await prepareSuggestedActivity(user, {
        sourceActivityId: body.activityId,
        purpose: body.purpose,
      });
      if (outcome.status !== "created") return toActivityOutcomeResponse(outcome);
      const today = startOfUserDay(new Date(), user.timezone);
      after(() =>
        createSuggestedActivity({
          userId: user.id,
          sourceActivityId: body.activityId,
          suggestion: outcome.suggestion,
          channel: resolveChannel(),
          today,
        }),
      );
      return toActivityOutcomeResponse({ status: "created" });
    }

    if (body.source === "list") {
      const outcome = await prepareListActivity(user, body.level, body.items);
      if (outcome.status !== "created") return toActivityOutcomeResponse(outcome);
      const today = startOfUserDay(new Date(), user.timezone);
      after(() =>
        createListActivity(
          user.id,
          body.level,
          outcome.contentData,
          resolveChannel(),
          today,
        ),
      );
      return toActivityOutcomeResponse({ status: "created" });
    }

    const outcome = await prepareMaterialActivity(user, body.level, body.items);
    if (outcome.status !== "created") return toActivityOutcomeResponse(outcome);
    after(() =>
      startMaterialActivity(
        user.id,
        outcome.docId,
        outcome.latestDocItemId,
        resolveChannel(),
      ),
    );
    return toActivityOutcomeResponse({ status: "created" });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
    if (error instanceof ZodError) {
      return Response.json({ error: "invalid payload" }, { status: 400 });
    }
    console.error("[post/api/app/activities]", error);
    return Response.json({ error: "internal error" }, { status: 500 });
  }
}
