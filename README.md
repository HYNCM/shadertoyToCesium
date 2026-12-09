# Cesium Shadertoy 材质库（大面积水域 + 环境降雪天气）

本项目基于 **Vite + TypeScript + Cesium** 构建，将两个 Shadertoy 着色器移植并封装为**零业务耦合、传入必要参数即可一键调用**的 Cesium 材质方法：
1. **大面积程序化水域 (`MdXyzX`)**：[`Very fast procedural ocean`](https://www.shadertoy.com/view/MdXyzX)
2. **环境降雪天气 (`4lfcz4`)**：[`Snow is falling`](https://www.shadertoy.com/view/4lfcz4)

---

## 一、如何引入到自己的 Cesium 项目

整个 `src/materials/` 目录**仅依赖 `cesium`**，将下面 5 个文件复制到自己项目的 `src/materials/` 即可直接引入调用：

```text
src/materials/
├── index.ts                 # 统一导出入口
├── oceanWaterShader.ts      # MdXyzX 大面积水域 GLSL
├── OceanWaterMaterial.ts    # createOceanWater / createOceanWaterMaterial
├── snowWeatherShader.ts     # 4lfcz4 环境降雪 GLSL
└── SnowWeatherMaterial.ts   # createSnowWeather / createSnowMaterial
```

---

## 二、大面积水域材质调用示例 (`createOceanWater`)

### 方式 A：一行创建贴合地球曲率的大面积水域

支持 **扁平经纬度数组**、`[[lon, lat], ...]` 点对数组、`Cesium.Cartesian3[]` 或 `rectangle` 矩形范围：

```ts
import { createOceanWater } from './materials';

// 1. 传入多边形坐标或矩形即可创建
const water = createOceanWater(viewer, {
  positions: [
    122.65, 29.70,
    123.55, 29.70,
    123.55, 30.50,
    122.65, 30.50,
  ],
  // 也支持矩形范围：
  // rectangle: { west: 122.65, south: 29.70, east: 123.55, north: 30.50 },
  height: 0,           // 可选：水面海拔（米）
  waveScale: 0.032,    // 可选：波浪频率缩放
  waveHeight: 1.35,    // 可选：浪高强度
  dragMult: 0.38,      // 可选：波峰拖拽锐度
  deepColor: '#051a33',
  shallowColor: '#0b526e',
});

// 实时调整参数 / 显隐 / 销毁
water.update({ waveSpeed: 1.4, sunElevation: 15 });
water.setVisible(true);
// water.destroy();
```

### 方式 B：仅获取 `Cesium.Material` 用于自定义 Primitive

```ts
import { createOceanWaterMaterial } from './materials';

const waterMat = createOceanWaterMaterial(viewer, {
  center: [123.1, 30.1], // 水域参考中心（经纬度或 Cartesian3）
  waveScale: 0.04,
});

const appearance = new Cesium.EllipsoidSurfaceAppearance({
  material: waterMat.material,
  translucent: true,
});
```

### `createOceanWater` 核心参数说明

| 参数 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `positions` / `rectangle` | 二选一必填 | - | 多边形顶点（`number[]` / `[lon, lat][]` / `Cartesian3[]`）或矩形范围 |
| `height` | 否 | `0` | 水面海拔高度（米） |
| `granularityDeg` | 否 | `0.025` | 贴合地球曲率的网格细分粒度（度） |
| `waveScale` | 否 | `0.032` | 波浪频率缩放（越小波长越长） |
| `waveHeight` | 否 | `1.35` | 波浪法线高度强度 |
| `waveSpeed` | 否 | `1.0` | 波浪动画速度倍率 |
| `dragMult` | 否 | `0.38` | 水平拖拽锐度（`MdXyzX` 核心波峰形状） |
| `alpha` | 否 | `0.92` | 水体基础不透明度 |
| `deepColor` / `shallowColor` | 否 | `#051a33` / `#0b526e` | 深海基色与次表面散射浅水色 |

---

## 三、环境降雪天气调用示例 (`createSnowWeather`)

### 方式 A：一行开启全局 3D 深度寒雾 + 降雪天气

```ts
import { createSnowWeather } from './materials';

// 直接传入预设或自定义参数
const snow = createSnowWeather(viewer, {
  preset: 'moderate', // 'light' 微雪 | 'moderate' 中雪 | 'blizzard' 暴风雪 | 'clear' 关闭
  autoAltitudeFade: true, // 高空（5~22km）自动平滑淡出
});

// 运行时切换预设、更新参数或开关
snow.setPreset('blizzard');
snow.update({ windWidth: 0.5, fogStrength: 0.45 });
snow.setEnabled(false);
// snow.destroy();
```

### 方式 B：仅获取带动画驱动的降雪 `Cesium.Material`

```ts
import { createSnowMaterial } from './materials';

const snowMat = createSnowMaterial(viewer, {
  preset: 'light',
  layers: 36,
});

// 将 snowMat.material 赋给任意自定义 Primitive / 幕布 Appearance
// 销毁时调用：snowMat.destroy();
```

### `createSnowWeather` 核心参数说明

| 参数 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `preset` | 否 | `'moderate'` | 预设等级：`'light'` / `'moderate'` / `'blizzard'` / `'clear'` |
| `enabled` | 否 | `true` | 是否开启降雪环境天气 |
| `layers` | 否 | `42` | 视差降雪层数（`10 ~ 66`） |
| `fallSpeed` | 否 | `0.42` | 雪花下落速度 |
| `windWidth` | 否 | `0.34` | 横向风偏摆动幅度 |
| `fogStrength` | 否 | `0.38` | 基于 3D 深度的冬日寒雾强度 |
| `autoAltitudeFade` | 否 | `true` | 高空（`fadeStartAltitude`~`fadeEndAltitude`）自动淡出 |

---

## 四、本地运行演示项目

```bash
npm install
npm run dev
```

访问 `http://localhost:5173`，可在右上角控制面板的「环境天气 (4lfcz4)」与「大面积水域 (MdXyzX)」标签页中实时调试参数与切换视角。
