# Meteora Token Finder

Standalone Meteora DLMM pool and token screener using **TopCandidate**, with multi-preset configuration (`preset.json`), Telegram notifications/commands, and a **10-minute** automated screening loop.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and set your Telegram credentials (optional, for Telegram alerts & bot commands):
   ```env
   TELEGRAM_BOT_TOKEN=your_bot_token
   TELEGRAM_CHAT_ID=your_chat_id
   ```
3. Customize `preset.json` (multiple presets supported under `presets`; every scheduled cycle screens **all** presets, while `activePreset` sets the default for `/top` and `/status`; `screeningIntervalMin: 10` for the 10-minute schedule).

## Usage

### 10-Minute Automated Screener + Telegram Bot

```bash
npm start
```

Runs an initial screening on startup, schedules a screening of **all presets** every **10 minutes** (`*/10 * * * *`), and listens for Telegram commands:

- `/top [preset]` — Run TopCandidate screening
- `/presets` — List presets (read-only)
- `/status` — Show scheduler & per-preset status
- `/pause` / `/resume` — Pause or resume the 10-minute schedule

### CLI (One-off Screening)

```bash
node cli.js top [preset] [--limit=10]
node cli.js presets
```

### Test

```bash
npm test
```
