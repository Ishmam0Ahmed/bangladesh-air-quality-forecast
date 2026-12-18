// Bangladesh Air Quality Forecast, by Ishmam Ahmed (https://github.com/Ishmam0Ahmed)
//
// Fetches hourly air quality from the Open-Meteo Air Quality API (CAMS data).

const ENDPOINT = "https://air-quality-api.open-meteo.com/v1/air-quality";

export function buildUrl({ lat, lon }) {
  const params = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    hourly: "pm2_5,us_aqi",
    past_days: "92",
    forecast_days: "2",
    timezone: "Asia/Dhaka",
    timeformat: "unixtime",
  });
  return `${ENDPOINT}?${params}`;
}

/**
 * Turns the API response into plain arrays.
 * `last` is the index of the newest hour that is not in the future.
 */
export function parseResponse(json, nowSeconds = Date.now() / 1000) {
  const { time, pm2_5: pm25, us_aqi: usAqi } = json.hourly;
  const offset = json.utc_offset_seconds;
  const toNum = (v) => (v === null || v === undefined ? NaN : Number(v));
  const hours = time.map((t) => Math.floor((((t + offset) % 86400) + 86400) % 86400 / 3600));

  let last = -1;
  for (let i = 0; i < time.length; i++) if (time[i] <= nowSeconds) last = i;
  // Step back over trailing gaps so the forecast starts from a real value.
  while (last > 0 && !Number.isFinite(toNum(pm25[last]))) last--;

  return {
    time,
    hours,
    offset,
    pm25: pm25.map(toNum),
    usAqi: usAqi.map(toNum),
    last,
  };
}

export async function fetchAirQuality(city, { signal } = {}) {
  const res = await fetch(buildUrl(city), { signal });
  if (!res.ok) throw new Error(`The air quality service answered with HTTP ${res.status}.`);
  return parseResponse(await res.json());
}
