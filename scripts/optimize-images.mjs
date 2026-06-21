import { readdir, stat, rename, unlink } from 'fs/promises';
import path from 'path';
import sharp from 'sharp';

// 定义你的博客图片存放路径
const IMAGE_DIR = './public/static/images';
// 定义博客内容区的最大显示宽度，超过此宽度会被按比例缩小
const MAX_WIDTH = 1200;

async function optimizeImages(dir) {
  try {
    const files = await readdir(dir);

    for (const file of files) {
      const filePath = path.join(dir, file);
      const fileStat = await stat(filePath);

      // 如果是文件夹，递归进入
      if (fileStat.isDirectory()) {
        await optimizeImages(filePath);
      }
      // 匹配常见的图片格式
      else if (/\.(jpg|jpeg|png|webp)$/i.test(file)) {
        const tempPath = `${filePath}.tmp`;
        let optimized = false;

        try {
          const image = sharp(filePath);
          const metadata = await image.metadata();

          // 1. 调整尺寸：如果图片宽度超过阈值，按比例缩小
          if (metadata.width > MAX_WIDTH) {
            image.resize({ width: MAX_WIDTH, withoutEnlargement: true });
          }

          // 2. 压缩质量
          if (/\.(jpg|jpeg)$/i.test(file)) {
            await image.jpeg({ quality: 80, mozjpeg: true }).toFile(tempPath);
            optimized = true;
          } else if (/\.png$/i.test(file)) {
            await image.png({ quality: 80, compressionLevel: 9 }).toFile(tempPath);
            optimized = true;
          } else if (/\.webp$/i.test(file)) {
            // WebP 专属压缩逻辑：强制使用 80% 质量的有损压缩
            // effort 参数（0-6）表示 CPU 投入寻找最佳压缩率的精力，默认是 4，设为 6 能压得更狠但耗时略长
            await image.webp({ quality: 80, effort: 4 }).toFile(tempPath);
            optimized = true;
          }

          // 3. 智能替换：对比压缩前后的体积
          if (optimized) {
            const newStat = await stat(tempPath);
            // 只有当新文件更小时，才替换原文件 (防止 PNG 压缩后有时反而变大)
            if (newStat.size < fileStat.size) {
              await rename(tempPath, filePath);
              const savedKB = ((fileStat.size - newStat.size) / 1024).toFixed(2);
              const ratio = Math.round((1 - newStat.size / fileStat.size) * 100);
              console.log(`✅ 优化成功: ${file} | 节省 ${savedKB} KB (${ratio}%)`);
            } else {
              // 否则丢弃临时文件，保留原图
              await unlink(tempPath);
              console.log(`⏩ 跳过处理: ${file} | (原图已是最佳体积)`);
            }
          }
        } catch (error) {
          console.error(`❌ 处理失败: ${file}`, error.message);
        }
      }
    }
  } catch (err) {
    console.error(`无法读取目录 ${dir}:`, err.message);
  }
}

console.log('🚀 开始扫描并优化图片...');
await optimizeImages(IMAGE_DIR);
console.log('🎉 图片优化执行完毕！');