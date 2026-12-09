import * as Cesium from 'cesium';
import type { OceanWaterController } from './OceanWaterMaterial';
import type { FireworksInstance } from './FireworksMaterial';
import type { SnowWeatherController } from './SnowWeatherMaterial';
import type { DroneSwarmInstance } from './DroneSwarmPrimitive';

/** 设备性能档位 */
export type PerformanceProfile = 'high' | 'balanced' | 'eco';

/** 性能档位参数配置 */
export interface PerformancePresetConfig {
  label: string;
  description: string;
  /** 渲染分辨率缩放（<= devicePixelRatio，1.0 可在 Retina 屏节省 75% 像素负载） */
  resolutionScale: number;
  /** 是否启用 FXAA 抗锯齿 */
  fxaa: boolean;
  /** MdXyzX 水域最大叠加倍频数 */
  waterMaxOctaves: number;
  /** wttfzN 烟花粒子采样质量系数 */
  fireworksQualityScale: number;
  /** 4lfcz4 降雪层数质量系数 */
  snowQualityScale: number;
  /** GPU 粒子无人机最大点像素半径 */
  droneMaxPointSize: number;
}

/** 性能档位配置表 */
export const PERFORMANCE_PRESETS: Record<PerformanceProfile, PerformancePresetConfig> = {
  high: {
    label: '高画质',
    description: '高倍频海浪与原生高清渲染，适合独立显卡',
    resolutionScale: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2.0) : 1.5,
    fxaa: true,
    waterMaxOctaves: 18,
    fireworksQualityScale: 1.0,
    snowQualityScale: 1.0,
    droneMaxPointSize: 22,
  },
  balanced: {
    label: '均衡 (推荐)',
    description: '1.0x 分辨率 + 解析法线优化，流畅省电兼顾画质',
    resolutionScale: 1.0,
    fxaa: true,
    waterMaxOctaves: 14,
    fireworksQualityScale: 0.85,
    snowQualityScale: 0.8,
    droneMaxPointSize: 18,
  },
  eco: {
    label: '省电低载',
    description: '降低像素填充与着色器迭代，适合核显或笔记本续航',
    resolutionScale: 0.78,
    fxaa: false,
    waterMaxOctaves: 9,
    fireworksQualityScale: 0.52,
    snowQualityScale: 0.5,
    droneMaxPointSize: 13,
  },
};

/** 需同步调控的材质实例集合 */
export interface PerformanceTargets {
  waters?: OceanWaterController[];
  fireworks?: FireworksInstance[];
  snow?: SnowWeatherController | null;
  droneSwarms?: DroneSwarmInstance[];
}

/**
 * 一键为 Cesium 场景及全部材质应用性能档位，显著控制 GPU 填充率与 ALU 负载
 */
export function applyPerformanceProfile(
  viewer: Cesium.Viewer,
  profile: PerformanceProfile,
  targets: PerformanceTargets = {},
): PerformancePresetConfig {
  const cfg = PERFORMANCE_PRESETS[profile];

  // 刷新高画质时的实时设备像素比
  const resolutionScale =
    profile === 'high' && typeof window !== 'undefined'
      ? Math.min(window.devicePixelRatio || 1, 2.0)
      : cfg.resolutionScale;

  viewer.resolutionScale = resolutionScale;
  viewer.scene.postProcessStages.fxaa.enabled = cfg.fxaa;

  if (targets.waters) {
    for (const water of targets.waters) {
      water.updateOptions({ maxOctaves: cfg.waterMaxOctaves });
    }
  }

  if (targets.fireworks) {
    for (const fw of targets.fireworks) {
      fw.update({ qualityScale: cfg.fireworksQualityScale });
    }
  }

  if (targets.snow) {
    targets.snow.updateOptions({ qualityScale: cfg.snowQualityScale });
  }

  if (targets.droneSwarms) {
    for (const swarm of targets.droneSwarms) {
      swarm.update({ maxPointSize: cfg.droneMaxPointSize });
    }
  }

  return {
    ...cfg,
    resolutionScale,
  };
}

/**
 * 页面切入后台不可见时自动暂停渲染循环，切回前台时立即恢复，避免设备后台空载发热
 */
export function attachVisibilityThrottle(viewer: Cesium.Viewer): () => void {
  if (typeof document === 'undefined') {
    return () => {};
  }

  const onVisibilityChange = () => {
    if (viewer.isDestroyed()) {
      return;
    }
    viewer.useDefaultRenderLoop = !document.hidden;
    if (!document.hidden) {
      viewer.resize();
      viewer.render();
    }
  };

  document.addEventListener('visibilitychange', onVisibilityChange);
  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    if (!viewer.isDestroyed()) {
      viewer.useDefaultRenderLoop = true;
    }
  };
}
