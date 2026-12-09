/**
 * 中文文字与图片 / Logo 转 Cesium GPU 粒子无人机阵型采样工具
 * 核心优化流程：
 * 1. 智能前景掩码提取（透明 PNG 走 alpha 通道；不透明 JPG 自动采样边缘主色并做 BFS 泛洪抠图 + 溢色净化）
 * 2. Sobel 边缘梯度 + 外轮廓加权采样（高权重勾勒龙须/龙爪/笔画轮廓，其余均匀填充主体内部）
 * 3. 主体包围盒自动裁切居中（Auto-Crop），消除四周空白浪费
 * 4. 亮度 3D 浮雕（reliefDepth）与饱和度提纯，映射为 Cesium ENU 局部米制坐标
 */

import type { CustomDroneFormation } from './DroneSwarmPrimitive';

/** 通用 Canvas 像素采样配置 */
export interface CanvasFormationOptions {
  /** 阵型在空中的实际横向宽度（米，默认 260） */
  physicalWidth?: number;
  /** 阵型中心相对 ENU 原点的竖直高度偏移（米，默认 0） */
  zOffset?: number;
  /** 阵型前后厚度，增加 3D 立体层次（米，默认 4） */
  thickness?: number;
  /** 透明度阈值，过滤透明背景像素（0~255，默认 128） */
  alphaThreshold?: number;
  /** 是否开启基于边缘主色的智能自动抠图（createImageFormation 默认 true，文字默认 false） */
  autoRemoveBackground?: boolean;
  /** 智能抠图的欧氏 RGB 色差容差（0.05~0.60，默认 0.24） */
  backgroundTolerance?: number;
  /** 是否自动去除暗色/纯黑背景（适合黑底 JPG 强行按亮度剔除，默认 false） */
  removeDarkBackground?: boolean;
  /** 去黑底时的归一化亮度阈值（r + g + b > threshold，默认 0.15） */
  brightnessThreshold?: number;
  /** 是否按主体包围盒自动裁切居中（默认 true） */
  autoCrop?: boolean;
  /** 外轮廓与高梯度特征的无人机优先配额比例（0.0~0.85，默认 0.42） */
  edgeWeightRatio?: number;
  /** 基于像素亮度的前后 3D 浮雕深度（米，默认 10） */
  reliefDepth?: number;
  /** 色彩饱和度增强倍数（1.0 为原色，默认 1.28） */
  colorSaturationBoost?: number;
  /** 像素采样步长（越大越快、细节越粗；图片默认 1，文字默认 2） */
  step?: number;
  /** 自定义阵型名称 */
  name?: string;
}

/** 中文文字阵型配置 */
export interface TextFormationOptions extends CanvasFormationOptions {
  /** 渐变起始颜色（十六进制，默认 #00f2fe） */
  colorStart?: string;
  /** 渐变结束颜色（十六进制，默认 #ffd700） */
  colorEnd?: string;
  /** 字体大小（像素；不传则按字数自适应） */
  fontSize?: number;
  /** 字体族（默认无衬线粗体，避免笔画过细断裂） */
  fontFamily?: string;
}

/** 图片 / Logo 阵型配置 */
export interface ImageFormationOptions extends CanvasFormationOptions {
  /** 离屏缩放最大边长（像素，默认 360） */
  maxDim?: number;
}

interface SampledPixel {
  x: number;
  y: number;
  r: number;
  g: number;
  b: number;
  luma: number;
}

