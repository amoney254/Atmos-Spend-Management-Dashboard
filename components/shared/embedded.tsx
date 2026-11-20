import { PageBody } from "./page-header";
import { propertyName } from "@/lib/data/properties";

/** A list view's body: a full page, or a section inside another page (the property detail tabs). */
export function ViewBody({ embedded, children }: { embedded: boolean; children: React.ReactNode }) {
  return embedded ? <div className="flex flex-col gap-6">{children}</div> : <PageBody>{children}</PageBody>;
}

export function ScopedNote({ code }: { code: string }) {
  return <p className="-mb-3 text-[max(11px,0.75rem)] text-text-tertiary">Scoped to {propertyName(code)}</p>;
}
