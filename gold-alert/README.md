# Gold Alert

A small Expo (React Native) app that watches the gold price and sends you a
notification when it reaches a price you set, so you don't have to keep checking.

<img src="docs/screenshot.png" width="300" alt="App screenshot" />

## What it shows

- Spot price of **1 troy ounce in USD**, with the change over the last 24 h
- Price **per gram in OMR** for **24K, 21K and 18K**
- A chart (USD/oz or any karat in OMR) as **candlesticks** (green up, red down) or a **line** (green when the range is up, red when down), for 1H / 1D / 1W / All
- **Price alerts**: pick a unit (USD/oz, 24K, 21K or 18K OMR/g), type a target and tap **Add**.
  The app works out the direction itself: a target above today's price waits for the price to rise to it,
  and a target below waits for it to fall to it. Each alert fires once and then pauses. Tap **Re-arm** to use it again.

## How prices are calculated

| | |
|---|---|
| Source | [gold-api.com](https://gold-api.com) (free, no key). If it doesn't answer, goldprice.org is tried. |
| OMR | Fixed peg: 1 USD = 0.3845 OMR |
| Gram | ounce ÷ 31.1034768 |
| Purity | 24K = 100%, 21K = 87.5%, 18K = 75% |

These are spot values. Shop prices also include making charges and margin.

## How often it checks

- **While the app is open:** every 10 seconds, when you pull down to refresh, and each time you return to the app.
- **In the background:** about every 15 minutes, using `expo-background-task`. 15 minutes is the shortest
  interval the OS allows. **Android** usually keeps close to it.
  **iOS** decides when background tasks run and may run them much less often.
  Phones with aggressive battery savers (Xiaomi, Huawei, Samsung "sleeping apps") can stop background checks:
  set battery usage for Gold Alert to *Unrestricted*.

Prices are saved as 1-minute candles (15-minute candles for data older than a day). The chart only has data from the times the app has checked, so it fills in while the app is open.

## Run it

Background tasks and notifications need a real build of the app, not Expo Go.

```bash
cd gold-alert
npm install

# Android APK you can install on your phone (built in the cloud, free Expo account):
npx eas-cli@latest build -p android --profile preview

# Or build locally with Android Studio / Xcode installed:
npx expo run:android
npx expo run:ios
```

For a quick look at the UI only: `npx expo start` and open it in Expo Go. Background checks won't run there.

## Files

- `App.js`: the screen
- `src/gold.js`: price sources, conversions and storage
- `src/monitor.js`: price check, alert matching, notifications and the background task
- `src/Chart.js`: the SVG line chart
