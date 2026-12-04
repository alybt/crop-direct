"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { getDocumentImage } from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import type { DocumentRecord } from "@/shared/types";
import { FileText } from "@/shared/ui/icons";

export function DocumentPhoto({
  document,
  className = "h-28 w-full",
}: {
  document: DocumentRecord;
  className?: string;
}) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(document.has_image === true);

  useEffect(() => {
    if (!document.has_image) return;

    let active = true;
    let objectUrl: string | null = null;
    getDocumentImage(document.id)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setImageUrl(objectUrl);
      })
      .catch((reason: unknown) => {
        if (active) setError(getErrorMessage(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [document.id, document.has_image]);

  const content = imageUrl ? (
    <Image
      src={imageUrl}
      alt={`${document.document_type} photo`}
      width={640}
      height={480}
      unoptimized
      className="h-full w-full object-contain"
    />
  ) : (
    <div className="flex flex-col items-center gap-1 px-2 text-center text-[11px] text-stone-500">
      <FileText size={17} />
      <span>
        {!document.has_image
          ? "No photo uploaded"
          : loading
            ? "Loading photo…"
            : error
              ? `Photo unavailable: ${error}`
              : "Photo unavailable"}
      </span>
    </div>
  );

  return (
    <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-stone-200 bg-stone-50 ${className}`}>
      {content}
    </div>
  );
}
