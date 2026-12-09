import * as Cesium from 'cesium';
import {
  SNOW_WEATHER_FABRIC_SOURCE,
  SNOW_WEATHER_POST_PROCESS_FS,
} from './snowWeatherShader';

/** Cesium Fabric 材质缓存注册名称 */
export const SNOW_WEATHER_MATERIAL_TYPE = 'SnowWeather4lfcz4';

/** 天气等级预设键值 */
export type SnowWeatherPresetKey = 'light' | 'moderate' | 'blizzard' | 'clear';

/** 4lfcz4 环境降雪天气参数接口 */
export interface SnowWeatherOptions {
  /** 是否启用环境天气 */
  enabled: boolean;
  /** 雪花视差层数（对应 4lfcz4 中的 LAYERS，范围 10 ~ 66） */
  layers: number;
  /** 景深层次跨度（对应 4lfcz4 中的 DEPTH） */
  depthSpread: number;
  /** 横向风力摆动幅宽（对应 4lfcz4 中的 WIDTH） */
  windWidth: number;
  /** 下落速度倍率（对应 4lfcz4 中的 SPEED） */
  fallSpeed: number;
  /** 雪花空间尺寸缩放（越大雪花越密越小） */
  flakeScale: number;
  /** 雪花亮度强度 */
  snowIntensity: number;
  /** 冬日寒雾覆盖强度 */
  fogStrength: number;
  /** 3D 距离雾指数衰减系数 */
  fogDensity: number;
  /** 场景冷色调氛围强度 */
  coldTint: number;
  /** 是否随相机海拔升高自动淡出天气效果 */
  autoAltitudeFade: boolean;
  /** 高空开始淡出的海拔高度（米） */
  fadeStartAltitude: number;
  /** 高空完全淡出的海拔高度（米） */
  fadeEndAltitude: number;
  /** 雪花色调（十六进制颜色） */
  snowColor: string;
  /** 寒雾色调（十六进制颜色） */
  fogColor: string;
  /** 层数质量缩放系数（0.35 ~ 1.0，默认 0.8，平衡视觉与全屏负载） */
  qualityScale: number;
}

/** 默认中雪环境天气配置 */
export const DEFAULT_SNOW_WEATHER_OPTIONS: SnowWeatherOptions = {
  enabled: true,
  layers: 42,
  depthSpread: 0.22,
  windWidth: 0.34,
  fallSpeed: 0.42,
  flakeScale: 1.0,
  snowIntensity: 0.95,
  fogStrength: 0.38,
  fogDensity: 0.00018,
  coldTint: 0.22,
  autoAltitudeFade: true,
  fadeStartAltitude: 5000,
  fadeEndAltitude: 22000,
  snowColor: '#f4f9ff',
  fogColor: '#bfd0e2',
  qualityScale: 0.8,
};

/** 一键天气预设配置表 */
export const SNOW_WEATHER_PRESETS: Record<
  SnowWeatherPresetKey,
  { label: string; patch: Partial<SnowWeatherOptions> }
> = {
  light: {
    label: '微雪',
    patch: {
      enabled: true,
      layers: 24,
      depthSpread: 0.16,
      windWidth: 0.2,
      fallSpeed: 0.24,
      flakeScale: 1.05,
      snowIntensity: 0.72,
      fogStrength: 0.22,
      fogDensity: 0.00012,
      coldTint: 0.14,
    },
  },
  moderate: {
    label: '中雪',
    patch: {
      ...DEFAULT_SNOW_WEATHER_OPTIONS,
    },
  },
  blizzard: {
    label: '暴风雪',
    patch: {
      enabled: true,
      layers: 66,
      depthSpread: 0.28,
      windWidth: 0.65,
      fallSpeed: 0.72,
      flakeScale: 1.15,
      snowIntensity: 1.25,
      fogStrength: 0.58,
      fogDensity: 0.00035,
      coldTint: 0.35,
    },
  },
  clear: {
    label: '晴朗(关闭)',
    patch: {
      enabled: false,
    },
  },
};

let isSnowMaterialRegistered = false;

/**
 * 向 Cesium.Material 缓存注册 SnowWeather4lfcz4 标准 Fabric 材质（幂等）
 */
