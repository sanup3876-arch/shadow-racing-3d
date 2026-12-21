# Shadow Racing 3D – Ultimate World Edition

A complete, playable 3D supercar racing game built with **TypeScript**, **Three.js**, **Vite**, and **Vanilla CSS**.

## Features Included

- **22 Luxury & Sports Supercars** inspired by BMW (M4, M5, M8), Toyota (GR86, Supra, GR-X GT), Mercedes (C63 AMG, AMG GT, SL63), Lamborghini (Huracán, Aventador, Revuelto), Ferrari (488, SF90), Bugatti Chiron, Porsche 911 GT3 RS, Nissan GT-R, McLaren 720S, Audi R8, Koenigsegg Jesko, Aston Martin Valkyrie GT12, and the flagship Shadow Hyperion Gold Edition.
- **360° Luxury 3D Garage Showroom**: Orbit camera, camera presets (Front, Side, Rear, Interior, Top), auto-turntable, paint colors & finishes (Metallic/Gloss/Matte/Chrome + custom hex picker), 5 rim designs & colors, spoilers (None/Lip/GT/Swan-Neck), neon underglow, customizable interior leather & window tint, and 6 upgrade categories (Engine, Turbo, Brakes, Suspension, Tires, Nitro).
- **World Tour — 20 Countries**: Interactive SVG world map with UAE (Dubai), Qatar (Doha), Japan (Tokyo), USA (Los Angeles), Germany (Autobahn), Italy (Amalfi Coast), France (Paris), Switzerland (Alps), Norway (Fjords), Australia (Gold Coast), Egypt (Sahara), Brazil (Rio), Canada (Rockies), Thailand (Phuket), UK (London), India (Himalayas), South Africa (Cape Town), Spain (Barcelona), New Zealand (Queenstown), and Singapore (Marina Bay).
- **100 Playable Levels**: 10 difficulty tiers (Beginner → Legendary), championship race every 10th level, minimum 10,000 m distance per level, dynamic weather, checkpoints, 3-star ratings, and unlock progression.
- **Dynamic Weather & Day/Night Cycle**: Sunny, Rain, Heavy Rain, Thunderstorm (with lightning & thunder), Snowfall, Fog, Sandstorm across Sunrise, Day, Sunset, and Night — affecting visibility, lighting, headlights, particles, and road grip.
- **9 Racing Modes**: Career, World Tour, Endless Highway, Time Trial, Drift Challenge, Traffic Racing, Championship, Police Chase (with flashing interceptor cruisers & busted meter), and Shadow Ghost Duel (offline 1v1 pace rival).
- **Procedural Web Audio Engine**: Unique engine harmonic profiles (I6, V6, V8, V10, V12, W16), turbo whistle, gear shift pop, tire screech, nitro roar, collision impacts, police siren, rain/wind ambience, countdown, and background music.
- **Economy, Rewards & Save System**: Automatic `localStorage` persistence for coins, cars, customizations, upgrades, levels, stars, countries, missions, achievements, 7-day daily rewards, and settings.
- **AdMob-Ready Advertising System (`src/game/AdManager.ts`)**: Uses official Google AdMob test unit IDs by default. Voluntary `WATCH AD & EARN` rewarded videos grant verified in-game coins; optional banner only on menus; **never** shown during active driving.
- **PC & Mobile Controls**: Keyboard (`WASD` / `Arrows`, `Space` handbrake, `Shift`/`N` nitro, `C` camera, `Q`/`E` rear look, `R` reset, `P`/`Esc` pause), Gamepad API support, and responsive touch controls (Arrow buttons or draggable Steering Wheel).

## Running Locally

```bash
npm install
npm run dev
```

## Production Build

```bash
npx tsc --noEmit
npm run build
```

Output is generated in `dist/`.

## Packaging for Android / Windows PC

- **Android**: Wrap `dist/` with [Capacitor](https://capacitorjs.com/) (`@capacitor/android`) in landscape orientation and swap `AdManager` in `src/game/AdManager.ts` to call `@capacitor-community/admob` using your approved publisher App ID and ad unit IDs.
- **Windows PC**: Wrap `dist/` with [Tauri](https://tauri.app/) or [Electron](https://www.electronjs.org/) for a standalone `.exe` installer.

> **Advertising Revenue Note**: Real advertising revenue goes to the approved publisher account under AdMob/network policies—never automatically to players. Players receive verified in-game coin rewards for voluntarily completing rewarded ads.
