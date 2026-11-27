import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import vercel from '@astrojs/vercel';

// On Vercel (VERCEL=1 during its build) use the Vercel adapter; the site there is a
// preview only, since downloads need yt-dlp + ffmpeg on a real machine.
// Everywhere else (your Mac) use the standalone Node server.
const onVercel = !!process.env.VERCEL;

export default defineConfig({
  output: 'server',
  adapter: onVercel ? vercel() : node({ mode: 'standalone' }),
  server: { port: 4321 },
});
