// Cloudflare Pages Function: keep the game API on the same public origin as the page.
// The Render Node service remains the game backend; this function proxies API and
// WebSocket requests so browsers only need to use the *.pages.dev address.
const BACKEND = "https://noise-bubble-rush.onrender.com";

export async function onRequest({ request }) {
  const incoming = new URL(request.url);
  const upstream = new URL(incoming.pathname + incoming.search, BACKEND);

  // Preserve method, headers, body, cookies, and WebSocket Upgrade when forwarding.
  const forwarded = new Request(upstream.toString(), request);
  return fetch(forwarded);
}
