// Bangladesh Air Quality Forecast, by Ishmam Ahmed (https://github.com/Ishmam0Ahmed)
//
// A small dependency-free SVG time-series chart with a hover readout.

const SVG_NS = "http://www.w3.org/2000/svg";
const TZ = "Asia/Dhaka";

const el = (name, attrs = {}) => {
  const node = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};

export function niceStep(range, targetTicks = 5) {
  const raw = range / targetTicks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10;
  return step * mag;
}

const dayLabel = (t) =>
  new Date(t * 1000).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", timeZone: TZ });

const dayNumber = (t) => new Date(t * 1000).toLocaleDateString("en-GB", { day: "numeric", timeZone: TZ });

export const hourLabel = (t) =>
  new Date(t * 1000).toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TZ,
  });

/**
 * series: [{ name, className, points: [{ t, v }] }]
 * options: { now, guideline, guidelineLabel, offset, unit }
 */
export function renderChart(container, series, options) {
  const { now, guideline, guidelineLabel, offset, unit = "µg/m³" } = options;
  container.replaceChildren();

  const width = Math.max(320, container.clientWidth);
  const height = width < 560 ? 280 : 360;
  const m = { top: 30, right: 16, bottom: 34, left: 44 };
  const iw = width - m.left - m.right;
  const ih = height - m.top - m.bottom;

  const all = series.flatMap((s) => s.points).filter((p) => Number.isFinite(p.v));
  const t0 = Math.min(...all.map((p) => p.t));
  const t1 = Math.max(...all.map((p) => p.t));
  const vMax = Math.max(guideline * 1.2, ...all.map((p) => p.v)) * 1.08;
  const step = niceStep(vMax);
  const yTop = Math.ceil(vMax / step) * step;

  const x = (t) => m.left + ((t - t0) / (t1 - t0)) * iw;
  const y = (v) => m.top + ih - (v / yTop) * ih;

  const svg = el("svg", { viewBox: `0 0 ${width} ${height}`, width, height, class: "chart-svg" });

  // Horizontal grid and y labels
  for (let v = 0; v <= yTop + 1e-9; v += step) {
    svg.append(el("line", { x1: m.left, x2: width - m.right, y1: y(v), y2: y(v), class: "grid" }));
    const label = el("text", { x: m.left - 8, y: y(v) + 4, class: "tick", "text-anchor": "end" });
    label.textContent = Math.round(v);
    svg.append(label);
  }
  const unitLabel = el("text", { x: m.left, y: m.top - 14, class: "tick unit" });
  unitLabel.textContent = unit;
  svg.append(unitLabel);

  // Day ticks at local midnight; labels shorten or thin out on narrow screens
  const dayPx = (86400 / (t1 - t0)) * iw;
  const every = dayPx < 30 ? 2 : 1;
  const firstMidnight = Math.ceil((t0 + offset) / 86400) * 86400 - offset;
  let n = 0;
  for (let t = firstMidnight; t <= t1; t += 86400, n++) {
    svg.append(el("line", { x1: x(t), x2: x(t), y1: m.top, y2: m.top + ih, class: "grid day" }));
    if (n % every === 0 && x(t) < width - m.right - 20) {
      const label = el("text", { x: x(t) + 4, y: height - 12, class: "tick" });
      label.textContent = dayPx >= 62 ? dayLabel(t) : dayNumber(t);
      svg.append(label);
    }
  }

  // WHO guideline
  svg.append(el("line", { x1: m.left, x2: width - m.right, y1: y(guideline), y2: y(guideline), class: "guideline" }));
  const gl = el("text", { x: m.left + 6, y: y(guideline) - 6, class: "guideline-label" });
  gl.textContent = guidelineLabel;
  svg.append(gl);

  // Now marker
  svg.append(el("line", { x1: x(now), x2: x(now), y1: m.top, y2: m.top + ih, class: "now" }));
  const nl = el("text", { x: x(now) + 5, y: m.top + 12, class: "now-label" });
  nl.textContent = "Now";
  svg.append(nl);

  // Series
  for (const s of series) {
    let d = "";
    let pen = false;
    for (const p of s.points) {
      if (!Number.isFinite(p.v)) {
        pen = false;
        continue;
      }
      d += `${pen ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`;
      pen = true;
    }
    svg.append(el("path", { d, class: `series ${s.className}` }));
  }

  // Hover readout
  const cursor = el("line", { y1: m.top, y2: m.top + ih, class: "cursor", visibility: "hidden" });
  svg.append(cursor);
  const readout = document.createElement("div");
  readout.className = "readout";
  readout.hidden = true;

  const times = [...new Set(all.map((p) => p.t))].sort((a, b) => a - b);
  const lookup = series.map((s) => new Map(s.points.map((p) => [p.t, p.v])));

  const show = (clientX) => {
    const rect = svg.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * width;
    const t = t0 + ((px - m.left) / iw) * (t1 - t0);
    let best = times[0];
    for (const tt of times) if (Math.abs(tt - t) < Math.abs(best - t)) best = tt;
    cursor.setAttribute("x1", x(best));
    cursor.setAttribute("x2", x(best));
    cursor.setAttribute("visibility", "visible");

    const rows = series
      .map((s, i) => [s, lookup[i].get(best)])
      .filter(([, v]) => Number.isFinite(v))
      .map(([s, v]) => `<li class="${s.className}"><span>${s.name}</span> <b>${Math.round(v)}</b></li>`)
      .join("");
    readout.innerHTML = `<p>${hourLabel(best)}</p><ul>${rows}</ul>`;
    readout.hidden = false;
    const left = (x(best) / width) * rect.width;
    readout.style.left = `${Math.min(Math.max(left, 90), rect.width - 90)}px`;
  };
  const hide = () => {
    cursor.setAttribute("visibility", "hidden");
    readout.hidden = true;
  };

  svg.addEventListener("pointermove", (e) => show(e.clientX));
  svg.addEventListener("pointerdown", (e) => show(e.clientX));
  svg.addEventListener("pointerleave", hide);

  container.append(svg, readout);
}
