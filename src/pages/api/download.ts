import type { APIRoute } from 'astro';
import { HOSTED, hostedNotice } from '../../lib/hosted';
import { isValidUrl, startDownload } from '../../lib/ytdlp';

export const POST: APIRoute = async ({ request }) => {
  if (HOSTED) return hostedNotice();
  const { url, quality } = await request.json().catch(() => ({}));
  if (!isValidUrl(url)) return Response.json({ error: 'Please paste a valid video link.' }, { status: 400 });
  const q = typeof quality === 'string' && /^(\d+|audio|best)$/.test(quality) ? quality : 'best';
  const job = startDownload(url, q);
  return Response.json({ id: job.id });
};
