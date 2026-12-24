// The answer's chart as Chart.js draws it: its data, its options and how tall it is.
import DataLabels from "chartjs-plugin-datalabels";
import Chart, { type ChartConfiguration, type Point } from "chart.js/auto";
import { clock, columnLabel, compact, dragonNames, formatCell, num, roleNames } from "../format";
import { asNumber, asText, type Cell, type ResolvedChart } from "./resolve";

/** A canvas cannot use CSS variables: the values of styles/tokens.css. */
export const COLORS = { text: "#f0e6d2", muted: "#a09b8c", panel: "#0a1428", dark: "#010a13" };
/** Never blue or red, the sides' colors: a series is not mistaken for a side (DESIGN.md). */
const SERIES = ["#0ac8b9", "#c8aa6e", "#b48cff", "#f0e6d2", "#e879f9", "#fb923c", "#a3e635"];
/** Scatter series differ by shape as well as color (WCAG 1.4.1). */
const SHAPES = ["circle", "rect", "rectRot", "triangle", "rectRounded"] as const;
/** A dragon keeps its color. */
const DRAGONS: Record<string, string> = {
  [dragonNames.Mountain!]: "#c08a4a",
  [dragonNames.Cloud!]: "#b9d8f0",
  [dragonNames.Infernal!]: "#ff6a2f",
  [dragonNames.Ocean!]: "#2fb5ff",
  [dragonNames.Hextech!]: "#4fe0d0",
  [dragonNames.Chemtech!]: "#8ad13b",
  [dragonNames.Elder!]: "#c9b6ff",
};
const color = (i: number) => SERIES[i % SERIES.length]!;

Chart.register(DataLabels);
Chart.defaults.set({
  animation: false,
  maintainAspectRatio: false,
  color: COLORS.muted,
  font: { family: "Rajdhani, sans-serif", size: 14, weight: 600 },
});
Chart.defaults.set("scale", { grid: { color: "#1e2328" }, border: { color: "#3c3c41" } });
Chart.defaults.set("plugins.datalabels", { display: false });
// It only names the series: a click must not hide one (the keyboard could not undo it).
Chart.defaults.set("plugins.legend", { onClick: () => {} });
Chart.defaults.set("plugins.legend.labels", {
  usePointStyle: true,
  boxWidth: 10,
  boxHeight: 10,
  color: COLORS.text,
});
Chart.defaults.set("plugins.tooltip", {
  backgroundColor: COLORS.panel,
  borderColor: "#785a28",
  borderWidth: 1,
  cornerRadius: 0,
  padding: 10,
  displayColors: false,
});

/** With more bars or a longer name, names under the bars collide: the bars lie down. */
const MAX_UPRIGHT_BARS = 12;
const MAX_NAME = 20;

/**
 * @param narrow a phone's width: bars lie down and the pie's legend goes under it
 * @returns the height of the whole chart in CSS pixels, and what Chart.js needs
 */
