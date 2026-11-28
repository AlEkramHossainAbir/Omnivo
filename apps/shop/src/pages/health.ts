import type { APIRoute } from 'astro';

// The container's health check and deploy.sh's check. It answers on any host and never asks the
// API: with the API source, the checks' hosts (127.0.0.1, shop.omnivosoft.com) are no tenant's
// shop, and every other page would answer 404 there. The middleware lets it through first
export const GET: APIRoute = () =>
  new Response('ok', {
    headers: { 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' },
  });
