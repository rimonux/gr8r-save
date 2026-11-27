import type { APIRoute } from 'astro';
import { HOSTED, hostedNotice } from '../../lib/hosted';
import { getJob } from '../../lib/ytdlp';

export const GET: APIRoute = ({ url }) => {
  if (HOSTED) return hostedNotice();
  const job = getJob(url.searchParams.get('id'));
  if (!job) return Response.json({ error: 'Download not found.' }, { status: 404 });
  const { status, percent, speed, eta, part, error } = job;
  return Response.json({ status, percent, speed, eta, part, error });
};
