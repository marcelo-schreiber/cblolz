// The answer's chart as Chart.js draws it: its data, its options and how tall it is.
import DataLabels from "chartjs-plugin-datalabels";
import Chart, { type ChartConfiguration, type Point, type Scale } from "chart.js/auto";
import {
  clock,
  columnLabel,
  compact,
  decimalsOf,
  dragonNames,
  formatCell,
  isTimeColumn,
  num,
  roleNames,
} from "../format";
import { asNumber, asText, type Cell, type ResolvedChart } from "./resolve";

/** A canvas cannot use CSS variables: the values of styles/tokens.css. */
export const COLORS = { text: "#f0e6d2", muted: "#b9b3a3", panel: "#0a1428", dark: "#010a13" };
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
/** So do the two sides. */
const SIDES: Record<string, string> = { azul: "#3aa0ff", vermelho: "#ff4655" };
/** Large areas of them are quieter. */
const PIE_SIDES: Record<string, string> = { "#3aa0ff": "#2f7fc4", "#ff4655": "#c93a4a" };
const ownColor = (name: string) =>
  DRAGONS[name] ?? SIDES[name.toLowerCase().replace(/^(lado|time) /, "")];
const color = (i: number) => SERIES[i % SERIES.length]!;

Chart.register(DataLabels);
Chart.defaults.set({
  animation: false,
  maintainAspectRatio: false,
  color: COLORS.muted,
  font: { family: "Rajdhani, sans-serif", size: 15, weight: 600 },
});
Chart.defaults.set("scale", { grid: { color: "#1e2328" }, border: { color: "#3c3c41" } });
Chart.defaults.set("plugins.datalabels", { display: false, font: { size: 15, weight: 700 } });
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
const MAX_UPRIGHT_BARS = 10;
const MAX_NAME = 20;
/** Up to this many points, each has its value or its name beside it. */
const MAX_LABELLED = 12;

type Side = "right" | "left" | "top" | "bottom";
/** Left, top, right and bottom, in pixels. */
type Box = [number, number, number, number];

/** A name on two lines, split at the space nearest its middle. */
function twoLines(name: string): string[] {
  if (name.includes("\n") || name.length <= 10) return name.split("\n");
  const middle = name.length / 2;
  const spaces = [...name.matchAll(/ /g)].map((m) => m.index);
  if (spaces.length === 0) return [name];
  const at = spaces.reduce((a, b) => (Math.abs(b - middle) < Math.abs(a - middle) ? b : a));
  return [name.slice(0, at), name.slice(at + 1)];
}

/** Where each point's name goes so that names cover neither points nor each other, in the order of
    the datasets (one point each). */
function freeSides(chart: Chart): Side[] {
  const points = chart.data.datasets.map(({ data }) => {
    const { x, y } = data[0] as Point;
    return {
      x: chart.scales.x!.getPixelForValue(x as number),
      y: chart.scales.y!.getPixelForValue(y as number),
    };
  });
  const taken: Box[] = points.map(({ x, y }) => [x - 8, y - 8, x + 8, y + 8]);
  return points.map(({ x, y }, i) => {
    const wide = chart.ctx.measureText(chart.data.datasets[i]!.label!).width + 8;
    const boxes: Record<Side, Box> = {
      right: [x + 9, y - 9, x + 9 + wide, y + 9],
      left: [x - 9 - wide, y - 9, x - 9, y + 9],
      top: [x - wide / 2, y - 28, x + wide / 2, y - 9],
      bottom: [x - wide / 2, y + 9, x + wide / 2, y + 28],
    };
    const { left, right, top, bottom } = chart.chartArea;
    const cost = (side: Side) => {
      const [x0, y0, x1, y1] = boxes[side];
      const outside = x0 < left || x1 > right + 20 || y0 < top || y1 > bottom;
      return (
        (outside ? 2 : 0) +
        taken.filter((b) => x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]).length
      );
    };
    const best = (Object.keys(boxes) as Side[]).reduce((a, b) => (cost(b) < cost(a) ? b : a));
    taken.push(boxes[best]);
    return best;
  });
}

