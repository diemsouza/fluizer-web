import { ExternalMessageStatus } from "../lib/prisma";
import { mapWhatsAppStatus } from "../vendors/whatsapp.vendor";
import {
  findMessageByExternalId,
  markMessagePlayedIfUnset,
  updateMessageExternalStatus,
} from "../repo/messages.repo";
import { markNotificationReadByExternalId } from "../repo/notifications.repo";
import { recordQuestionAudioPlayed } from "./activity-service";

export async function markMessageAsPlayed(
  externalId: string,
  opts?: { timestamp?: Date; userId?: string },
): Promise<void> {
  const message = await findMessageByExternalId(externalId, opts?.userId);
  if (!message) return;
  const wasPlayed = await markMessagePlayedIfUnset(
    message.id,
    opts?.timestamp ?? new Date(),
  );
  if (
    wasPlayed &&
    message.questionId &&
    message.mediaType === "audio" &&
    message.mediaId
  ) {
    await recordQuestionAudioPlayed(message.questionId, message.mediaId);
  }
}

export async function markMessageExternalStatus(
  externalId: string,
  status: ExternalMessageStatus,
  timestamp?: Date,
): Promise<void> {
  const message = await findMessageByExternalId(externalId);
  if (!message) return;
  await updateMessageExternalStatus(
    message.id,
    status,
    timestamp ?? new Date(),
  );
}

export async function processWhatsAppStatusEvent(
  rawStatus: string,
  externalId: string,
  timestamp?: Date,
): Promise<void> {
  if (rawStatus === "played") {
    await markMessageAsPlayed(externalId, { timestamp });
    return;
  }
  const mapped = mapWhatsAppStatus(rawStatus);
  if (mapped) {
    await markMessageExternalStatus(externalId, mapped, timestamp);
    if (mapped === ExternalMessageStatus.read) {
      await markNotificationReadByExternalId(externalId, timestamp ?? new Date());
    }
  } else {
    console.log("[processWhatsAppStatusEvent] unmapped status, ignoring", {
      rawStatus,
      externalId,
    });
  }
}
