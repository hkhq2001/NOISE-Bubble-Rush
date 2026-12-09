# NOISE Bubble Rush — Cloudflare Pages deployment

This branch is prepared for Cloudflare Pages while keeping the live Node game backend on Render.

## Cloudflare Pages settings

- Connect repository: `hkhq2001/NOISE-Bubble-Rush`
- Production branch: `pages-deploy`
- Framework preset: `None`
- Build command: leave blank
- Build output directory: `public`
- Root directory: leave blank

The `functions/api/[[path]].js` Pages Function proxies `/api/*` (including `/api/live` WebSocket upgrades) to the existing Render backend. The browser therefore uses the Pages hostname for the game page, API, and live updates.

## Important

- Keep the Render service `noise-bubble-rush` running. It remains the game backend.
- Keep the existing `ADMIN_CODE` environment variable set on Render. Never put the admin code in this repository.
- After Pages deploys, test the new site's `/api/health` endpoint and then test player/admin flows.
- The Pages project name may be unavailable if another Cloudflare account already uses it; choose another available Pages project name if necessary.
- A `.pages.dev` hostname is not guaranteed to be accepted by TopTop. Test it in a TopTop message before sharing it widely.
