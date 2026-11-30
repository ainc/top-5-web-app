// AG Grid Community wrapper for a week's rows. Registered once when this
// module loads so the initial app download does not carry AG Grid.

import { AllCommunityModule, ModuleRegistry } from "ag-grid-community";
import { AgGridReact } from "ag-grid-react";
import { useMemo } from "react";
import { useBoard } from "./board";
import type { GridContext } from "./cells";
import { buildColumns, darkGridTheme, gridTheme } from "./columns";
import { dailyPoints, DEFAULT_RATES, personKey, weekPoints, type ScoreRates } from "./points";
import { useTheme } from "./theme";
import type { DayRow, GridRow } from "./types";

ModuleRegistry.registerModules([AllCommunityModule]);

// Attach daily and weekly totals so the grid can show them as ordinary columns.
export function toGridRows(rows: DayRow[], rates: ScoreRates = DEFAULT_RATES): GridRow[] {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const key = personKey(row);
    totals.set(key, (totals.get(key) ?? 0) + dailyPoints(row, rates));
  }
  return rows.map((row) => ({
    ...row,
    daily: dailyPoints(row, rates),
    week: totals.get(personKey(row)) ?? weekPoints(rows, personKey(row), rates),
  }));
}

type ScoreGridProps = {
  rows: DayRow[];
  canEdit: boolean;
  showWeek?: boolean;
  showPerson?: boolean;
  showGroup?: boolean;
  showDay?: boolean;
  height?: number | string;
  quickFilter?: string;
};

// key={selectedWeek} remounts the grid so a week change cannot leave stale checkboxes.
// Omitting height lets the grid grow to its rows. The dashboard uses that so one
// person's Monday–Friday stays together instead of scrolling inside a shared list.
export function ScoreGrid({
  rows,
  canEdit,
  showWeek = false,
  showPerson = true,
  showGroup,
  showDay = true,
  height,
  quickFilter,
}: ScoreGridProps) {
  const { onPatch, selectedWeek, rates, nicknames } = useBoard();
  const { theme } = useTheme();
  const gridRows = useMemo(() => toGridRows(rows, rates), [rates, rows]);
  const grouped = showGroup ?? rows.some((row) => row.team);
  const columnDefs = useMemo(
    () => buildColumns(showWeek, grouped, rates, showPerson, showDay, nicknames),
    [grouped, nicknames, rates, showDay, showPerson, showWeek],
  );
  const context = useMemo<GridContext>(() => ({ canEdit, onPatch }), [canEdit, onPatch]);

  return (
    <div className={height == null ? "grid-wrap grid-wrap-auto" : "grid-wrap"} key={selectedWeek} style={height == null ? undefined : { height }}>
      <AgGridReact<GridRow>
        theme={theme === "dark" ? darkGridTheme : gridTheme}
        rowData={gridRows}
        columnDefs={columnDefs}
        context={context}
        getRowId={(params) => params.data.id}
        defaultColDef={{ sortable: true, resizable: true, suppressMovable: true }}
        enableBrowserTooltips
        tooltipShowDelay={400}
        quickFilterText={quickFilter}
        domLayout={height == null ? "autoHeight" : "normal"}
        headerHeight={52}
        rowHeight={44}
        suppressCellFocus={!canEdit}
        onCellValueChanged={(event) => {
          if (!event.data || event.colDef.field !== "notes") return;
          onPatch(event.data.id, { notes: String(event.newValue ?? "") });
        }}
        stopEditingWhenCellsLoseFocus
      />
    </div>
  );
}
