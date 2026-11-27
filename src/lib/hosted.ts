// True when running on Vercel, where downloads can't work (no yt-dlp/ffmpeg,
// ~4.5 MB response cap, short time limits). The API answers with a notice instead.
export const HOSTED = !!process.env.VERCEL;

export const hostedNotice = () =>
  Response.json(
    {
      hosted: true,
      error: 'This page is a preview. Run Gr8r Save on your computer to save videos up to 8K.',
    },
    { status: 503 },
  );
