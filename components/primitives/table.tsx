"use client";

import { Fragment, useMemo, useState } from "react";
import { ArrowDown, ArrowRight, ArrowUp, ChevronRight, ChevronsUpDown, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import { Checkbox } from "./checkbox";
import { SkeletonRows } from "./skeleton";
import { Tooltip } from "./tooltip";
import { Avatar } from "./avatar";
import type { LucideIcon } from "lucide-react";

/** First-column pattern: avatar, name, and a grey second line ("Invoice #2041"). */
export function EntityCell({ name, sub, avatarName, icon, thumb, className }: { name: React.ReactNode; sub?: React.ReactNode; avatarName?: string; icon?: LucideIcon; thumb?: React.ReactNode; className?: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-3", className)}>
      {thumb ?? (avatarName ? <Avatar name={avatarName} icon={icon} /> : null)}
      <span className="min-w-0">
        <span className="block truncate text-[0.875rem] font-medium text-text-primary">{name}</span>
        {sub && <span className="block truncate text-[max(11px,0.75rem)] font-normal text-text-tertiary">{sub}</span>}
      </span>
    </span>
  );
}

export type Column<T> = {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
  sortValue?: (row: T) => string | number;
  align?: "left" | "right" | "center";
  width?: string;
  /** Header info icon: a Tooltip with the column label as its title and this text as its body. */
  info?: string;
  /** A control beside the header label (outside the sort button, so using it never sorts). */
  headerExtra?: React.ReactNode;
};

export type SortState = { key: string; dir: "asc" | "desc" };

export function DataTable<T>({
  columns,
  data,
  onRowClick,
  initialSortKey,
  initialSortDir = "desc",
  sort,
  onSortChange,
  page: controlledPage,
  onPageChange,
  rowKey,
  rowClassName,
  emptyMessage = "Nothing to show yet.",
  emptyContent,
  pageSize,
  density = "comfortable",
  selectable = false,
  selectedKeys,
  onSelectionChange,
  isRowSelectable,
  loading = false,
  ariaLabel,
  footer,
  expandedKeys,
  renderExpanded,
}: {
  columns: Column<T>[];
  data: T[];
  onRowClick?: (row: T) => void;
  initialSortKey?: string;
  initialSortDir?: "asc" | "desc";
  /** Controlled sort (e.g. mirrored to the URL). Falls back to internal state. */
  sort?: SortState | null;
  onSortChange?: (sort: SortState) => void;
  /** Controlled 1-based page (e.g. mirrored to the URL). */
  page?: number;
  onPageChange?: (page: number) => void;
  rowKey: (row: T) => string;
  /** A sticky total row, one cell per column (keyed like the columns). */
  footer?: Record<string, React.ReactNode>;
  /** Rows shown expanded: `renderExpanded` draws a full-width row under each. */
  expandedKeys?: Set<string>;
  renderExpanded?: (row: T) => React.ReactNode;
  /** Optional per-row className hook (e.g. tint a failed row). */
  rowClassName?: (row: T) => string | undefined;
  emptyMessage?: string;
  /** Replaces the default empty row text — e.g. a filtered-to-nothing state with a Clear filters action. */
  emptyContent?: React.ReactNode;
  /** Enables pagination at this page size, with page controls + a jump-to-page input. */
  pageSize?: number;
  /** "compact" tightens row height for denser scanning. */
  density?: "compact" | "comfortable";
  /** Adds a checkbox column with select-all on the current page. */
  selectable?: boolean;
  selectedKeys?: Set<string>;
  onSelectionChange?: (keys: Set<string>) => void;
  isRowSelectable?: (row: T) => boolean;
  loading?: boolean;
  ariaLabel?: string;
}) {
  const [internalSort, setInternalSort] = useState<SortState | null>(initialSortKey ? { key: initialSortKey, dir: initialSortDir } : null);
  const activeSort = sort !== undefined ? sort : internalSort;
  const sortKey = activeSort?.key;
  const sortDir = activeSort?.dir ?? "desc";

  const [internalPage, setInternalPage] = useState(1);
  const page = controlledPage ?? internalPage;
  const [pageInput, setPageInput] = useState(String(page));

  const sorted = useMemo(() => {
    if (!sortKey) return data;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) return data;
    const copy = [...data];
    copy.sort((a, b) => {
      const av = col.sortValue!(a);
      const bv = col.sortValue!(b);
      if (typeof av === "number" && typeof bv === "number") return av - bv;
      return String(av).localeCompare(String(bv));
    });
    if (sortDir === "desc") copy.reverse();
    return copy;
  }, [data, sortKey, sortDir, columns]);

  // Any change to the underlying (e.g. filtered) dataset resets to page 1
  // when pagination is uncontrolled. Adjusted during render (React's
  // documented pattern for state derived from a changed prop).
  const [prevData, setPrevData] = useState(data);
  if (data !== prevData) {
    setPrevData(data);
    if (controlledPage === undefined && internalPage !== 1) setInternalPage(1);
  }

  const totalPages = pageSize ? Math.max(1, Math.ceil(sorted.length / pageSize)) : 1;
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const pageRows = pageSize ? sorted.slice((currentPage - 1) * pageSize, currentPage * pageSize) : sorted;

  const [prevPage, setPrevPage] = useState(currentPage);
  if (currentPage !== prevPage) {
    setPrevPage(currentPage);
    setPageInput(String(currentPage));
  }

  function goToPage(p: number) {
    const next = Math.min(Math.max(1, p), totalPages);
    if (onPageChange) onPageChange(next);
    if (controlledPage === undefined) setInternalPage(next);
    setPageInput(String(next));
  }

  function toggleSort(key: string) {
    const next: SortState = sortKey === key ? { key, dir: sortDir === "asc" ? "desc" : "asc" } : { key, dir: "desc" };
    if (onSortChange) onSortChange(next);
    if (sort === undefined) setInternalSort(next);
  }

  const selection = selectedKeys ?? new Set<string>();
  const selectableRows = pageRows.filter((r) => (isRowSelectable ? isRowSelectable(r) : true));
  const pageSelectedCount = selectableRows.filter((r) => selection.has(rowKey(r))).length;
  const allPageSelected = selectableRows.length > 0 && pageSelectedCount === selectableRows.length;

  function setRowSelected(key: string, on: boolean) {
    const next = new Set(selection);
    if (on) next.add(key);
    else next.delete(key);
    onSelectionChange?.(next);
  }

  function togglePage(on: boolean) {
    const next = new Set(selection);
    for (const r of selectableRows) {
      if (on) next.add(rowKey(r));
      else next.delete(rowKey(r));
    }
    onSelectionChange?.(next);
  }

  const colCount = columns.length + (selectable ? 1 : 0) + (onRowClick ? 1 : 0);
  const rowHeight = density === "compact" ? 34 : 44;

  return (
    <div className="flex w-full flex-col">
      <div className="w-full overflow-x-auto px-2">
        <table className="w-full border-separate border-spacing-0 text-[0.875rem]" aria-label={ariaLabel}>
          <thead className="sticky top-0 z-10 bg-surface-1">
            <tr>
              {selectable && (
                <th scope="col" className="w-10 border-b border-border px-4 py-3 text-left">
                  <Checkbox
                    label="Select all on this page"
                    hideLabel
                    checked={allPageSelected}
                    indeterminate={!allPageSelected && pageSelectedCount > 0}
                    onChange={(on) => togglePage(on)}
                    disabled={selectableRows.length === 0}
                  />
                </th>
              )}
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  style={{ width: col.width }}
                  aria-sort={sortKey === col.key ? (sortDir === "asc" ? "ascending" : "descending") : undefined}
                  className={cn(
                    "whitespace-nowrap border-b border-border px-4 py-3 text-left text-[max(11px,0.75rem)] font-normal text-text-tertiary",
                    col.align === "right" && "text-right",
                    col.align === "center" && "text-center"
                  )}
                >
                  <span className={cn("inline-flex items-center gap-1", col.align === "right" && "flex-row-reverse")}>
                  {col.sortValue ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-md hover:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30",
                        col.align === "right" && "flex-row-reverse"
                      )}
                    >
                      {col.header}
                      {sortKey === col.key ? (
                        sortDir === "asc" ? (
                          <ArrowUp size="0.6875rem" />
                        ) : (
                          <ArrowDown size="0.6875rem" />
                        )
                      ) : (
                        <ChevronsUpDown size="0.6875rem" className="opacity-40" />
                      )}
                    </button>
                  ) : (
                    col.header
                  )}
                  {col.headerExtra}
                  {col.info && <ColumnInfo label={col.header} text={col.info} />}
                  </span>
                </th>
              ))}
              {onRowClick && <td aria-hidden className="w-12 border-b border-border" />}
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={colCount} className="p-0">
                  <SkeletonRows rows={Math.min(pageSize ?? 6, 8)} density={density} />
                </td>
              </tr>
            )}
            {!loading && sorted.length === 0 && (
              <tr>
                <td colSpan={colCount} className="px-4 py-12 text-center text-[0.8125rem] text-text-tertiary">
                  {emptyContent ?? emptyMessage}
                </td>
              </tr>
            )}
            {!loading &&
              pageRows.map((row) => {
                const key = rowKey(row);
                const canSelect = isRowSelectable ? isRowSelectable(row) : true;
                const selected = selection.has(key);
                const expanded = !!renderExpanded && !!expandedKeys?.has(key);
                return (
                  <Fragment key={key}>
                  <tr
                    data-row-key={key}
                    aria-expanded={renderExpanded ? expanded : undefined}
                    onClick={() => onRowClick?.(row)}
                    onKeyDown={(e) => {
                      if (onRowClick && (e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
                        e.preventDefault();
                        onRowClick(row);
                      }
                    }}
                    tabIndex={onRowClick ? 0 : undefined}
                    data-selected={selected || undefined}
                    className={cn("table-row-x focus-visible:outline-none", onRowClick && "cursor-pointer", rowClassName?.(row))}
                    style={{ height: rowHeight }}
                  >
                    {selectable && (
                      <td className="w-10 px-4">
                        <Checkbox label={`Select row ${key}`} hideLabel checked={selection.has(key)} onChange={(on) => setRowSelected(key, on)} disabled={!canSelect} />
                      </td>
                    )}
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={cn(
                          "px-4 py-2 tabular-nums text-text-primary",
                          col.align === "right" && "text-right",
                          col.align === "center" && "text-center"
                        )}
                      >
                        {col.render(row)}
                      </td>
                    ))}
                    {onRowClick && (
                      <td aria-hidden className="w-12 pr-3 text-right">
                        <span className="row-action relative ml-auto flex h-7 w-7 items-center justify-center">
                          <ChevronRight size="1rem" className="row-chevron text-text-tertiary" />
                          <span className="row-button absolute inset-0 flex items-center justify-center rounded-full bg-text-primary text-white">
                            <ArrowRight size="0.875rem" />
                          </span>
                        </span>
                      </td>
                    )}
                  </tr>
                  {expanded && (
                    <tr data-expanded-row={key}>
                      <td colSpan={colCount} className="border-b border-border bg-bg/60 px-4 py-4">
                        {renderExpanded!(row)}
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
          </tbody>
          {footer && !loading && (
            <tfoot className="sticky bottom-0 z-[1]">
              <tr className="bg-surface-1" data-testid="table-footer" style={{ height: density === "compact" ? "2.25rem" : "2.75rem" }}>
                {selectable && <td className="w-10 border-t border-border-strong px-4" />}
                {columns.map((col) => (
                  <td key={col.key} className={cn("border-t border-border-strong px-4 py-2 font-medium tabular-nums text-text-primary", col.align === "right" && "text-right", col.align === "center" && "text-center")}>
                    {footer[col.key] ?? null}
                  </td>
                ))}
                {onRowClick && <td aria-hidden className="border-t border-border-strong" />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {pageSize !== undefined && !loading && sorted.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
          <span className="text-[max(11px,0.75rem)] text-text-tertiary">
            Showing {formatNumber((currentPage - 1) * pageSize + 1)}–{formatNumber(Math.min(currentPage * pageSize, sorted.length))} of{" "}
            {formatNumber(sorted.length)}
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => goToPage(currentPage - 1)}
              disabled={currentPage <= 1}
              className="press h-8 rounded-[var(--radius-control)] bg-surface-1 px-3 text-[max(11px,0.75rem)] font-medium text-text-secondary shadow-[0_0_0_1px_var(--color-border-strong)] hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Prev
            </button>
            <span className="flex items-center gap-1.5 text-[max(11px,0.75rem)] text-text-tertiary">
              Page
              <input
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value.replace(/[^\d]/g, ""))}
                onBlur={() => goToPage(Number(pageInput) || 1)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") goToPage(Number(pageInput) || 1);
                }}
                aria-label="Jump to page"
                className="h-8 w-11 rounded-[var(--radius-control)] bg-surface-2 px-1.5 text-center text-[max(11px,0.75rem)] tabular-nums text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
              />
              of {formatNumber(totalPages)}
            </span>
            <button
              type="button"
              onClick={() => goToPage(currentPage + 1)}
              disabled={currentPage >= totalPages}
              className="press h-8 rounded-[var(--radius-control)] bg-surface-1 px-3 text-[max(11px,0.75rem)] font-medium text-text-secondary shadow-[0_0_0_1px_var(--color-border-strong)] hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Info icon beside a column header. A separate control from the sort button: the tooltip trigger is focusable and stops the click, so it never sorts. */
function ColumnInfo({ label, text }: { label: string; text: string }) {
  return (
    <span className="inline-flex" data-testid="column-info">
      <Tooltip title={label} label={text}>
        <Info size="0.6875rem" className="text-text-tertiary hover:text-text-secondary" aria-label={`About ${label}`} />
      </Tooltip>
    </span>
  );
}
