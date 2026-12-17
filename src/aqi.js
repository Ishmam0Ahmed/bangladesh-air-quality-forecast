// Bangladesh Air Quality Forecast, by Ishmam Ahmed (https://github.com/Ishmam0Ahmed)
//
// Air quality reference values.

/** WHO 2021 air quality guideline for 24-hour mean PM2.5, in µg/m³. */
export const WHO_24H_PM25 = 15;

/** US EPA AQI categories with their official colours. */
const CATEGORIES = [
  { max: 50, label: "Good", color: "#00E400", ink: "#10331a" },
  { max: 100, label: "Moderate", color: "#FFFF00", ink: "#3a3a00" },
  { max: 150, label: "Unhealthy for sensitive groups", color: "#FF7E00", ink: "#3d1e00" },
  { max: 200, label: "Unhealthy", color: "#FF0000", ink: "#ffffff" },
  { max: 300, label: "Very unhealthy", color: "#8F3F97", ink: "#ffffff" },
  { max: Infinity, label: "Hazardous", color: "#7E0023", ink: "#ffffff" },
];

export function usAqiCategory(aqi) {
  if (typeof aqi !== "number" || !Number.isFinite(aqi)) return null;
  return CATEGORIES.find((c) => Math.round(aqi) <= c.max);
}

/** How many times the WHO 24-hour guideline a PM2.5 value is. */
export function whoMultiple(pm25) {
  return pm25 / WHO_24H_PM25;
}

/** 0 for clean air, 1 for very polluted air; drives the page's haze. */
export function hazeLevel(pm25) {
  if (!Number.isFinite(pm25)) return 0;
  return Math.min(1, Math.max(0, (pm25 - 5) / 145));
}
