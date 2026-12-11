# Meteora Token Finder

For finding Meteora DLMM pools/tokens using **TopCandidate** and **OpportunityPool** (Degen Score), with multi-preset configuration (`preset.json`), Telegram notifications/commands, and a **10-minute** automated screening loop.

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
3. Customize `preset.json` (multiple presets supported under `presets`, with `activePreset` selecting the active one and `screeningIntervalMin: 10` for the 10-minute schedule).

## Usage

### 10-Minute Automated Screener + Telegram Bot

```bash
npm start
```

Runs an initial screening on startup, schedules screening every **10 minutes** (`*/10 * * * *`), and listens for Telegram commands:

- `/top [preset]` — Run TopCandidate screening
- `/opp [preset]` — Run OpportunityPool (Degen Score) screening
- `/presets` — List presets with inline buttons to switch active preset
- `/preset <name>` — Switch active preset
- `/status` — Show active preset & scheduler status
- `/pause` / `/resume` — Pause or resume the 10-minute schedule

### CLI (One-off Screening)

```bash
node cli.js top [preset] [--limit=10]
node cli.js opp [preset] [--limit=10] [--minScore=40]
node cli.js presets
node cli.js use <preset>
```

### Test

```bash
npm test
```
