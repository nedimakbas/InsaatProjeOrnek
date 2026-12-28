import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ffmpegPath from 'ffmpeg-static';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const FRAMES_DIR = path.join(ROOT_DIR, 'public', 'frames');
const TEMP_DIR = path.join(ROOT_DIR, '.tmp-frames');

const CLIPS = [
  { key: 'v1', file: 'c:\\Users\\nedim\\Desktop\\V1.mp4', fps: 20 },
  { key: 'v2', file: 'c:\\Users\\nedim\\Desktop\\V2.mp4', fps: 16 },
  { key: 'v3', file: 'c:\\Users\\nedim\\Desktop\\V3.mp4', fps: 16 },
];

function ensureCleanDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

function ffmpegSupportsWebp() {
  try {
    const out = execFileSync(ffmpegPath, ['-hide_banner', '-encoders'], { encoding: 'utf8' });
    return out.includes('libwebp');
  } catch {
    return false;
  }
}

function getFolderSizeBytes(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.webp')) {
      total += fs.statSync(path.join(dir, entry.name)).size;
    }
  }
  return total;
}

function extractClipWithFfmpegWebp(clip, outDir, quality) {
  const pattern = path.join(outDir, 'raw_%04d.webp');
  execFileSync(
    ffmpegPath,
    [
      '-y',
      '-i',
      clip.file,
      '-vf',
      `fps=${clip.fps},scale=1280:720:flags=lanczos`,
      '-c:v',
      'libwebp',
      '-lossless',
      '0',
      '-q:v',
      String(quality),
      '-compression_level',
      '4',
      '-an',
      pattern,
    ],
    { stdio: 'pipe' }
  );
}

function extractClipWithFallbackPil(clip, outDir, quality) {
  const pngPattern = path.join(outDir, 'raw_%04d.png');
  execFileSync(
    ffmpegPath,
    [
      '-y',
      '-i',
      clip.file,
      '-vf',
      `fps=${clip.fps},scale=1280:720:flags=lanczos`,
      '-an',
      pngPattern,
    ],
    { stdio: 'pipe' }
  );

  const pyScript = `
import glob, os
from PIL import Image
out_dir = r'''${outDir}'''
quality = ${quality}
for p in sorted(glob.glob(os.path.join(out_dir, 'raw_*.png'))):
    webp_path = os.path.splitext(p)[0] + '.webp'
    with Image.open(p) as im:
        im.save(webp_path, 'WEBP', quality=quality, method=4)
    os.remove(p)
`;
  execFileSync('python', ['-c', pyScript], { stdio: 'pipe' });
}

function runExtraction(quality) {
  if (!ffmpegPath || !fs.existsSync(ffmpegPath)) {
    throw new Error(`ffmpeg-static binary not found: ${ffmpegPath}`);
  }

  for (const clip of CLIPS) {
    if (!fs.existsSync(clip.file)) {
      throw new Error(`Source video not found: ${clip.file}`);
    }
  }

  const hasLibwebp = ffmpegSupportsWebp();
  console.log(`Using ffmpeg: ${ffmpegPath} (libwebp=${hasLibwebp}, quality=${quality})`);

  ensureCleanDir(FRAMES_DIR);
  ensureCleanDir(TEMP_DIR);

  let globalIndex = 0;
  const clipRanges = {};

  try {
    for (const clip of CLIPS) {
      const clipTmp = path.join(TEMP_DIR, clip.key);
      fs.mkdirSync(clipTmp, { recursive: true });

      if (hasLibwebp) {
        extractClipWithFfmpegWebp(clip, clipTmp, quality);
      } else {
        extractClipWithFallbackPil(clip, clipTmp, Math.max(quality, 78));
      }

      const files = fs
        .readdirSync(clipTmp)
        .filter((f) => f.endsWith('.webp'))
        .sort();

      if (files.length === 0) {
        throw new Error(`No frames extracted for ${clip.key}`);
      }

      const start = globalIndex;
      for (const file of files) {
        const src = path.join(clipTmp, file);
        const stat = fs.statSync(src);
        if (stat.size === 0) {
          throw new Error(`Empty frame produced: ${src}`);
        }
        globalIndex += 1;
        const destName = `frame_${String(globalIndex).padStart(4, '0')}.webp`;
        fs.renameSync(src, path.join(FRAMES_DIR, destName));
      }
      const end = globalIndex - 1;
      clipRanges[clip.key] = { start, end };
      console.log(`Clip ${clip.key}: ${files.length} frames (indices ${start}..${end})`);
    }
  } finally {
    fs.rmSync(TEMP_DIR, { recursive: true, force: true });
  }

  const manifest = {
    totalFrames: globalIndex,
    width: 1280,
    height: 720,
    pattern: 'frames/frame_{index}.webp',
    clips: clipRanges,
  };

  fs.writeFileSync(path.join(FRAMES_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
  const totalBytes = getFolderSizeBytes(FRAMES_DIR);
  const totalMb = totalBytes / (1024 * 1024);
  console.log(`Extracted ${globalIndex} total WebP frames (${totalMb.toFixed(2)} MB).`);
  return { totalFrames: globalIndex, totalMb };
}

const firstPass = runExtraction(76);
if (firstPass.totalMb > 18) {
  console.log(`Total size ${firstPass.totalMb.toFixed(2)} MB > 18 MB, re-encoding at quality 68...`);
  const secondPass = runExtraction(68);
  if (secondPass.totalMb > 25) {
    throw new Error(`Total frames size (${secondPass.totalMb.toFixed(2)} MB) exceeds 25 MB limit.`);
  }
}
