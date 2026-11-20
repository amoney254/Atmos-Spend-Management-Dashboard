import { navState, routerMock } from "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { PropertiesView, PROPERTY_COLUMN_INFO } from "@/components/properties/properties-view";
import { renderHook } from "@testing-library/react";
import { usePropertyRows } from "@/components/properties/use-property-data";

function propertyRowsSnapshot() {
  return renderHook(usePropertyRows).result.current.rows;
}

const HEADERS = ["Property", "Location", "Spend", "Cost per occupied room", "Needs attention", "Current"];
const INFO = [PROPERTY_COLUMN_INFO.property, PROPERTY_COLUMN_INFO.location, PROPERTY_COLUMN_INFO.spark.mtd, PROPERTY_COLUMN_INFO.cpor, PROPERTY_COLUMN_INFO.attention, PROPERTY_COLUMN_INFO.current];

/** The header's label: the sort button's text. */
const headerLabel = (h: HTMLElement) => (h.querySelector("button")?.textContent ?? h.textContent ?? "").trim();
function infoText(columnIndex: number) {
  const h = within(table()).getAllByRole("columnheader")[columnIndex];
  const trigger = within(h).getByTestId("column-info").firstElementChild as HTMLElement;
  fireEvent.focus(trigger);
  const text = screen.getByRole("tooltip").textContent;
  fireEvent.blur(trigger);
  return text;
}

function table() {
  return screen.getByRole("table", { name: "Properties" });
}
function bodyRows() {
  return within(table()).getAllByRole("row").filter((r) => r.closest("tbody"));
}
const money = (s: string) => Number(s.replace(/[^0-9.]/g, ""));

