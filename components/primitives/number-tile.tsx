"use client";

import { PHOTOS, type PhotoId } from "@/lib/photos";
import { PhotoTile } from "./photo-tile";
import { Card, CardLabel } from "./card";
import { Figure } from "./figure";
import { cn } from "@/lib/utils";

/** Whether a photo is in public/photos (built by scripts/build-photos.py). */
export function hasPhoto(id: string): id is PhotoId {
  return id in PHOTOS;
}

/**
 * A page's one number tile. On its assigned photo when the photo is in
 * public/photos, otherwise a plain white card with the same label, figure
 * and caption, so a missing photo never breaks the page.
 */
export function NumberTile({ photo, label, value, caption, className, children }: { photo: string; label: string; value: string; caption?: React.ReactNode; className?: string; children?: React.ReactNode }) {
  if (hasPhoto(photo)) {
    return (
      <PhotoTile photo={photo} label={label} value={value} className={className}>
        {caption && <p className="mt-2 text-[0.8125rem] opacity-85">{caption}</p>}
        {children}
      </PhotoTile>
    );
  }
  return (
    <Card className={cn("flex min-h-[12.5rem] flex-col", className)} data-photo-fallback={photo}>
      <CardLabel>{label}</CardLabel>
      <div className="mt-auto pt-8">
        <Figure value={value} size="hero" />
        {caption && <p className="mt-2 text-[0.8125rem] text-text-tertiary">{caption}</p>}
        {children}
      </div>
    </Card>
  );
}
