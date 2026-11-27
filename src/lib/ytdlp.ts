import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { randomUUID } from 'node:crypto';

const BIN = process.env.YTDLP_PATH || 'yt-dlp';
// Optional: let yt-dlp use your own browser login for sites that require it
// (Vimeo, some Instagram/TikTok/Facebook videos). e.g. COOKIES_FROM_BROWSER=chrome
const AUTH = process.env.COOKIES_FROM_BROWSER ? ['--cookies-from-browser', process.env.COOKIES_FROM_BROWSER] : [];

export function isValidUrl(raw: string | null): raw is string {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function run(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(BIN, [...AUTH, ...args]);
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', () => reject(new Error('yt-dlp is not installed on the server.')));
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(cleanError(err)))));
  });
}

function cleanError(err: string): string {
  const line = err.split('\n').reverse().find((l) => l.includes('ERROR')) || err.trim().split('\n').pop() || '';
  const msg = line.replace(/^ERROR:\s*/, '').replace(/\[[^\]]+\]\s*[\w-]+:\s*/, '');
  if (/Unsupported URL/i.test(msg)) return 'This link is not supported. Try a direct video link.';
  if (/login|logged-in|cookies|sign in|private/i.test(msg)) return 'This site needs a login for this video. Start Gr8r Save with COOKIES_FROM_BROWSER=chrome to use your browser login.';
  return msg || 'Could not read this video.';
}

export interface QualityOption {
  id: string; // "2160" | "1080" | ... | "audio"
  label: string;
  badge?: string;
  ext: string;
  size?: number;
}

export interface VideoInfo {
  title: string;
  thumbnail?: string;
  duration?: number;
  uploader?: string;
  platform: string;
  options: QualityOption[];
}

const LABELS: Record<number, [string, string?]> = {
  4320: ['8K', 'Ultra HD'],
  2160: ['4K', 'Ultra HD'],
  1440: ['1440p', '2K'],
  1080: ['1080p', 'Full HD'],
  720: ['720p', 'HD'],
  480: ['480p'],
  360: ['360p'],
  240: ['240p'],
  144: ['144p'],
};

const STEPS = [4320, 2160, 1440, 1080, 720, 480, 360, 240, 144];

export async function getInfo(url: string): Promise<VideoInfo> {
  const raw = await run(['-J', '--no-playlist', '--no-warnings', '--', url]);
  const j = JSON.parse(raw);
  const formats: any[] = j.formats || [];
  const fsize = (f: any) => f.filesize || f.filesize_approx || 0;

  const bestAudio = formats
    .filter((f) => f.vcodec === 'none' && f.acodec && f.acodec !== 'none')
    .sort((a, b) => (b.abr || 0) - (a.abr || 0))[0];

  const video = formats.filter((f) => f.vcodec && f.vcodec !== 'none' && f.height);
  const options: QualityOption[] = [];
  for (const step of STEPS) {
    // Snap each format to the nearest standard step (e.g. 1920x1012 → 1080).
    const match = video.filter((f) => {
      const h = Math.min(f.height, f.width || f.height); // portrait videos: use short side
      return STEPS.find((s) => h >= s * 0.85) === step;
    });
    if (!match.length) continue;
    // Estimate from the stream the download will pick: H.264 first, then MP4, then highest bitrate.
    const rank = (f: any) => (fsize(f) ? 4 : 0) + (/^(avc|h264)/.test(f.vcodec) ? 2 : 0) + (f.ext === 'mp4' ? 1 : 0);
    const best = match.sort((a, b) => rank(b) - rank(a) || (b.tbr || 0) - (a.tbr || 0))[0];
    const hasAudio = best.acodec && best.acodec !== 'none';
    const size = fsize(best) ? fsize(best) + (hasAudio ? 0 : fsize(bestAudio || {})) : undefined;
    const [label, badge] = LABELS[step];
    options.push({ id: String(step), label, badge, ext: 'mp4', size });
  }

  // Sites that expose a single muxed file with no height info.
  if (!options.length && (j.url || formats.length)) {
    options.push({ id: 'best', label: 'Best quality', ext: 'mp4', size: j.filesize || j.filesize_approx });
  }
  if (bestAudio || formats.some((f) => f.acodec && f.acodec !== 'none')) {
    options.push({ id: 'audio', label: 'Audio only', badge: 'MP3', ext: 'mp3', size: bestAudio ? fsize(bestAudio) || undefined : undefined });
  }

  return {
    title: j.title || 'Untitled video',
    thumbnail: j.thumbnail,
    duration: j.duration,
    uploader: j.uploader || j.channel || j.uploader_id,
    platform: j.extractor_key || j.extractor || 'Web',
    options,
  };
}