/** Fisher-Yates 原地随机洗牌 */
function shuffleInPlace<T>(arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

/** 饱和度提纯与温和亮度提亮 */
function boostColor(
  r: number,
  g: number,
  b: number,
  luma: number,
  saturationBoost: number,
): [number, number, number] {
  const boost = (c: number) => {
    const sat = luma + (c - luma) * saturationBoost;
    const clamped = Math.max(0, Math.min(1, sat));
    return Math.pow(clamped, 0.88);
  };
  return [boost(r), boost(g), boost(b)];
}

/**
 * 估算画布四条边界的背景主色（按 16x16x16 RGB 桶投票取最频桶均值）
 */
function estimateBorderBackgroundColor(
  imgData: Uint8ClampedArray,
  width: number,
  height: number,
): { bgR: number; bgG: number; bgB: number; transparentBorderRatio: number } {
  const bucketCounts = new Int32Array(4096);
  const bucketSumR = new Float32Array(4096);
  const bucketSumG = new Float32Array(4096);
  const bucketSumB = new Float32Array(4096);

  let borderTotal = 0;
  let transparentCount = 0;

  const visitBorderPixel = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    borderTotal += 1;
    if (imgData[idx + 3] < 128) {
      transparentCount += 1;
      return;
    }
    const r = imgData[idx] / 255;
    const g = imgData[idx + 1] / 255;
    const b = imgData[idx + 2] / 255;
    const br = Math.min(15, Math.floor(r * 16));
    const bg = Math.min(15, Math.floor(g * 16));
    const bb = Math.min(15, Math.floor(b * 16));
    const bucket = (br << 8) | (bg << 4) | bb;
    bucketCounts[bucket] += 1;
    bucketSumR[bucket] += r;
    bucketSumG[bucket] += g;
    bucketSumB[bucket] += b;
  };

  for (let x = 0; x < width; x++) {
    visitBorderPixel(x, 0);
    if (height > 1) visitBorderPixel(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    visitBorderPixel(0, y);
    if (width > 1) visitBorderPixel(width - 1, y);
  }

  let bestBucket = 0;
  let bestCount = -1;
  for (let i = 0; i < 4096; i++) {
    if (bucketCounts[i] > bestCount) {
      bestCount = bucketCounts[i];
      bestBucket = i;
    }
  }

  const count = Math.max(bestCount, 1);
  return {
    bgR: bucketSumR[bestBucket] / count,
    bgG: bucketSumG[bestBucket] / count,
    bgB: bucketSumB[bestBucket] / count,
    transparentBorderRatio: borderTotal > 0 ? transparentCount / borderTotal : 0,
  };
}

/**
 * 构建前景掩码 (1=前景, 0=背景)：支持透明通道与基于边缘泛洪的任意纯色/微渐变去背景
 */
function buildForegroundMask(
  imgData: Uint8ClampedArray,
  width: number,
  height: number,
  alphaThreshold: number,
  autoRemoveBackground: boolean,
  backgroundTolerance: number,
  removeDarkBackground: boolean,
  brightnessThreshold: number,
): Uint8Array {
  const total = width * height;
  const fgMask = new Uint8Array(total);
  const { bgR, bgG, bgB, transparentBorderRatio } = estimateBorderBackgroundColor(
    imgData,
    width,
    height,
  );

  // 若图片边缘本身有明显透明像素，直接走透明通道掩码
  const hasAlphaCutout = transparentBorderRatio > 0.35;

  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const a = imgData[idx + 3];
    if (a < alphaThreshold) {
      continue;
    }
    const r = imgData[idx] / 255;
    const g = imgData[idx + 1] / 255;
    const b = imgData[idx + 2] / 255;
    if (removeDarkBackground && r + g + b <= brightnessThreshold) {
      continue;
    }
    fgMask[i] = 1;
  }

  if (hasAlphaCutout || !autoRemoveBackground) {
    return fgMask;
  }

  // BFS 边缘泛洪抠图：仅从画布四边连通扩展，完整保留主体内部暗部细节
  const isBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  const tolSq = backgroundTolerance * backgroundTolerance;
  const softTolSq = (backgroundTolerance * 1.38) * (backgroundTolerance * 1.38);
  const stepTolSq = (backgroundTolerance * 0.42) * (backgroundTolerance * 0.42);

  const distSqToBg = (pixelIdx: number): number => {
    const idx = pixelIdx * 4;
    const dr = imgData[idx] / 255 - bgR;
    const dg = imgData[idx + 1] / 255 - bgG;
    const db = imgData[idx + 2] / 255 - bgB;
    return dr * dr + dg * dg + db * db;
  };

  const trySeed = (x: number, y: number) => {
    const p = y * width + x;
    if (isBg[p]) return;
    if (fgMask[p] === 0 || distSqToBg(p) <= tolSq) {
      isBg[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < width; x++) {
    trySeed(x, 0);
    if (height > 1) trySeed(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    trySeed(0, y);
    if (width > 1) trySeed(width - 1, y);
  }

  while (head < tail) {
    const curr = queue[head++];
    const cx = curr % width;
    const cy = (curr - cx) / width;
    const cIdx = curr * 4;
    const cr = imgData[cIdx] / 255;
    const cg = imgData[cIdx + 1] / 255;
    const cb = imgData[cIdx + 2] / 255;

    const visitNeighbor = (nx: number, ny: number) => {
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) return;
      const np = ny * width + nx;
      if (isBg[np]) return;
      if (fgMask[np] === 0) {
        isBg[np] = 1;
        queue[tail++] = np;
        return;
      }
      const dBg = distSqToBg(np);
      if (dBg <= tolSq) {
        isBg[np] = 1;
        queue[tail++] = np;
        return;
      }
      if (dBg <= softTolSq) {
        const nIdx = np * 4;
        const dr = imgData[nIdx] / 255 - cr;
        const dg = imgData[nIdx + 1] / 255 - cg;
        const db = imgData[nIdx + 2] / 255 - cb;
        if (dr * dr + dg * dg + db * db <= stepTolSq) {
          isBg[np] = 1;
          queue[tail++] = np;
        }
      }
    };

    visitNeighbor(cx - 1, cy);
    visitNeighbor(cx + 1, cy);
    visitNeighbor(cx, cy - 1);
    visitNeighbor(cx, cy + 1);
  }

  // 1px 边缘溢色净化：去除 JPG 压缩过渡带的背景泛色毛边
  const fringeRemove = new Uint8Array(total);
  const fringeTolSq = (backgroundTolerance * 1.26) * (backgroundTolerance * 1.26);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (isBg[p] || fgMask[p] === 0) continue;
      const touchesBg =
        isBg[p - 1] || isBg[p + 1] || isBg[p - width] || isBg[p + width];
      if (touchesBg && distSqToBg(p) <= fringeTolSq) {
        fringeRemove[p] = 1;
      }
    }
  }

  for (let i = 0; i < total; i++) {
    if (isBg[i] || fringeRemove[i]) {
      fgMask[i] = 0;
    }
  }

  return fgMask;
}

