# TinkerBlocks — Visual Arduino Coding Studio

Kid-friendly Scratch-style drag-and-drop visual coding studio for Arduino with live C++ preview, virtual circuit simulator, real ATmega328P HEX compiler, and Bluetooth/USB flashing.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Blockly, `@wokwi/elements`, Three.js, Framer Motion (`motion`), Lucide Icons
- **Backend & AI:** Express, Firebase, `@google/genai`

## Getting Started

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` and fill in:
   - `GEMINI_API_KEY` — Gemini API key for AI features
   - `APP_URL` — Hosted application URL

3. **Run in development:**
   ```bash
   npm run dev
   ```

## Scripts

- `npm run dev` — Start the development server (`tsx server.ts`)
- `npm run build` — Build the frontend with Vite
- `npm run start` — Start the production server (`node server.ts`)
- `npm run lint` — Type-check with TypeScript (`tsc --noEmit`)
