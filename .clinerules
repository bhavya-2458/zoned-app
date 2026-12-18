# ZONED — PERMANENT AGENT & REPO GUARDRAILS

## 1. Visual & Design System
- Flat matte editorial UI across Dark, True AMOLED, Light, Pure White, and Video modes. Zero gloss, zero gold accents, zero "Oxblood" strings anywhere.
- Preserve the exact Termux Layered Background Matrix (6 independent Settings toggles: True AMOLED/Pure White deepens base/cards underneath `body::before` glows without canceling Burgundy/Blush/Dynamic/Pinned ambient glows).
- Light Mode active accents use harmonious mid-tone rose-crimson (`#A4354C` / `#B5435A`).
- Typography: `Cormorant Upright` UI display font + clean sans UI font; `Cinzel` reserved strictly for 10-template playlist cover artwork (`stroke="none"`, `textShadow="none"`, hide text on `< 72px` thumbnails).

## 2. Hard Legal, Privacy & Cost Guardrails (Zero Violations)
- Zero-CASA Google Drive compliance: strictly `drive.file` / Picker scope only. Never request full restricted `drive` scope.
- Strict BYO-media & official APIs only (Apple iTunes Search/RSS, TVmaze w/ attribution, Wikipedia REST, LRCLIB, MIT `kuroshiro` + `kuromoji`, YouTube IFrame API). Never add downloaders, URL lyric scrapers, unofficial Google Translate (`client=gtx`), or JioSaavn endpoints.
- Never hardcode or expose `GEMINI_API_KEY` on the client (never prefix with `VITE_`). Never inspect, log, or commit `.env`, `.env.local`, `*.jks`, `*.keystore`, or `google-services.json`.
- Use `gemini-3.5-flash-lite` for server-side Gemini calls; never use deprecated `gemini-2.5-*` models.

## 3. Coding Execution Protocol (Mandatory on Every Task)
- **Pre-Flight:** Check only for blocking dev-server/Vite boot errors without touching unrelated working files. Keep `vite.config.ts` `hmr: false` intact.
- **Compact Plan-First Gate:** Before editing multiple files, output a concise bulleted plain-English plan (exact files to create/modify, 1 short bullet per change, side-effect check) and wait for `"Approved, proceed"` (skip only for tiny 1–2 file tweaks or compiler fixes).
- **Pointwise Completion Summary:** After finishing edits, summarize changes strictly in crisp bullet points (1 short bullet per change with file name)—never a single paragraph.
- **Post-Flight:** Verify all imports, `package.json` entries, TypeScript types (`npm run lint`), and clean `npm run dev` boot.