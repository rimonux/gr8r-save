import type { APIRoute } from 'astro';
import { HOSTED, hostedNotice } from '../../lib/hosted';
import { getInfo, isValidUrl } from '../../lib/ytdlp';

export const GET: APIRoute = async ({ url }) => {
  if (HOSTED) return hostedNotice();
  const target = url.searchParams.get('url');
  if (!isValidUrl(target)) return Response.json({ error: 'Please paste a valid video link.' }, { status: 400 });
  try {
    return Response.json(await getInfo(target));
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 422 });
  }
};
