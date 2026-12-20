# GEMINI.md — Planets Collide

## Purpose
Private, iOS-first web app for tracking a **3-day-a-week** barbell strength plan (**Squats**, **Overhead Press**, **Bench**, **Dead Lift**, **Rows**) using **3 sets per lift** with scroll-and-select **Weight (`115–305 lbs`)** and **Reps (`1–20 reps`)** dropdowns (no cardio). Designed to be hosted as static files on GitHub Pages with **zero personal data ever leaving the user's device**.

## Architecture
- `index.html`: iOS Safari / PWA shell with safe-area viewport, dual theme-color tags, 3 sticky day tabs (`Day 1` / `Day 2` / `Day 3`), **Consecutive Weeks** & **Workouts Complete** strip, pinned bottom rest timer dock, **Workout Complete** button at the end of each day page, **Copy Week Log** button (shown on `Day 3`), and Data & Settings sheet.
- `styles.css`: Vanilla CSS styled with a **GTA 6 / Vice City (Leonida) sunset-inspired** palette (default Vice Twilight dark mode + Beach Daylight light mode & Auto, atmospheric coral/gold sunset wash, Ocean Drive teal accents, 16px selects/inputs to prevent zoom, 44px+ touch targets, 3-row Weight + Reps set grid, set completion badges, frosted glass timer dock).
- `app.js`: Vanilla JS state management using isolated `localStorage` keys (`planets_collide_tracker_v1`, `planets_collide_history_v1`, `planets_collide_prefs_v1`), scroll-and-select **Weight (`115–305 lbs` in `5 lb` increments)** and **Reps (`1–20 reps`)** dropdowns across 3 sets per lift, live `0/3`–`3/3 ✓` badges, explicit **Workout Complete** toggle driving day dots and streak/workout counters, per-day notes, automatic Monday week rollover, timestamp-accurate rest timer with Web Audio chime, Copy Week Log, and v2 JSON backup export/import.
- `manifest.json` & `sw.js`: Offline-capable PWA support (`planets-collide-v8`) with relative paths for GitHub Pages project sites.
- `.nojekyll`: Disables Jekyll processing on GitHub Pages.
- `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`: Minimalist intersecting planets app icons.

## Weekly Plan (No Cardio)
All 3 days (`day1`, `day2`, `day3`) include all 5 lifts:
1. **Squats** — 3 sets (Weight `115–305 lbs` + Reps `1–20` dropdowns)
2. **Overhead Press** — 3 sets (Weight `115–305 lbs` + Reps `1–20` dropdowns)
3. **Bench** — 3 sets (Weight `115–305 lbs` + Reps `1–20` dropdowns)
4. **Dead Lift** — 3 sets (Weight `115–305 lbs` + Reps `1–20` dropdowns)
5. **Rows** — 3 sets (Weight `115–305 lbs` + Reps `1–20` dropdowns)

## Privacy Constraint
- Never add analytics, remote CDNs, tracking pixels, external APIs, or commit personal workout logs to git.
