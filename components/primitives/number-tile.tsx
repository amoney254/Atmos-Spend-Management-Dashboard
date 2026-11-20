"use client";

import { PHOTOS, type PhotoId } from "@/lib/photos";
import { PhotoTile } from "./photo-tile";
import { Card, CardLabel } from "./card";
import { Figure } from "./figure";
import { cn } from "@/lib/utils";

/**
 * A page's one number tile. On its assigned photo when the photo is in
 * public/photos, otherwise a plain white card with the same label, figure
 * and caption, so a missing photo never breaks the page.
 */
export function NumberTile({ photo, label, value, caption, className, children }: { photo: string; label: string; value: string; caption?: React.ReactNode; className?: string; children?: React.ReactNode }) {
  if (photo in PHOTOS) {
    return (
      <PhotoTile photo={photo as PhotoId} label={label} value={value} className={className}>
        {caption && <p className="mt-2 text-[13px] opacity-85">{caption}</p>}
        {children}
      </PhotoTile>
    );
  }
  return (
    <Card className={cn("flex min-h-[200px] flex-col", className)} data-photo-fallback={photo}>
      <CardLabel>{label}</CardLabel>
      <div className="mt-auto pt-8">
        <Figure value={value} size="hero" />
        {caption && <p className="mt-2 text-[13px] text-text-tertiary">{caption}</p>}
        {children}
      </div>
    </Card>
  );
}