/** Which of the names the sentence says first, or -1. */
function firstNamed(names: string[], answer: string): number {
  const at = names.map((n) => (n === "" ? -1 : answer.indexOf(n)));
  const said = at.filter((k) => k >= 0);
  return said.length > 0 ? at.indexOf(Math.min(...said)) : -1;
}

/**
 * @param narrow a phone's width: bars lie down and the pie's legend goes under it
 * @param answer its sentence: the bar or the point it names first stands out
 * @returns the height of the whole chart in CSS pixels, and what Chart.js needs
 */
export function drawing(
  { type, columns, rows, x, y, series }: ResolvedChart,
  narrow: boolean,
  answer = "",
): { height: number; config: ChartConfiguration } {
  const title = (column: number) => columnLabel(columns[column]!);
  /** Seconds of game time read as m:ss ("14:24", not "864"). */
  const isTime = (column: number) => isTimeColumn(columns[column]!);
  const decimals = columns.map((_, i) => decimalsOf(rows.map((row) => row[i])));
  const value = (column: number, v: Cell | undefined) =>
    typeof v !== "number" ? "—" : isTime(column) ? clock(v) : num(v, decimals[column]);
  // Years and splits along x are names more than amounts: no thousands separator.
  const place = (v: number, places = 0) =>
    isTime(x) ? clock(v) : places > 0 ? num(v, places) : formatCell(v);
  // hasOwn: a cell may say "constructor", which every object has.
  const name = (v: Cell | undefined) =>
    Object.hasOwn(roleNames, asText(v)) ? roleNames[asText(v)]! : asText(v);
  const names = rows.map((row) => name(row[x]));
  const amount = (row: Cell[] | undefined, column: number) =>
    row?.[column] == null ? null : asNumber(row[column]);
  /** Every label of an axis shows as many decimals. */
  const axis = (column: number, text: (v: number, places: number) => string) => ({
    title: { display: true, text: title(column) },
    ticks: {
      precision: rows.every((row) => Number.isInteger(row[column] ?? 0)) ? 0 : undefined,
      callback: (v: string | number, _: number, all: { value: number }[]) =>
        text(Number(v), decimalsOf(all.map((tick) => tick.value))),
    },
  });
  const amounts = {
    ...axis(y[0]!, (v, places) => (isTime(y[0]!) ? clock(v) : compact(v, places))),
    ...(y.length > 1 ? { title: { display: false } } : {}),
  };

  if (type === "pie") {
    const values = rows.map((row) => asNumber(row[y[0]!]));
    const total = values.reduce((a, b) => a + b, 0);
    /** Slices with room for their own name need no legend. */
    const direct = rows.length <= 4 && values.every((v) => v / total >= 0.2);
    const slices = names.map(
      (n, i) => `${n}: ${value(y[0]!, values[i])} · ${Math.round((values[i]! / total) * 100)}%`,
    );
    return {
      height: narrow ? 300 + rows.length * 28 : 290,
      config: {
        type,
        data: {
          labels: slices,
          datasets: [
            {
              data: values,
              backgroundColor: names.map(
                (n, i) => PIE_SIDES[ownColor(n) ?? ""] ?? ownColor(n) ?? color(i),
              ),
              borderColor: COLORS.panel,
              borderWidth: 3,
            },
          ],
        },
        options: {
          plugins: {
            // Thin slices have no room: the legend says every value.
            datalabels: {
              display: ({ dataIndex }) => values[dataIndex]! / total >= 0.08,
              color: ({ dataIndex }) =>
                PIE_SIDES[ownColor(names[dataIndex]!) ?? ""] ? "#ffffff" : COLORS.dark,
              font: { size: 18, weight: 700 },
              textAlign: "center",
              formatter: (v, { dataIndex: i }) => {
                const share = `${Math.round((v / total) * 100)}%`;
                return direct ? [names[i]!, `${value(y[0]!, v)} · ${share}`] : share;
              },
            },
            legend: {
              display: !direct,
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
    const lead = firstNamed(names, answer);
    /** Side colors stay as they are; otherwise the rest steps back from the one named. */
    const fill = (n: string, k: number, i: number) =>
      `${ownColor(n) ?? color(k)}${lead < 0 || ownColor(n) ? "88" : i === lead ? "" : "55"}`;
    const across = lying ? "y" : "x";
    return {
      height: lying ? rows.length * (y.length * 22 + 14) + (many ? 90 : 60) : 310,
      config: {
        type,
        data: {
          labels: names.map((n) => (lying ? short(n.replace("\n", " ")) : twoLines(n))),
          datasets: y.map((column, k) => ({
            label: title(column),
            data: rows.map((row) => amount(row, column)),
            backgroundColor: many ? color(k) : names.map((n, i) => fill(n, k, i)),
            borderColor: many ? color(k) : names.map((n) => ownColor(n) ?? color(k)),
            borderWidth: 1,
            maxBarThickness: 84,
            categoryPercentage: 0.86,
          })),
        },
        options: {
          indexAxis: across,
          // Room for the longest bar's value.
          layout: { padding: lying ? { right: 28 } : { top: 8 } },
          interaction: { mode: "index", axis: across, intersect: false },
          scales: {
            // Names, not a scale: no lines between them.
            [across]: {
              grid: { display: false },
              ticks: { color: COLORS.text, autoSkip: false, maxRotation: 0 },
            },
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
  /** Points with a name each: written beside them, in one color, instead of a legend to look up. */
  const direct =
    !line &&
    series !== null &&
    rows.length <= MAX_LABELLED &&
    groups.every((g) => g.rows.length === 1);
  // Every line has every x, so the same index is the same place in all of them.
  const xs = [...new Set(rows.map((row) => asNumber(row[x])))].sort((a, b) => a - b);
  // A small change must not look like a fall: the scale spans at least 15% of the largest amount.
  const heights = groups.flatMap((g) => g.rows.map((row) => asNumber(row[g.column])));
  const [low, high] = [Math.min(...heights), Math.max(...heights)];
  const pad = Math.max(0, 0.15 * Math.max(Math.abs(low), Math.abs(high)) - (high - low)) / 2;
  const span = line && pad > 0 ? { suggestedMin: low - pad, suggestedMax: high + pad } : {};
  // Few enough places: each is a tick, with room at both ends for the values of the first and last.
  const room = (xs.at(-1)! - xs[0]!) * 0.05;
  const ends =
    line && xs.length > 1 && xs.length <= MAX_LABELLED
      ? {
          min: xs[0]! - room,
          max: xs.at(-1)! + room,
          afterBuildTicks: (scale: Scale) => {
            scale.ticks = xs.map((at) => ({ value: at }));
          },
        }
      : {};
  const lineOf = ({ column, rows }: (typeof groups)[number]) =>
    xs.map((at) => ({
      x: at,
      y: amount(
        rows.find((row) => asNumber(row[x]) === at),
        column,
      ),
    }));
  return {
    height: 310,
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
          backgroundColor: color(direct ? 0 : k),
          borderColor: line ? color(k) : COLORS.dark,
          pointBackgroundColor: color(direct ? 0 : k),
          pointStyle: line || direct ? "circle" : SHAPES[k % SHAPES.length]!,
          pointRadius: line ? 4 : 7,
          pointHoverRadius: 9,
          pointHoverBorderColor: COLORS.text,
          spanGaps: true,
        })),
      },
      options: {
        interaction: { mode: line ? "index" : "nearest", intersect: false },
        layout: { padding: { top: 8, right: 24 } },
        scales: {
          x: { type: "linear", ...axis(x, place), ...ends, ...(direct ? { grace: "6%" } : {}) },
          y: { ...amounts, ...span, grace: "12%" },
        },
        plugins: {
          legend: { display: several && !direct },
          datalabels: {
            display: direct ? true : line && !several && xs.length <= MAX_LABELLED ? "auto" : false,
            align: direct ? ({ chart, datasetIndex }) => freeSides(chart)[datasetIndex]! : "top",
            offset: 6,
            color: COLORS.text,
            formatter: (v: Point, { datasetIndex }) =>
              direct ? groups[datasetIndex]!.label : value(y[0]!, v.y),
          },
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