export function registerSnowWeatherMaterial(): void {
  if (isSnowMaterialRegistered) {
    return;
  }

  const materialCache = (Cesium.Material as unknown as {
    _materialCache: {
      addMaterial: (type: string, definition: Record<string, unknown>) => void;
      getMaterial?: (type: string) => unknown;
    };
  })._materialCache;

  if (materialCache.getMaterial?.(SNOW_WEATHER_MATERIAL_TYPE)) {
    isSnowMaterialRegistered = true;
    return;
  }

  materialCache.addMaterial(SNOW_WEATHER_MATERIAL_TYPE, {
    fabric: {
      type: SNOW_WEATHER_MATERIAL_TYPE,
      uniforms: {
        u_time: 0.0,
        u_layers: DEFAULT_SNOW_WEATHER_OPTIONS.layers,
        u_depthSpread: DEFAULT_SNOW_WEATHER_OPTIONS.depthSpread,
        u_windWidth: DEFAULT_SNOW_WEATHER_OPTIONS.windWidth,
        u_fallSpeed: DEFAULT_SNOW_WEATHER_OPTIONS.fallSpeed,
        u_flakeScale: DEFAULT_SNOW_WEATHER_OPTIONS.flakeScale,
        u_snowIntensity: DEFAULT_SNOW_WEATHER_OPTIONS.snowIntensity,
        u_fogStrength: DEFAULT_SNOW_WEATHER_OPTIONS.fogStrength,
        u_cameraOffset: new Cesium.Cartesian2(0.0, 0.0),
        u_snowColor: Cesium.Color.fromCssColorString(DEFAULT_SNOW_WEATHER_OPTIONS.snowColor),
        u_fogColor: Cesium.Color.fromCssColorString(DEFAULT_SNOW_WEATHER_OPTIONS.fogColor),
      },
      source: SNOW_WEATHER_FABRIC_SOURCE,
    },
    translucent: true,
  });

  isSnowMaterialRegistered = true;
}

/**
 * 创建标准 SnowWeather4lfcz4 Cesium.Material 实例（可用于实体幕布或球面罩）
 */
export function createSnowWeatherMaterial(
  partial?: Partial<SnowWeatherOptions>,
): Cesium.Material {
  registerSnowWeatherMaterial();
  const opts = { ...DEFAULT_SNOW_WEATHER_OPTIONS, ...partial };
  const material = Cesium.Material.fromType(SNOW_WEATHER_MATERIAL_TYPE);
  material.uniforms.u_layers = opts.layers;
  material.uniforms.u_depthSpread = opts.depthSpread;
  material.uniforms.u_windWidth = opts.windWidth;
  material.uniforms.u_fallSpeed = opts.fallSpeed;
  material.uniforms.u_flakeScale = opts.flakeScale;
  material.uniforms.u_snowIntensity = opts.snowIntensity;
  material.uniforms.u_fogStrength = opts.fogStrength;
  Cesium.Color.fromCssColorString(opts.snowColor, material.uniforms.u_snowColor);
  Cesium.Color.fromCssColorString(opts.fogColor, material.uniforms.u_fogColor);
  return material;
}

/**
 * 4lfcz4 环境天气控制器：管理 Cesium PostProcessStage 生命周期、相机视差同步与高空淡出
 */
export class SnowWeatherController {
  public readonly stage: Cesium.PostProcessStage;
  private readonly viewer: Cesium.Viewer;
  private options: SnowWeatherOptions;
  private readonly startTimestamp: number;
  private currentTime = 0;
  private currentAltitudeFade = 1.0;
  private readonly cameraOffset = new Cesium.Cartesian2(0, 0);
  private readonly snowColorScratch = Cesium.Color.fromCssColorString(
    DEFAULT_SNOW_WEATHER_OPTIONS.snowColor,
  );
  private readonly fogColorScratch = Cesium.Color.fromCssColorString(
    DEFAULT_SNOW_WEATHER_OPTIONS.fogColor,
  );
  private removePreRenderListener: (() => void) | null = null;

