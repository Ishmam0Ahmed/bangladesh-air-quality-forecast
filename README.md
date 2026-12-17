# Bangladesh Air Quality Forecast

[![Tests](https://github.com/Ishmam0Ahmed/bangladesh-air-quality-forecast/actions/workflows/test.yml/badge.svg)](https://github.com/Ishmam0Ahmed/bangladesh-air-quality-forecast/actions/workflows/test.yml)
[![Live demo](https://img.shields.io/badge/live%20demo-GitHub%20Pages-2f5d8a)](https://ishmam0ahmed.github.io/bangladesh-air-quality-forecast/)
[![No dependencies](https://img.shields.io/badge/dependencies-none-2e7d5b)](package.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

A web app that shows the current fine-particle pollution (PM2.5) in eight Bangladeshi cities and forecasts the next 24 hours with a model that trains in your browser each time the page loads. Every load also backtests the model on the last 14 days, so the page reports how accurate the forecast actually is next to simple baselines.

**[Open the live demo](https://ishmam0ahmed.github.io/bangladesh-air-quality-forecast/)**

Built by **[Ishmam Ahmed](https://github.com/Ishmam0Ahmed)**, a Computer Science and Engineering (Data Science) student at East West University, Dhaka.

## What it does

- Fetches 92 days of hourly PM2.5 and US AQI for Dhaka, Chattogram, Khulna, Rajshahi, Sylhet, Barishal, Rangpur or Mymensingh.
- Trains 24 ridge regression models (one per hour ahead) on the last 60 days and draws the forecast next to the CAMS forecast for comparison.
- Replays the last 14 days with a fresh model for each day and reports the mean absolute error against two baselines: *same hours as the day before* and *last value carried forward*.
- Compares the 24-hour average with the WHO guideline (15 µg/m³) and shows the US AQI category.
- Tints the page with a smog layer whose density follows the city's current PM2.5.

There is no backend, no framework and no build step: plain ES modules, an SVG chart drawn from scratch, and about 20 KB of commented JavaScript.

## How the forecast works

For a target hour *t* and horizon *h* (1 to 24 hours ahead), the model only uses information that is already known *h* hours before *t*:

| Feature | Why it helps |
|---|---|
| Last observed value, y(t − h) | Pollution changes slowly from hour to hour |
| Same hour yesterday and two days ago, y(t − 24), y(t − 48) | Daily traffic, cooking and boundary-layer cycles repeat |
| Same hour last week, y(t − 168) | Weekly patterns such as weekend traffic |
| Mean of the last 24 observed hours | The current overall level |
| sin and cos of the hour of day, at 24 h and 12 h periods | Smooth daily shape with morning and evening peaks |

Each horizon gets its own linear model (a *direct* multi-horizon strategy), so errors do not compound the way they do when a one-step model is fed its own predictions. Features are standardised and the ridge system (XᵀX + λI)w = Xᵀy is solved with a Cholesky decomposition written in [`src/model.js`](src/model.js).

**No look-ahead.** Training rows are built only from hours up to the forecast origin, and the backtest retrains from scratch at every origin. Two unit tests check this by overwriting all future values and asserting that the features and forecasts do not change.

## Project structure

```text
├── index.html              # page markup
├── css/style.css           # styles, including the PM2.5-driven haze layer
├── src/
│   ├── api.js              # Open-Meteo request and response parsing
│   ├── model.js            # features, ridge regression, forecast, backtest (pure, no DOM)
│   ├── aqi.js              # AQI categories and the WHO guideline
│   ├── chart.js            # dependency-free SVG chart with hover readout
│   └── app.js              # wiring and rendering
├── tests/                  # Node test runner, no packages needed
└── .github/workflows/      # runs the tests on Node 20 and 22 for every push
```

## Running it locally

The page is static, so any web server works:

```bash
git clone https://github.com/Ishmam0Ahmed/bangladesh-air-quality-forecast.git
cd bangladesh-air-quality-forecast
npm start          # serves on http://localhost:8000 (uses Python's http.server)
```

Run the tests with Node 20 or newer. Nothing needs installing first:

```bash
npm test
```

## Data and limitations

- Data comes from the [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api), which serves CAMS ENSEMBLE forecasts from the Copernicus Atmosphere Monitoring Service. Thanks to both for free, keyless access.
- CAMS values over Bangladesh are model estimates on a grid of roughly 45 km, not readings from ground monitors. The forecast learns from and is scored against these estimates, so it shows trends, not street-level exposure.
- A linear model with lagged features is a strong, explainable baseline but cannot anticipate sudden changes driven by weather it has not seen, such as a storm clearing the air.
- This is not health advice. For official information, follow the Bangladesh Department of Environment.

## Author

**Ishmam Ahmed**, Computer Science and Engineering (Data Science), East West University, Dhaka.

- GitHub: [@Ishmam0Ahmed](https://github.com/Ishmam0Ahmed)
- Other work: [oral cancer detection with an attention-CNN ensemble](https://github.com/Ishmam0Ahmed/oscc-attention-cnn-ensemble), [grapheme-to-phoneme models compared](https://github.com/Ishmam0Ahmed/g2p-cmudict-rnn-attention-transformer)

## License

[MIT](LICENSE) © 2026 Ishmam Ahmed. Air quality data: CAMS via Open-Meteo, used under their non-commercial terms with attribution.