/**
 * 将已绘制好的离屏 Canvas 采样为 Cesium ENU 局部坐标与归一化颜色点云
 */
export function sampleCanvasToFormation(
  canvas: HTMLCanvasElement,
  count: number,
  options: CanvasFormationOptions = {},
): CustomDroneFormation {
  const {
    physicalWidth = 260,
    zOffset = 0,
    thickness = 4,
    alphaThreshold = 128,
    autoRemoveBackground = false,
    backgroundTolerance = 0.24,
    removeDarkBackground = false,
    brightnessThreshold = 0.15,
    autoCrop = true,
    edgeWeightRatio = 0.42,
    reliefDepth = 10,
    colorSaturationBoost = 1.28,
    step = 2,
    name = 'canvas-formation',
  } = options;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('sampleCanvasToFormation: 无法获取 Canvas 2D 上下文');
  }

  const { width, height } = canvas;
  const imgData = ctx.getImageData(0, 0, width, height).data;

  // 1. 生成前景掩码；若智能抠图过激导致全空，则安全回退到基础 alpha 掩码
  let fgMask = buildForegroundMask(
    imgData,
    width,
    height,
    alphaThreshold,
    autoRemoveBackground,
    backgroundTolerance,
    removeDarkBackground,
    brightnessThreshold,
  );

  let fgCount = 0;
  for (let i = 0; i < fgMask.length; i++) {
    if (fgMask[i]) fgCount += 1;
  }

  if (fgCount === 0 && autoRemoveBackground) {
    fgMask = buildForegroundMask(
      imgData,
      width,
      height,
      alphaThreshold,
      false,
      backgroundTolerance,
      removeDarkBackground,
      brightnessThreshold,
    );
  }

  // 2. 计算全图亮度场与 Sobel 特征梯度，分离轮廓/纹理特征像素与填充像素
  const total = width * height;
  const lumaMap = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    lumaMap[i] =
      (0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2]) / 255;
  }

  const collectWithStep = (sampleStep: number) => {
    const edgeList: SampledPixel[] = [];
    const fillList: SampledPixel[] = [];
    const safeStep = Math.max(1, Math.floor(sampleStep));

    let minX = width;
    let maxX = -1;
    let minY = height;
    let maxY = -1;

    for (let y = 0; y < height; y += safeStep) {
      for (let x = 0; x < width; x += safeStep) {
        const p = y * width + x;
        if (fgMask[p] === 0) continue;

        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;

        const idx = p * 4;
        const luma = lumaMap[p];
        const [r, g, b] = boostColor(
          imgData[idx] / 255,
          imgData[idx + 1] / 255,
          imgData[idx + 2] / 255,
          luma,
          colorSaturationBoost,
        );

        const pixel: SampledPixel = { x, y, r, g, b, luma };
        fillList.push(pixel);

        // 判断外轮廓（邻域存在背景）或内部强纹理 Sobel 梯度（如龙须、龙鳞脊线）
        let isOuterBoundary =
          x === 0 || x >= width - 1 || y === 0 || y >= height - 1;
        let sobelGrad = 0;
        if (!isOuterBoundary) {
          isOuterBoundary =
            fgMask[p - 1] === 0 ||
            fgMask[p + 1] === 0 ||
            fgMask[p - width] === 0 ||
            fgMask[p + width] === 0;

          const tl = lumaMap[p - width - 1];
          const tc = lumaMap[p - width];
          const tr = lumaMap[p - width + 1];
          const ml = lumaMap[p - 1];
          const mr = lumaMap[p + 1];
          const bl = lumaMap[p + width - 1];
          const bc = lumaMap[p + width];
          const br = lumaMap[p + width + 1];
          const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
          const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
          sobelGrad = Math.hypot(gx, gy);
        }

        if (isOuterBoundary || sobelGrad > 0.42) {
          edgeList.push(pixel);
        }
      }
    }

    return { edgeList, fillList, minX, maxX, minY, maxY };
  };

  let sampled = collectWithStep(step);
  if (sampled.fillList.length === 0 && step > 1) {
    sampled = collectWithStep(1);
  }

  if (sampled.fillList.length === 0) {
    throw new Error('Canvas 中未采样到有效像素，请检查绘制内容、透明度阈值或去背景容差。');
  }

  // 3. 对轮廓点与内部填充点分别进行 Fisher-Yates 洗牌并按配额加权组合
  shuffleInPlace(sampled.edgeList);
  shuffleInPlace(sampled.fillList);

  const clampedEdgeRatio = Math.max(0, Math.min(0.85, edgeWeightRatio));
  const edgeQuota =
    sampled.edgeList.length > 0
      ? Math.min(Math.round(count * clampedEdgeRatio), sampled.edgeList.length)
      : 0;

  // 4. 计算 Auto-Crop 居中边界与 ENU 米制缩放
  const cropMinX = autoCrop ? sampled.minX : 0;
  const cropMaxX = autoCrop ? sampled.maxX : width - 1;
  const cropMinY = autoCrop ? sampled.minY : 0;
  const cropMaxY = autoCrop ? sampled.maxY : height - 1;

  const spanX = Math.max(cropMaxX - cropMinX, 1);
  const centerX = (cropMinX + cropMaxX) * 0.5;
  const centerY = (cropMinY + cropMaxY) * 0.5;
  const scale = physicalWidth / spanX;

  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    let p: SampledPixel;
    let isReused = false;
    if (i < edgeQuota) {
      p = sampled.edgeList[i];
    } else {
      const fillIdx = i - edgeQuota;
      p = sampled.fillList[fillIdx % sampled.fillList.length];
      isReused = fillIdx >= sampled.fillList.length;
    }

    const jitter = isReused ? (Math.random() - 0.5) * 1.3 : 0;
    const i3 = i * 3;

    positions[i3] = (p.x - centerX) * scale + jitter;
    positions[i3 + 1] = (p.luma - 0.5) * reliefDepth + (Math.random() - 0.5) * thickness;
    positions[i3 + 2] = (centerY - p.y) * scale + zOffset + jitter;

    colors[i3] = p.r;
    colors[i3 + 1] = p.g;
    colors[i3 + 2] = p.b;
  }

  return {
    name,
    positions,
    colors,
  };
}