  constructor(viewer: Cesium.Viewer, partialOptions?: Partial<SnowWeatherOptions>) {
    registerSnowWeatherMaterial();
    this.viewer = viewer;
    this.startTimestamp = performance.now();
    this.options = {
      ...DEFAULT_SNOW_WEATHER_OPTIONS,
      ...partialOptions,
    };

    this.syncColorObjects();

    // 使用 getter 回调向 PostProcessStage 提供零分配实时 uniform
    this.stage = new Cesium.PostProcessStage({
      name: 'snowWeather4lfcz4',
      fragmentShader: SNOW_WEATHER_POST_PROCESS_FS,
      uniforms: {
        u_time: () => this.currentTime,
        u_layers: () => this.options.layers,
        u_depthSpread: () => this.options.depthSpread,
        u_windWidth: () => this.options.windWidth,
        u_fallSpeed: () => this.options.fallSpeed,
        u_flakeScale: () => this.options.flakeScale,
        u_snowIntensity: () => this.options.snowIntensity,
        u_fogStrength: () => this.options.fogStrength,
        u_fogDensity: () => this.options.fogDensity,
        u_coldTint: () => this.options.coldTint,
        u_altitudeFade: () => this.currentAltitudeFade,
        u_qualityScale: () => this.options.qualityScale,
        u_cameraOffset: () => this.cameraOffset,
        u_snowColor: () => this.snowColorScratch,
        u_fogColor: () => this.fogColorScratch,
      },
    });

    this.stage.enabled = this.options.enabled;
    this.viewer.scene.postProcessStages.add(this.stage);
    this.bindPreRender();
  }

  /** 获取当前天气参数快照 */
  public getOptions(): SnowWeatherOptions {
    return { ...this.options };
  }

  /** 开关环境天气 */
  public setEnabled(enabled: boolean): void {
    this.options.enabled = enabled;
    this.stage.enabled = enabled;
  }

  /** 实时更新天气参数 */
  public updateOptions(partial: Partial<SnowWeatherOptions>): void {
    this.options = {
      ...this.options,
      ...partial,
    };
    this.stage.enabled = this.options.enabled;
    this.syncColorObjects();
  }

  /** 应用天气预设 */
  public applyPreset(presetKey: SnowWeatherPresetKey): SnowWeatherOptions {
    const preset = SNOW_WEATHER_PRESETS[presetKey];
    this.updateOptions(preset.patch);
    return this.getOptions();
  }

  /** 销毁监听并从场景移除后处理阶段（幂等） */
  public destroy(): void {
    if (this.removePreRenderListener) {
      this.removePreRenderListener();
      this.removePreRenderListener = null;
    }
    if (!this.viewer.isDestroyed()) {
      this.viewer.scene.postProcessStages.remove(this.stage);
    }
  }

  private bindPreRender(): void {
    const onPreRender = () => {
      if (!this.options.enabled) {
        this.stage.enabled = false;
        return;
      }

      const camera = this.viewer.camera;
      if (!this.options.autoAltitudeFade) {
        this.currentAltitudeFade = 1.0;
      } else {
        const alt = Math.max(0, camera.positionCartographic.height);
        const start = this.options.fadeStartAltitude;
        const end = Math.max(start + 1, this.options.fadeEndAltitude);
        const t = Cesium.Math.clamp((alt - start) / (end - start), 0.0, 1.0);
        this.currentAltitudeFade = 1.0 - t * t * (3.0 - 2.0 * t);
      }

      // 高空完全淡出时直接关闭 PostProcessStage，彻底省去全屏后处理与 FBO 拷贝
      if (this.currentAltitudeFade <= 0.001) {
        this.stage.enabled = false;
        return;
      }

      this.stage.enabled = true;
      this.currentTime = (performance.now() - this.startTimestamp) * 0.001;

      // 将相机航向角/俯仰角映射为雪花视差偏移
      this.cameraOffset.x = (camera.heading / Math.PI) * 1.6;
      this.cameraOffset.y = (camera.pitch / Math.PI) * 0.8;
    };

    this.removePreRenderListener = this.viewer.scene.preRender.addEventListener(onPreRender);
  }

  private syncColorObjects(): void {
    Cesium.Color.fromCssColorString(this.options.snowColor, this.snowColorScratch);
    Cesium.Color.fromCssColorString(this.options.fogColor, this.fogColorScratch);
  }
}

/** 一键创建环境降雪天气或动态材质的参数 */
export interface CreateSnowWeatherParams extends Partial<SnowWeatherOptions> {
  /** 可选天气预设键值：'light' | 'moderate' | 'blizzard' | 'clear' */
  preset?: SnowWeatherPresetKey;
}

/** 一键创建的全局环境降雪天气实例 */
export interface SnowWeatherInstance {
  readonly stage: Cesium.PostProcessStage;
  readonly controller: SnowWeatherController;
  /** 开关环境降雪天气 */
  setEnabled: (enabled: boolean) => void;
  /** 切换天气预设（微雪 / 中雪 / 暴风雪 / 晴朗） */
  setPreset: (preset: SnowWeatherPresetKey) => SnowWeatherOptions;
  /** 实时更新任意天气参数 */
  update: (options: Partial<SnowWeatherOptions>) => void;
  /** 获取当前完整参数快照 */
  getOptions: () => SnowWeatherOptions;
  /** 销毁后处理阶段与帧监听（幂等） */
  destroy: () => void;
}

