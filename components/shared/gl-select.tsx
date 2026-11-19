"use client";

import { Select } from "@/components/primitives/input";
import { cn } from "@/lib/utils";
import { DEPARTMENT_LABEL } from "@/lib/config/usali";
import { activeAccountGroups, useSage } from "@/lib/stores/sage-store";

/** GL account select: active Sage Intacct accounts only, grouped by USALI department. */
export function GlSelect({ id, value, onChange, disabled, invalid, includeCapex = true, placeholder = "Choose a GL account", ariaLabel }: { id?: string; value: string; onChange: (code: string) => void; disabled?: boolean; invalid?: boolean; includeCapex?: boolean; placeholder?: string; ariaLabel?: string }) {
  const sage = useSage();
  const groups = activeAccountGroups(sage.accounts, (a) => a.type === "expense" || (includeCapex && a.department === "capex"));
  const listed = groups.some((g) => g.accounts.some((a) => a.code === value));
  const current = sage.accounts.find((a) => a.code === value);
  return (
    <Select id={id} aria-label={ariaLabel} value={value} disabled={disabled} aria-invalid={invalid || undefined} className={cn(invalid && "border-negative")} onChange={(e) => onChange(e.target.value)}>
      <option value="">{placeholder}</option>
      {value && !listed && <option value={value}>{current ? `${current.code} · ${current.name} (inactive)` : `${value} (not in Sage Intacct)`}</option>}
      {groups.map((g) => (
        <optgroup key={g.department} label={DEPARTMENT_LABEL[g.department]}>
          {g.accounts.map((a) => (
            <option key={a.code} value={a.code}>
              {a.code} · {a.name}
            </option>
          ))}
        </optgroup>
      ))}
    </Select>
  );
}