/**
 * 将中文文字（支持多行）转换为渐变发光无人机点云阵型
 */
export function createTextFormation(
  text: string,
  count: number,
  options: TextFormationOptions = {},
): CustomDroneFormation {
  const cleanText = text.trim() || '星河璀璨';
  const lines = cleanText.split(/\r?\n/).filter((l) => l.length > 0);
  const maxChars = Math.max(...lines.map((l) => Array.from(l).length), 1);

  const fontSize =
    options.fontSize ??
    Math.round(Math.max(76, Math.min(130, 540 / Math.max(maxChars, 3))));
  const fontFamily = options.fontFamily ?? '"PingFang SC", "Microsoft YaHei", sans-serif';

  const canvas = document.createElement('canvas');
  const paddingX = 64;
  const paddingY = 48;
  canvas.width = Math.max(560, Math.min(1100, Math.round(maxChars * fontSize * 1.08 + paddingX)));
  canvas.height = Math.max(220, Math.round(lines.length * fontSize * 1.28 + paddingY));

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('createTextFormation: 无法创建离屏 Canvas 2D 上下文');
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const gradient = ctx.createLinearGradient(0, 0, canvas.width, 0);
  gradient.addColorStop(0, options.colorStart ?? '#00f2fe');
  gradient.addColorStop(1, options.colorEnd ?? '#ffd700');

  ctx.fillStyle = gradient;
  ctx.font = `bold ${fontSize}px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const lineHeight = fontSize * 1.22;
  const startY = canvas.height * 0.5 - ((lines.length - 1) * lineHeight) * 0.5;
  lines.forEach((line, idx) => {
    ctx.fillText(line, canvas.width * 0.5, startY + idx * lineHeight);
  });

  return sampleCanvasToFormation(canvas, count, {
    physicalWidth: 260,
    zOffset: 0,
    thickness: 4,
    autoRemoveBackground: false,
    autoCrop: true,
    edgeWeightRatio: 0.35,
    reliefDepth: 4,
    colorSaturationBoost: 1.12,
    step: 2,
    name: `text:${cleanText}`,
    ...options,
  });
}

/**
 * 将图片 URL、DataURL 或本地 File/Blob 转换为无人机点云阵型（默认启用智能去背景、自动裁切与轮廓加权）
 */
export function createImageFormation(
  source: string | File | Blob,
  count: number,
  options: ImageFormationOptions = {},
): Promise<CustomDroneFormation> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    let objectUrl: string | null = null;

    if (typeof source === 'string') {
      if (!source.startsWith('data:') && !source.startsWith('blob:')) {
        img.crossOrigin = 'anonymous';
      }
      img.src = source;
    } else {
      objectUrl = URL.createObjectURL(source);
      img.src = objectUrl;
    }

    const cleanup = () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      }
    };

    img.onload = () => {
      try {
        const maxDim = options.maxDim ?? 360;
        const ratio = Math.min(
          maxDim / Math.max(img.width, 1),
          maxDim / Math.max(img.height, 1),
          1,
        );
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * ratio));
        canvas.height = Math.max(1, Math.round(img.height * ratio));

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('createImageFormation: 无法创建离屏 Canvas 2D 上下文');
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const formation = sampleCanvasToFormation(canvas, count, {
          physicalWidth: 260,
          zOffset: 0,
          thickness: 3,
          autoRemoveBackground: true,
          backgroundTolerance: 0.24,
          autoCrop: true,
          edgeWeightRatio: 0.42,
          reliefDepth: 10,
          colorSaturationBoost: 1.3,
          step: 1,
          name: typeof source === 'string' ? 'image:url' : 'image:file',
          ...options,
        });
        cleanup();
        resolve(formation);
      } catch (err) {
        cleanup();
        reject(err);
      }
    };

    img.onerror = () => {
      cleanup();
      reject(new Error('图片加载失败，请检查图片路径或跨域权限 (CORS)。'));
    };
  });
}