/** 带自动时间动画与相机视差同步的标准 Fabric 降雪材质实例 */
export interface SnowMaterialInstance {
  readonly material: Cesium.Material;
  /** 实时更新任意天气参数 */
  update: (options: Partial<SnowWeatherOptions>) => void;
  /** 切换天气预设 */
  setPreset: (preset: SnowWeatherPresetKey) => SnowWeatherOptions;
  /** 获取当前参数快照 */
  getOptions: () => SnowWeatherOptions;
  /** 销毁帧监听（幂等） */
  destroy: () => void;
}

/**
 * 合并天气预设与自定义配置项
 */
function mergeSnowWeatherParams(params?: CreateSnowWeatherParams): Partial<SnowWeatherOptions> {
  if (!params) {
    return {};
  }
  const { preset, ...customOptions } = params;
  const presetPatch = preset ? SNOW_WEATHER_PRESETS[preset].patch : {};
  return {
    ...presetPatch,
    ...customOptions,
  };
}

/**
 * 将 SnowWeatherOptions 同步至 Fabric 材质 uniforms
 */
function syncFabricSnowUniforms(material: Cesium.Material, opts: SnowWeatherOptions): void {
  const uniforms = material.uniforms;
  uniforms.u_layers = opts.layers;
  uniforms.u_depthSpread = opts.depthSpread;
  uniforms.u_windWidth = opts.windWidth;
  uniforms.u_fallSpeed = opts.fallSpeed;
  uniforms.u_flakeScale = opts.flakeScale;
  uniforms.u_snowIntensity = opts.snowIntensity;
  uniforms.u_fogStrength = opts.fogStrength;
  Cesium.Color.fromCssColorString(opts.snowColor, uniforms.u_snowColor);
  Cesium.Color.fromCssColorString(opts.fogColor, uniforms.u_fogColor);
}

/**
 * 一键在 Cesium 场景启用 4lfcz4 全局环境降雪天气（3D 深度寒雾 + 视差雪花）
 */
export function createSnowWeather(
  viewer: Cesium.Viewer,
  params?: CreateSnowWeatherParams,
): SnowWeatherInstance {
  const merged = mergeSnowWeatherParams(params);
  const controller = new SnowWeatherController(viewer, merged);

  return {
    stage: controller.stage,
    controller,
    setEnabled: (enabled) => controller.setEnabled(enabled),
    setPreset: (presetKey) => controller.applyPreset(presetKey),
    update: (next) => controller.updateOptions(next),
    getOptions: () => controller.getOptions(),
    destroy: () => controller.destroy(),
  };
}

/**
 * 创建带自动时间动画与相机视差同步的 4lfcz4 标准 Cesium.Material 实例
 * 适用于将降雪天气材质直接挂载到自定义 Primitive、穹顶或透明幕布上
 */
export function createSnowMaterial(
  viewer: Cesium.Viewer,
  params?: CreateSnowWeatherParams,
): SnowMaterialInstance {
  let currentOptions: SnowWeatherOptions = {
    ...DEFAULT_SNOW_WEATHER_OPTIONS,
    ...mergeSnowWeatherParams(params),
  };

  const material = createSnowWeatherMaterial(currentOptions);
  const startTimestamp = performance.now();

  const removePreRender = viewer.scene.preRender.addEventListener(() => {
    material.uniforms.u_time = (performance.now() - startTimestamp) * 0.001;
    const camera = viewer.camera;
    material.uniforms.u_cameraOffset.x = (camera.heading / Math.PI) * 1.6;
    material.uniforms.u_cameraOffset.y = (camera.pitch / Math.PI) * 0.8;
  });

  let isDestroyed = false;

  const update = (next: Partial<SnowWeatherOptions>) => {
    currentOptions = { ...currentOptions, ...next };
    syncFabricSnowUniforms(material, currentOptions);
  };

  return {
    material,
    update,
    setPreset: (presetKey) => {
      update(SNOW_WEATHER_PRESETS[presetKey].patch);
      return { ...currentOptions };
    },
    getOptions: () => ({ ...currentOptions }),
    destroy: () => {
      if (isDestroyed) {
        return;
      }
      isDestroyed = true;
      removePreRender();
    },
  };
}
