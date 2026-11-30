// Frame-by-frame export of the studio preview.
// usage: node render.js <frames dir (0001.jpg…)> <source clip for audio> <output.mp4>
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path');
const [framesDir, source, out] = process.argv.slice(2);
const W = 1080, H = 1888, FPS = 30;
(async () => {
  const files = fs.readdirSync(framesDir).filter(f => f.endsWith('.jpg')).sort();
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  await p.addInitScript(() => { window.requestAnimationFrame = () => 0; window.__clipSrc = 'about:blank'; });
  await p.goto('file://' + path.join(__dirname, 'index.html'));
  await p.addStyleTag({ content: `
    html, body { padding: 0 !important; margin: 0; background: #000; }
    .side, .transport, .switches, #bigplay, #guide { display: none !important; }
    .bay, .monitor { display: block; max-width: none; margin: 0; }
    .stage { position: fixed; left: 0; top: 0; width: ${W}px; height: ${H}px; aspect-ratio: auto; border-radius: 0; outline: 0; }
    #clip { display: none; }
    #frame { position: absolute; inset: 0; width: 100%; height: 100%; max-width: none; transform-origin: 50% 50%; }` });
  await p.evaluate(() => {
    const img = document.createElement('img'); img.id = 'frame';
    document.getElementById('clip').after(img);
    window.__draw = async (src, t) => {
      img.src = src; await img.decode();
      window.renderAt(t);
      img.style.transform = document.getElementById('clip').style.transform;
    };
    return document.fonts.ready;
  });
  await p.evaluate(() => document.fonts.load('40px Anton'));
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-i', source, '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-pix_fmt', 'yuv420p',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:a', 'copy', '-movflags', '+faststart', '-shortest', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = 0; i < files.length; i++) {
    await p.evaluate(([src, t]) => window.__draw(src, t), ['file://' + path.join(framesDir, files[i]), i / FPS]);
    const buf = await p.screenshot({ type: 'jpeg', quality: 97 });
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    if (i % 100 === 0) console.log('frame', i, '/', files.length);
  }
  ff.stdin.end();
  await new Promise(r => ff.on('close', r));
  await b.close();
  console.log('done');
})();
