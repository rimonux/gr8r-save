import type { APIRoute } from 'astro';
import { HOSTED, hostedNotice } from '../../lib/hosted';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { fileInfo, getJob, removeJob } from '../../lib/ytdlp';

export const GET: APIRoute = ({ url }) => {
  if (HOSTED) return hostedNotice();
  const job = getJob(url.searchParams.get('id'));
  if (!job || job.status !== 'done') return new Response('File not ready.', { status: 404 });
  const { path, name, size } = fileInfo(job);
  const stream = createReadStream(path);
  stream.on('close', () => removeJob(job));
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, "'");
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    headers: {
      'Content-Type': name.endsWith('.mp3') ? 'audio/mpeg' : 'video/mp4',
      'Content-Length': String(size),
      'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    },
  });
};
