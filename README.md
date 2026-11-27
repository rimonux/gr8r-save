# Gr8r Save

Paste a link from YouTube, TikTok, Instagram, Facebook, X, Reddit, Pinterest and 1,000+ other sites, then save it as 8K, 4K, 1440p, 1080p, 720p… or MP3.

A product by Gr8r Studio. Live preview: https://gr8rsave.vercel.app

Built with [Astro](https://astro.build) in server mode. The downloading is done by [yt-dlp](https://github.com/yt-dlp/yt-dlp), and video and audio are merged with [ffmpeg](https://ffmpeg.org).

## Requirements
- Node.js 22 or newer
- yt-dlp and ffmpeg:
  ```bash
  brew install yt-dlp ffmpeg
  ```

## Run on your computer
```bash
git clone <this-repo-url> gr8r-save
cd gr8r-save
npm install
npm run dev          # http://localhost:4321
```

Production build:
```bash
npm run build && npm start
```

## Sites that need a login
Vimeo, and some Instagram, TikTok and Facebook videos, only download when you're logged in. To let yt-dlp use the login from your own browser:
```bash
COOKIES_FROM_BROWSER=chrome npm run dev
```

## Vercel
On Vercel (when the `VERCEL` environment variable is set) the site uses the Vercel adapter and runs as a landing page only. The download API answers with a notice, because Vercel has no yt-dlp or ffmpeg and limits how long and how large a response can be. Downloading works on your own computer.

```bash
npx vercel deploy --prod
```

## Keep it working
Sites change often. When a site stops working, update yt-dlp first:
```bash
brew upgrade yt-dlp
```

## Files
- `src/pages/index.astro`: the page, styles and client script
- `src/lib/ytdlp.ts`: yt-dlp wrapper (reads video info, runs download jobs, tracks progress)
- `src/lib/dots.ts`: the cursor-reactive dot-matrix canvases
- `src/lib/hosted.ts`: turns the download API off on Vercel
- `src/pages/api/*`: `info`, `download`, `progress`, `file`
- `src/lib/icons.ts`: Hugeicons SVG paths (MIT)

Only download videos you own or have permission to use.
