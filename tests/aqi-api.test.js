import { test } from "node:test";
import assert from "node:assert/strict";
import { usAqiCategory, whoMultiple, hazeLevel, WHO_24H_PM25 } from "../src/aqi.js";
import { buildUrl, parseResponse } from "../src/api.js";

test("US AQI category boundaries follow the EPA scale", () => {
  assert.equal(usAqiCategory(0).label, "Good");
  assert.equal(usAqiCategory(50).label, "Good");
  assert.equal(usAqiCategory(51).label, "Moderate");
  assert.equal(usAqiCategory(101).label, "Unhealthy for sensitive groups");
  assert.equal(usAqiCategory(151).label, "Unhealthy");
  assert.equal(usAqiCategory(201).label, "Very unhealthy");
  assert.equal(usAqiCategory(301).label, "Hazardous");
  assert.equal(usAqiCategory(NaN), null);
});

test("WHO multiple and haze level", () => {
  assert.equal(WHO_24H_PM25, 15);
  assert.equal(whoMultiple(45), 3);
  assert.equal(hazeLevel(5), 0);
  assert.equal(hazeLevel(500), 1);
  assert.ok(hazeLevel(60) > 0 && hazeLevel(60) < 1);
});

test("buildUrl asks for 92 days of hourly PM2.5 and AQI", () => {
  const url = new URL(buildUrl({ lat: 23.81, lon: 90.41 }));
  assert.equal(url.hostname, "air-quality-api.open-meteo.com");
  assert.equal(url.searchParams.get("past_days"), "92");
  assert.equal(url.searchParams.get("hourly"), "pm2_5,us_aqi");
  assert.equal(url.searchParams.get("timeformat"), "unixtime");
});

test("parseResponse finds the latest non-future hour and local hours", () => {
  const base = 1797465600; // 2026-12-17 00:00 UTC
  const time = Array.from({ length: 6 }, (_, i) => base + i * 3600);
  const json = {
    utc_offset_seconds: 21600,
    hourly: { time, pm2_5: [10, 11, null, 13, 14, 15], us_aqi: [50, 51, 52, 53, 54, 55] },
  };
  const parsed = parseResponse(json, base + 3 * 3600 + 1200);
  assert.equal(parsed.last, 3);
  assert.deepEqual(parsed.hours, [6, 7, 8, 9, 10, 11]);
  assert.ok(Number.isNaN(parsed.pm25[2]));

  // A missing newest value makes it step back to the last real one.
  const gap = parseResponse(json, base + 2 * 3600 + 10);
  assert.equal(gap.last, 1);
});
