// Bangladesh Air Quality Forecast, by Ishmam Ahmed (https://github.com/Ishmam0Ahmed)

import { fetchAirQuality } from "./api.js";
import { forecast, backtest, HORIZON } from "./model.js";
import { usAqiCategory, whoMultiple, hazeLevel, WHO_24H_PM25 } from "./aqi.js";
import { renderChart, hourLabel } from "./chart.js";

const CITIES = [
  { id: "dhaka", name: "Dhaka", lat: 23.8103, lon: 90.4125 },
  { id: "chattogram", name: "Chattogram", lat: 22.3569, lon: 91.7832 },
  { id: "khulna", name: "Khulna", lat: 22.8456, lon: 89.5403 },
  { id: "rajshahi", name: "Rajshahi", lat: 24.3745, lon: 88.6042 },
  { id: "sylhet", name: "Sylhet", lat: 24.8949, lon: 91.8687 },
  { id: "barishal", name: "Barishal", lat: 22.701, lon: 90.3535 },
  { id: "rangpur", name: "Rangpur", lat: 25.7439, lon: 89.2752 },
  { id: "mymensingh", name: "Mymensingh", lat: 24.7471, lon: 90.4203 },
];

const $ = (id) => document.getElementById(id);
const fmt = (v) => (Number.isFinite(v) ? Math.round(v).toString() : "–");
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

let current = null;
let controller = null;

function cityFromUrl() {
  const id = new URLSearchParams(location.search).get("city");
  return CITIES.find((c) => c.id === id) ?? CITIES[0];
}

function setupPicker(selected) {
  const select = $("city");
  for (const c of CITIES) select.add(new Option(c.name, c.id, false, c.id === selected.id));
  select.addEventListener("change", () => {
    const city = CITIES.find((c) => c.id === select.value);
    const url = new URL(location.href);
    url.searchParams.set("city", city.id);
    history.replaceState(null, "", url);
    load(city);
  });
}

function renderHeadline(city, data) {
  const { pm25, usAqi, last } = data;
  const now = pm25[last];
  const day = pm25.slice(last - 23, last + 1).filter(Number.isFinite);
  const dayMean = mean(day);
  const multiple = whoMultiple(dayMean);

  $("headline").textContent = `${city.name} is breathing ${fmt(now)} µg/m³ of fine particles right now.`;
  $("subline").textContent =
    multiple >= 1.05
      ? `Over the past 24 hours the average was ${fmt(dayMean)} µg/m³, ${multiple.toFixed(1)} times the WHO guideline of ${WHO_24H_PM25}.`
      : `Over the past 24 hours the average was ${fmt(dayMean)} µg/m³, within the WHO guideline of ${WHO_24H_PM25}.`;
  $("updated").textContent = `Estimate for ${hourLabel(data.time[last])}, Dhaka time.`;

  const cat = usAqiCategory(usAqi[last]);
  const chip = $("aqi-chip");
  chip.textContent = cat ? cat.label : "Not available";
  chip.style.setProperty("--chip", cat ? cat.color : "transparent");
  chip.style.setProperty("--chip-ink", cat ? cat.ink : "inherit");
  $("aqi-value").textContent = fmt(usAqi[last]);

  document.documentElement.style.setProperty("--haze", hazeLevel(now).toFixed(3));
}

function renderForecast(data, preds) {
  const { time, last } = data;
  let peak = 0;
  preds.forEach((v, i) => (v > preds[peak] ? (peak = i) : null));
  $("peak-value").textContent = fmt(preds[peak]);
  $("peak-time").textContent = `around ${hourLabel(time[last] + (peak + 1) * 3600)}`;
}

function drawChart(data, preds) {
  const { time, pm25, last, offset } = data;
  const start = Math.max(0, last - 7 * 24);
  const observed = [];
  for (let i = start; i <= last; i++) observed.push({ t: time[i], v: pm25[i] });

  const model = [{ t: time[last], v: pm25[last] }];
  preds.forEach((v, i) => model.push({ t: time[last] + (i + 1) * 3600, v }));

  const cams = [{ t: time[last], v: pm25[last] }];
  for (let i = last + 1; i <= Math.min(last + HORIZON, time.length - 1); i++) cams.push({ t: time[i], v: pm25[i] });

  renderChart(
    $("chart"),
    [
      { name: "Past week", className: "observed", points: observed },
      { name: "CAMS forecast", className: "cams", points: cams },
      { name: "This model", className: "model", points: model },
    ],
    { now: time[last], guideline: WHO_24H_PM25, guidelineLabel: "WHO 24-hour guideline", offset }
  );
}

function renderBacktest(result) {
  const { model, seasonalNaive, persistence } = result.mae;
  const gain = 1 - model / seasonalNaive;
  const days = Math.round(result.hours / HORIZON);
  $("bt-summary").textContent =
    gain > 0
      ? `Over the last ${days} days, the model's 24-hour forecasts were off by ${model.toFixed(1)} µg/m³ on average: ${Math.round(gain * 100)}% less error than repeating the same hours from the day before.`
      : `Over the last ${days} days, the model's 24-hour forecasts were off by ${model.toFixed(1)} µg/m³ on average, no better than repeating the same hours from the day before. Unusual weather can do that.`;
  $("bt-model").textContent = model.toFixed(1);
  $("bt-naive").textContent = seasonalNaive.toFixed(1);
  $("bt-persist").textContent = persistence.toFixed(1);
  $("bt-table").hidden = false;
}

function showError(city, err) {
  document.body.classList.remove("loading");
  $("headline").textContent = `The air quality data for ${city.name} didn't load.`;
  $("subline").textContent = `${err.message} Check your connection, then try again.`;
  $("retry").hidden = false;
}

async function load(city) {
  current = city;
  controller?.abort();
  controller = new AbortController();
  document.body.classList.add("loading");
  $("retry").hidden = true;
  $("headline").textContent = `Loading the air in ${city.name}…`;
  $("subline").textContent = "";
  $("bt-summary").textContent = "Testing the model on the last 14 days…";
  $("bt-table").hidden = true;

  let data;
  try {
    data = await fetchAirQuality(city, { signal: controller.signal });
  } catch (err) {
    if (err.name !== "AbortError") showError(city, err);
    return;
  }
  if (current !== city) return;

  const preds = forecast(data.pm25, data.hours, data.last);
  renderHeadline(city, data);
  renderForecast(data, preds);
  drawChart(data, preds);
  document.body.classList.remove("loading");

  // The backtest retrains the model 14 × 24 times; let the page paint first.
  setTimeout(() => {
    if (current !== city) return;
    renderBacktest(backtest(data.pm25, data.hours, data.last, { days: 14 }));
  }, 30);

  let resizeTimer;
  window.onresize = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => current === city && drawChart(data, preds), 150);
  };
}

const initial = cityFromUrl();
setupPicker(initial);
$("retry").addEventListener("click", () => load(current));
load(initial);