describe("Properties list", () => {
  beforeEach(() => {
    cleanup();
    routerMock.push.mockClear();
    navState.pathname = "/properties";
    navState.search = "";
  });

  it("has exactly six columns in order, each with an info icon and its tooltip text", () => {
    render(<PropertiesView />);
    const headers = within(table()).getAllByRole("columnheader");
    expect(headers.map(headerLabel)).toEqual(HEADERS);
    headers.forEach((h, i) => {
      const trigger = within(h).getByTestId("column-info").firstElementChild as HTMLElement;
      fireEvent.focus(trigger);
      expect(screen.getByRole("tooltip")).toHaveTextContent(INFO[i]);
      fireEvent.blur(trigger);
    });
  });

  it("the Spend header has an MTD / 12 mo control, MTD by default", () => {
    render(<PropertiesView />);
    const spend = within(table()).getAllByRole("columnheader")[2];
    const group = within(spend).getByRole("radiogroup", { name: "Spend view" });
    expect(within(group).getByRole("radio", { name: "MTD" })).toHaveAttribute("aria-checked", "true");
    expect(within(group).getByRole("radio", { name: "12 mo" })).toHaveAttribute("aria-checked", "false");
    for (const s of screen.getAllByTestId("spend-spark")) expect(s).toHaveAttribute("data-view", "mtd");
    expect(screen.getAllByTestId("sparkline-reference").length).toBeGreaterThanOrEqual(12);
  });

  it("clicking 12 mo changes every row, the total row and the info text, without sorting", () => {
    render(<PropertiesView />);
    expect(infoText(2)).toContain(PROPERTY_COLUMN_INFO.spark.mtd);
    fireEvent.click(screen.getByRole("radio", { name: "12 mo" }));
    const sparks = screen.getAllByTestId("spend-spark");
    expect(sparks).toHaveLength(13);
    for (const s of sparks) {
      expect(s).toHaveAttribute("data-view", "12mo");
      expect(s).toHaveAccessibleName("Show month-to-date spend");
    }
    expect(infoText(2)).toContain(PROPERTY_COLUMN_INFO.spark["12mo"]);
    expect(within(table()).getAllByRole("columnheader")[5]).toHaveAttribute("aria-sort", "descending");
    expect(navState.search).toContain("spend=12mo");
  });

  it("arrow keys switch the view", () => {
    render(<PropertiesView />);
    fireEvent.keyDown(screen.getByRole("radiogroup", { name: "Spend view" }), { key: "ArrowRight" });
    expect(screen.getByRole("radio", { name: "12 mo" })).toHaveAttribute("aria-checked", "true");
  });

  it("clicking a sparkline switches the view and does not open the property", () => {
    render(<PropertiesView />);
    const first = screen.getAllByTestId("spend-spark")[0];
    expect(first).toHaveAccessibleName("Show 12-month spend");
    fireEvent.click(first);
    expect(routerMock.push).not.toHaveBeenCalled();
    for (const s of screen.getAllByTestId("spend-spark")) expect(s).toHaveAttribute("data-view", "12mo");
  });

  it("?spend=12mo loads in the 12 mo view", () => {
    navState.search = "spend=12mo";
    render(<PropertiesView />);
    expect(screen.getByRole("radio", { name: "12 mo" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getAllByTestId("spend-spark")[0]).toHaveAttribute("data-view", "12mo");
  });

  it("sorting Spend uses the active view's comparison value", () => {
    render(<PropertiesView />);
    const rows = propertyRowsSnapshot();
    const sortBySpend = () => fireEvent.click(within(within(table()).getAllByRole("columnheader")[2]).getByRole("button", { name: /^Spend/ }));
    const names = () => bodyRows().map((r) => within(r).getAllByRole("link")[0].textContent);
    sortBySpend();
    const desc = (k: (r: (typeof rows)[number]) => number) => [...rows].sort((a, b) => k(b) - k(a)).map((r) => r.p.name);
    const firstClick = names();
    expect([desc((r) => r.pace.vsPacePct), [...desc((r) => r.pace.vsPacePct)].reverse()]).toContainEqual(firstClick);
    fireEvent.click(screen.getByRole("radio", { name: "12 mo" }));
    const after = names();
    expect([desc((r) => r.series.vsTrendPct), [...desc((r) => r.series.vsTrendPct)].reverse()]).toContainEqual(after);
  });

  it("defaults to Current descending, and clicking an info icon does not change the sort", () => {
    render(<PropertiesView />);
    const current = () => bodyRows().map((r) => money(within(r).getAllByRole("cell")[5].textContent!.split("$")[1].split(/[↑↓+−-]/)[0]));
    const before = current();
    expect([...before].sort((a, b) => b - a)).toEqual(before);
    expect(within(table()).getAllByRole("columnheader")[5]).toHaveAttribute("aria-sort", "descending");
    const info = within(within(table()).getAllByRole("columnheader")[0]).getByTestId("column-info").firstElementChild as HTMLElement;
    fireEvent.click(info);
    expect(within(table()).getAllByRole("columnheader")[5]).toHaveAttribute("aria-sort", "descending");
    expect(within(table()).getAllByRole("columnheader")[0]).not.toHaveAttribute("aria-sort");
  });

  it("clicking a row opens /properties/{code}", () => {
    render(<PropertiesView />);
    const row = bodyRows().find((r) => r.textContent?.includes("Hotelify Midtown"))!;
    fireEvent.click(within(row).getByText("New York, NY"));
    expect(routerMock.push).toHaveBeenCalledWith("/properties/NYC-MID");
    expect(within(row).getByRole("link", { name: "Hotelify Midtown" })).toHaveAttribute("href", "/properties/NYC-MID");
  });

  it("search filters rows and relabels the total row", () => {
    render(<PropertiesView />);
    expect(screen.getByTestId("total-label")).toHaveTextContent("Portfolio · 12 properties");
    cleanup();
    navState.search = "q=midtown";
    render(<PropertiesView />);
    expect(bodyRows()).toHaveLength(1);
    expect(screen.getByTestId("total-label")).toHaveTextContent("Total · 1 properties");
    expect(screen.getByText("1 of 12 properties · Spend across invoices, card and expenses.")).toBeInTheDocument();
  });

  it("shows the empty state when filters match nothing", () => {
    navState.search = "q=zzz";
    render(<PropertiesView />);
    expect(screen.getByText("No properties match these filters")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeInTheDocument();
  });
});
