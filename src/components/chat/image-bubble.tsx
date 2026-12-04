"use client";

import type { ReactNode } from "react";
import Zoom from "react-medium-image-zoom";
import { useTranslations } from "next-intl";
import { WhatsAppText } from "@/src/components/shared/whatsapp-text";
import { cn } from "@/src/lib/utils";

export function ImageBubble({
  imageUrl,
  alt,
  caption,
  width,
  height,
  zoomDisabled = false,
  header,
  isQuestion = false,
}: {
  imageUrl: string;
  alt?: string;
  width?: number;
  height?: number;
  caption?: string;
  zoomDisabled?: boolean;
  // Cabecalho de formato acima da imagem; sem ele a imagem encosta no topo.
  header?: ReactNode;
  isQuestion?: boolean;
}) {
  const t = useTranslations("app.chat");
  const image = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={imageUrl}
      alt={alt ?? t("image_alt")}
      width={width}
      height={height}
      loading="lazy"
      style={width && height ? { aspectRatio: `${width} / ${height}` } : undefined}
      className={cn(
        "block -mx-3 h-auto w-[calc(100%_+_1.5rem)] max-w-none object-cover",
        !header && "-mt-2",
      )}
    />
  );
  return (
    <div className="flex flex-col">
      {header}
      {zoomDisabled ? (
        image
      ) : (
        <Zoom a11yNameButtonZoom={t("zoom_image_aria")}>{image}</Zoom>
      )}
      {caption && (
        <p
          className={cn(
            "whitespace-pre-line leading-[1.5] break-words mt-2",
            isQuestion && "text-chat-question mt-2.5",
          )}
        >
          <WhatsAppText text={caption} />
        </p>
      )}
    </div>
  );
}