export function drawing(
  { type, columns, rows, x, y, series }: ResolvedChart,
  narrow: boolean,
): { height: number; config: ChartConfiguration } {
  const title = (column: number) => columnLabel(columns[column]!);
  /** Seconds of game time read as m:ss ("14:24", not "864"). */
  const isTime = (column: number) => /segundo|second/i.test(columns[column]!);
  const value = (column: number, v: Cell | undefined) =>
    typeof v !== "number" ? "—" : isTime(column) ? clock(v) : num(v);
  // Years and splits along x are names more than amounts: no thousands separator.
  const place = (v: number) => (isTime(x) ? clock(v) : formatCell(v));
  const name = (v: Cell | undefined) => roleNames[asText(v)] ?? asText(v);
  const names = rows.map((row) => name(row[x]));
  const amount = (row: Cell[] | undefined, column: number) =>
    row?.[column] == null ? null : asNumber(row[column]);
  const axis = (column: number, text: (v: number) => string) => ({
    title: { display: true, text: title(column) },
    ticks: {
      precision: rows.every((row) => Number.isInteger(row[column] ?? 0)) ? 0 : undefined,
      callback: (v: string | number) => text(Number(v)),
    },
  });
  const amounts = {
    ...axis(y[0]!, (v) => (isTime(y[0]!) ? clock(v) : compact(v))),
    ...(y.length > 1 ? { title: { display: false } } : {}),
  };

  if (type === "pie") {
    const values = rows.map((row) => asNumber(row[y[0]!]));
    const total = values.reduce((a, b) => a + b, 0);
    const slices = names.map(
      (n, i) => `${n}: ${value(y[0]!, values[i])} · ${Math.round((values[i]! / total) * 100)}%`,
    );
    return {
      height: narrow ? 300 + rows.length * 28 : 320,
      config: {
        type,
        data: {
          labels: slices,
          datasets: [
            {
              data: values,
              backgroundColor: names.map((n, i) => DRAGONS[n] ?? color(i)),
              borderColor: COLORS.dark,
            },
          ],
        },
        options: {
          plugins: {
            legend: {
              position: narrow ? "bottom" : "right",
              labels: { pointStyle: "rectRot", padding: 14, font: { size: 16 } },
            },
            tooltip: { callbacks: { title: () => "", label: (item) => slices[item.dataIndex]! } },
          },
        },
      },
    };
  }

  if (type === "bar") {
    const many = y.length > 1;
    const long = names.some((n) => n.split("\n").some((line) => line.length > MAX_NAME));
    const lying = narrow || long || rows.length * y.length > MAX_UPRIGHT_BARS;
    const short = (n: string) => (n.length > MAX_NAME ? `${n.slice(0, MAX_NAME - 1)}…` : n);
    const across = lying ? "y" : "x";
    return {
      height: lying ? rows.length * (y.length * 22 + 14) + (many ? 90 : 60) : 340,
      config: {
        type,
        data: {
          labels: names.map((n) => (lying ? short(n.replace("\n", " ")) : n.split("\n"))),
          datasets: y.map((column, k) => ({
            label: title(column),
            data: rows.map((row) => amount(row, column)),
            backgroundColor: many ? color(k) : `${color(k)}55`,
            borderColor: color(k),
            borderWidth: 1,
            maxBarThickness: 60,
          })),
        },
        options: {
          indexAxis: across,
          interaction: { mode: "index", axis: across, intersect: false },
          scales: {
            // Names, not a scale: no lines between them.
            [across]: { grid: { display: false }, ticks: { color: COLORS.text, autoSkip: false } },
            [lying ? "x" : "y"]: { ...amounts, grace: "8%" },
          },
          plugins: {
            legend: { display: many },
            // Every bar carries its value, so the chart reads without hovering.
            datalabels: {
              display: true,
              anchor: "end",
              align: "end",
              offset: 2,
              color: COLORS.text,
              formatter: (v, { datasetIndex }) => value(y[datasetIndex]!, v),
            },
            tooltip: {
              callbacks: {
                title: ([item]) => names[item?.dataIndex ?? 0]!.replace("\n", " "),
                label: ({ datasetIndex: k, dataIndex }) =>
                  `${title(y[k]!)}: ${value(y[k]!, rows[dataIndex]![y[k]!])}`,
              },
            },
          },
        },
      },
    };
  }

  // Lines and points: one dataset per value of the series column, or per y column.
  const groups =
    series === null
      ? y.map((column) => ({ label: title(column), column, rows }))
      : [...new Set(rows.map((row) => asText(row[series])))].map((s) => ({
          label: name(s),
          column: y[0]!,
          rows: rows.filter((row) => asText(row[series]) === s),
        }));
  const several = groups.length > 1;
  const line = type === "line";
  // Every line has every x, so the same index is the same place in all of them.
  const xs = [...new Set(rows.map((row) => asNumber(row[x])))].sort((a, b) => a - b);
  const lineOf = ({ column, rows }: (typeof groups)[number]) =>
    xs.map((at) => ({
      x: at,
      y: amount(
        rows.find((row) => asNumber(row[x]) === at),
        column,
      ),
    }));
  return {
    height: 340,
    config: {
      type,
      data: {
        datasets: groups.map((group, k) => ({
          label: group.label,
          data: (line
            ? lineOf(group)
            : group.rows.map((row) => ({
                x: asNumber(row[x]),
                y: asNumber(row[group.column]),
              }))) as Point[],
          backgroundColor: line ? `${color(k)}22` : color(k),
          borderColor: line ? color(k) : COLORS.dark,
          pointBackgroundColor: color(k),
          pointStyle: line ? "circle" : SHAPES[k % SHAPES.length]!,
          pointRadius: line ? 3 : 7,
          pointHoverRadius: 9,
          pointHoverBorderColor: COLORS.text,
          fill: line && !several ? "start" : false,
          spanGaps: true,
        })),
      },
      options: {
        interaction: { mode: line ? "index" : "nearest", intersect: false },
        scales: { x: { type: "linear", ...axis(x, place) }, y: amounts },
        plugins: {
          legend: { display: several },
          tooltip: {
            callbacks: {
              title: ([item]) => {
                if (line) return `${title(x)} ${place(item?.parsed.x ?? 0)}`;
                return series === null ? "" : groups[item?.datasetIndex ?? 0]!.label;
              },
              label: ({ datasetIndex, parsed }) => {
                const { column, label } = groups[datasetIndex]!;
                const said = value(column, parsed.y);
                if (line) return `${label}: ${said}`;
                return [`${title(x)}: ${place(parsed.x!)}`, `${title(column)}: ${said}`];
              },
            },
          },
        },
      },
    },
  };
}