/* ---------- download jobs ---------- */

export interface Job {
  id: string;
  status: 'downloading' | 'processing' | 'done' | 'error';
  percent: number;
  speed?: string;
  eta?: string;
  part: number;
  error?: string;
  file?: string;
  dir: string;
  created: number;
}

const jobs = new Map<string, Job>();

export function getJob(id: string | null) {
  return id ? jobs.get(id) : undefined;
}

export function removeJob(job: Job) {
  jobs.delete(job.id);
  rmSync(job.dir, { recursive: true, force: true });
}

// Drop jobs older than an hour so temp files don't pile up.
setInterval(() => {
  const cutoff = Date.now() - 60 * 60 * 1000;
  for (const j of jobs.values()) if (j.created < cutoff) removeJob(j);
}, 10 * 60 * 1000).unref();

export function startDownload(url: string, quality: string): Job {
  const dir = mkdtempSync(join(tmpdir(), 'gr8r-save-'));
  const job: Job = { id: randomUUID(), status: 'downloading', percent: 0, part: 1, dir, created: Date.now() };
  jobs.set(job.id, job);

  const args = [
    '--no-playlist', '--no-warnings', '--newline', '--progress', '--no-simulate',
    '--progress-template', 'download:P|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s',
    '--print', 'after_move:filepath',
    '-o', join(dir, '%(title).80B [%(height)sp].%(ext)s'),
  ];
  if (quality === 'audio') {
    args.push('-f', 'ba/b', '-x', '--audio-format', 'mp3', '--audio-quality', '0',
      '-o', join(dir, '%(title).80B.%(ext)s'));
  } else if (/^\d+$/.test(quality)) {
    args.push('-f', 'bv*+ba/b', '-S', `res:${quality},vcodec:h264,ext:mp4:m4a`, '--merge-output-format', 'mp4');
  } else {
    args.push('-f', 'bv*+ba/b', '-S', 'vcodec:h264,ext:mp4:m4a', '--merge-output-format', 'mp4');
  }
  args.push('--', url);

  const p = spawn(BIN, [...AUTH, ...args]);
  let err = '';
  let last = 0;
  p.stdout.on('data', (chunk: Buffer) => {
    for (const line of chunk.toString().split('\n')) {
      const t = line.trim();
      if (t.startsWith('P|')) {
        const [, pct, speed, eta] = t.split('|');
        const n = parseFloat(pct);
        if (!isNaN(n)) {
          if (n + 5 < last) job.part += 1; // second stream (audio) started
          last = n;
          job.percent = n;
        }
        job.speed = speed?.trim();
        job.eta = eta?.trim();
        job.status = n >= 100 ? 'processing' : 'downloading';
      } else if (t.startsWith('/')) {
        job.file = t;
      }
    }
  });
  p.stderr.on('data', (d) => {
    err += d;
    if (/Merger|ExtractAudio|ffmpeg/i.test(String(d))) job.status = 'processing';
  });
  p.on('error', () => {
    job.status = 'error';
    job.error = 'yt-dlp is not installed on the server.';
  });
  p.on('close', (code) => {
    if (code === 0 && job.file) {
      job.status = 'done';
      job.percent = 100;
    } else {
      job.status = 'error';
      job.error = cleanError(err);
    }
  });
  return job;
}

export function fileInfo(job: Job) {
  const file = job.file!;
  return { path: file, name: basename(file), size: statSync(file).size };
}
