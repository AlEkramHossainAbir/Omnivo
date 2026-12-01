import type { APIRoute } from 'astro';

// Step 23c: the container's health check and deploy.sh's check. It never asks the API: a website
// that is up but cannot reach the API still serves its pages (without prices, plan-reader.ts), so
// it is healthy, and a restart would not bring the API back
export const GET: APIRoute = () =>
  new Response('ok', {
    headers: { 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' },
  });
