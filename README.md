# Cesium Shadertoy & GPU 粒子材质库（无人机蜂群 + 图文阵型 + 烟花 + 水域 + 降雪）

本项目基于 **Vite + TypeScript + Cesium** 构建，提供 4 套**零业务耦合、传入必要参数即可一键调用**的 Cesium 特效与材质模块：
1. **GPU 粒子无人机蜂群 (`GL_POINTS`)**：自定义 `DroneParticlePrimitive`，支持 **中文文字 / 图片 Logo 转 3D 点云阵型**、局部 ENU 防抖、三次缓动插值与 `ADDITIVE_BLEND` 径向光晕。
2. **3D 烟花绽放 (`wttfzN`)**：[`fireworks with fake physics`](https://www.shadertoy.com/view/wttfzN)
3. **大面积程序化水域 (`MdXyzX`)**：[`Very fast procedural ocean`](https://www.shadertoy.com/view/MdXyzX)
4. **环境降雪天气 (`4lfcz4`)**：[`Snow is falling`](https://www.shadertoy.com/view/4lfcz4)

---

## 一、如何引入到自己的 Cesium 项目

整个 `src/materials/` 目录**仅依赖 `cesium`**，复制到自己项目的 `src/materials/` 即可直接引入调用：

```text
src/materials/
├── index.ts                  # 统一导出入口
├── droneSwarmShader.ts       # GPU 粒子无人机蜂群 VS / FS
├── droneFormationSampler.ts  # sampleCanvasToFormation / createTextFormation / createImageFormation
├── DroneSwarmPrimitive.ts    # createDroneSwarm / DroneParticlePrimitive / generateDroneFormation
├── fireworksShader.ts        # wttfzN 烟花绽放 GLSL
├── FireworksMaterial.ts      # createFireworks / createFireworksMaterial
├── oceanWaterShader.ts       # MdXyzX 大面积水域 GLSL
├── OceanWaterMaterial.ts     # createOceanWater / createOceanWaterMaterial
├── snowWeatherShader.ts      # 4lfcz4 环境降雪 GLSL
├── SnowWeatherMaterial.ts    # createSnowWeather / createSnowMaterial
└── performance.ts            # applyPerformanceProfile / attachVisibilityThrottle 性能与节能管理
```

---

## 二、无人机蜂群 + 中文文字 / 图片 Logo 阵型示例

### 方式 A：一行生成中文文字与图片阵型并自动编排

```ts
import {
  createDroneSwarm,
  createTextFormation,
  createImageFormation,
} from './materials';

const COUNT = 4000;
const textForm = createTextFormation('星河璀璨', COUNT, {
  colorStart: '#00f2fe',
  colorEnd: '#ff6ec7',
  physicalWidth: 320,
});
const logoForm = await createImageFormation('/logo.png', COUNT, {
  physicalWidth: 260,
  autoRemoveBackground: true, // 自动识别边缘主色并 BFS 泛洪去背（支持红/白/蓝/黑等任意纯色背景）
  backgroundTolerance: 0.24,  // 色差容差
  edgeWeightRatio: 0.42,      // 轮廓与高梯度细节（如龙须/龙爪）加权占比
  reliefDepth: 10,            // 亮度 3D 浮雕深度（米）
  autoCrop: true,             // 自动裁切周围空白居中
});

const swarm = createDroneSwarm(viewer, {
  position: [123.076, 30.011, 210], // 表演中心经纬度 [lon, lat, height]
  count: COUNT,
  headingDeg: 38,                   // 正面朝向地理方位角（默认 180 朝正南）
  formations: [textForm, 'heart', logoForm, 'sphere'],
});

// 运行时动态调整机群规模、变换文字或调整朝向
await swarm.setCount(12000);
swarm.setTextFormation('你好世界', { colorStart: '#ffd700', colorEnd: '#ff4081' });
swarm.setHeading(90); // 转向正东
```

### 方式 B：底层使用任意自定义离屏 Canvas

```ts
import { sampleCanvasToFormation } from './materials';

// 在自己的 canvas 上任意绘图后采样为 Float32Array 点云
const customFormation = sampleCanvasToFormation(myCanvas, 4000, {
  physicalWidth: 260,
  zOffset: 0,
  thickness: 5,
  alphaThreshold: 128,
  removeDarkBackground: false,
  step: 2,
});

swarm.setFormation(customFormation);
```

---

## 三、3D 烟花、大面积水域与环境降雪调用示例

```ts
import { createFireworks, createOceanWater, createSnowWeather } from './materials';

// 1. 3D 烟花绽放
const fw = createFireworks(viewer, {
  position: [123.068, 30.008, 0],
  preset: 'celebration', // 'celebration' | 'romantic' | 'grandFinale'
});

// 2. 大面积水域
const water = createOceanWater(viewer, {
  positions: [122.65, 29.70, 123.55, 29.70, 123.55, 30.50, 122.65, 30.50],
  waveScale: 0.032,
});

// 3. 环境降雪天气
const snow = createSnowWeather(viewer, {
  preset: 'moderate', // 'light' | 'moderate' | 'blizzard' | 'clear'
});
```

---

## 四、性能优化与设备负载控制 (`applyPerformanceProfile`)

项目内全部 4 套材质均做了针对性 GPU/CPU 减负（单遍解析海洋法线、烟花包围圆早退 + 距离自动剔除、降雪高空自动停用 Pass、无人机无 `sqrt` 光晕）。在外部项目中可直接调用一键性能档位与后台休眠：

```ts
import { applyPerformanceProfile, attachVisibilityThrottle } from './materials';

// 一键切换 'high'（高画质）| 'balanced'（1.0x 均衡推荐）| 'eco'（省电低载）
applyPerformanceProfile(viewer, 'balanced', {
  waters: [water.controller],
  fireworks: [fw],
  snow: snow.controller,
  droneSwarms: [swarm],
});

// 页面切入后台不可见时自动暂停渲染，避免设备发热耗电
attachVisibilityThrottle(viewer);
```

---

## 五、本地运行演示项目

```bash
npm install
npm run dev
```

访问 `http://localhost:5173`，可在右上角面板的「无人机 (GPU)」「烟花 (wttfzN)」「天气 (4lfcz4)」「水域 (MdXyzX)」标签页中实时调试图文阵型转换与多特效叠加效果。
