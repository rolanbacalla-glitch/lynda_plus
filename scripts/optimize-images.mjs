import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOTS = ['src/assets', 'public'];
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png']);

async function walk(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walk(full)));
    } else if (IMAGE_EXTS.has(path.extname(entry.name).toLowerCase())) {
      files.push(full);
    }
  }
  return files;
}

let totalBefore = 0;
let totalAfter = 0;

for (const root of ROOTS) {
  const files = await walk(root);
  for (const file of files) {
    const statBefore = await fs.stat(file);
    totalBefore += statBefore.size;

    const isAvatar = path.basename(file).toLowerCase().startsWith('avatar_');
    const maxWidth = isAvatar ? 256 : 1280;
    const outPath = file.replace(/\.(jpe?g|png)$/i, '.webp');

    await sharp(file)
      .resize({ width: maxWidth, withoutEnlargement: true })
      .webp({ quality: 80, effort: 5 })
      .toFile(outPath);

    const statAfter = await fs.stat(outPath);
    totalAfter += statAfter.size;

    await fs.unlink(file);
    console.log(
      `${path.basename(file)} (${(statBefore.size / 1024).toFixed(1)} kB) -> ${path.basename(outPath)} (${(statAfter.size / 1024).toFixed(1)} kB)`
    );
  }
}

console.log(
  `Total: ${(totalBefore / 1024).toFixed(1)} kB -> ${(totalAfter / 1024).toFixed(1)} kB (-${(((totalBefore - totalAfter) / Math.max(totalBefore, 1)) * 100).toFixed(1)}%)`
);
