# Cesium Shadertoy 材质库（烟花绽放 + 大面积水域 + 环境降雪）

本项目基于 **Vite + TypeScript + Cesium** 构建，将三个 Shadertoy 着色器移植并封装为**零业务耦合、传入必要参数即可一键调用**的 Cesium 材质方法：
1. **3D 烟花绽放 (`wttfzN`)**：[`fireworks with fake physics`](https://www.shadertoy.com/view/wttfzN)
2. **大面积程序化水域 (`MdXyzX`)**：[`Very fast procedural ocean`](https://www.shadertoy.com/view/MdXyzX)
3. **环境降雪天气 (`4lfcz4`)**：[`Snow is falling`](https://www.shadertoy.com/view/4lfcz4)

---

## 一、如何引入到自己的 Cesium 项目

整个 `src/materials/` 目录**仅依赖 `cesium`**，复制到自己项目的 `src/materials/` 即可直接引入调用：

```text
src/materials/
├── index.ts                 # 统一导出入口
├── fireworksShader.ts       # wttfzN 烟花绽放 GLSL
├── FireworksMaterial.ts     # createFireworks / createFireworksMaterial
├── oceanWaterShader.ts      # MdXyzX 大面积水域 GLSL
├── OceanWaterMaterial.ts    # createOceanWater / createOceanWaterMaterial
├── snowWeatherShader.ts     # 4lfcz4 环境降雪 GLSL
└── SnowWeatherMaterial.ts   # createSnowWeather / createSnowMaterial
```

---

## 二、3D 烟花绽放调用示例 (`createFireworks`)

### 方式 A：一行在指定经纬度上空绽放烟花

```ts
import { createFireworks } from './materials';

const fw = createFireworks(viewer, {
  position: [123.07, 30.01, 0], // 发射锚点经纬度 [lon, lat, height]
  width: 1500,                  // 烟花幕布横向宽度（米）
  height: 950,                  // 烟花幕布竖直高度（米）
  preset: 'celebration',        // 'celebration' 盛大庆典 | 'romantic' 柔和星火 | 'grandFinale' 密集齐放
  billboard: true,              // 绕天顶轴水平朝向相机
});

fw.setPreset('grandFinale');
fw.update({ brightness: 2.0, gravity: 8.5 });
fw.setVisible(true);
// fw.destroy();
```

### 方式 B：仅获取动态烟花 `Cesium.Material`

```ts
import { createFireworksMaterial } from './materials';

const fwMat = createFireworksMaterial(viewer, { preset: 'romantic' });
// 将 fwMat.material 赋给自定义 Primitive 的 MaterialAppearance
```

### `createFireworks` 核心参数说明

| 参数 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `position` | 是 | - | 发射基准点坐标（`[lon, lat]` / `[lon, lat, height]` / `Cartesian3`） |
| `width` / `height` | 否 | `1600` / `1000` | 烟花幕布三维尺寸（米） |
| `billboard` | 否 | `true` | 是否水平圆柱朝向相机 |
| `preset` | 否 | `'celebration'` | 预设模式：`'celebration'` / `'romantic'` / `'grandFinale'` |
| `numRockets` | 否 | `4` | 同时发射的火箭组数（`1 ~ 8`） |
| `particlesMax` | 否 | `160` | 单发最大粒子数（最高 `200`） |
| `speed` | 否 | `0.85` | 动画时间流速倍率 |
| `explosionScale` | 否 | `1.0` | 爆炸散开半径缩放 |
| `brightness` | 否 | `1.5` | 焰火整体亮度倍率 |
| `gravity` | 否 | `9.81` | 粒子抛物线重力下坠系数 |

---

## 三、大面积水域调用示例 (`createOceanWater`)

```ts
import { createOceanWater } from './materials';

const water = createOceanWater(viewer, {
  positions: [122.65, 29.70, 123.55, 29.70, 123.55, 30.50, 122.65, 30.50],
  height: 0,
  waveScale: 0.032,
  waveHeight: 1.35,
  dragMult: 0.38,
});

water.update({ waveSpeed: 1.4, sunElevation: 15 });
```

也可通过 `createOceanWaterMaterial(viewer, { center: [lon, lat] })` 仅获取带 RTE 双精度防抖的 `Cesium.Material`。

---

## 四、环境降雪天气调用示例 (`createSnowWeather`)

```ts
import { createSnowWeather } from './materials';

const snow = createSnowWeather(viewer, {
  preset: 'moderate', // 'light' | 'moderate' | 'blizzard' | 'clear'
  autoAltitudeFade: true,
});

snow.setPreset('blizzard');
snow.setEnabled(false);
```

也可通过 `createSnowMaterial(viewer, { preset: 'light' })` 仅获取带动画同步的 `Cesium.Material`。

---

## 五、本地运行演示项目

```bash
npm install
npm run dev
```

访问 `http://localhost:5173`，可在右上角面板的「烟花 (wttfzN)」「天气 (4lfcz4)」「水域 (MdXyzX)」标签页中实时调试并组合多种效果。
