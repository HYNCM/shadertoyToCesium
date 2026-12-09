import * as Cesium from 'cesium';
import { FIREWORKS_SHADER_SOURCE } from './fireworksShader';

/** 烟花材质在 Cesium 缓存中的注册类型名称 */
export const FIREWORKS_MATERIAL_TYPE = 'FireworksWttfzN';

/** 烟花预设键值 */
export type FireworksPresetKey = 'celebration' | 'romantic' | 'grandFinale';

/** 经纬度位置输入（与 OceanWaterMaterial 保持统一格式） */
export type FireworksPositionInput = Cesium.Cartesian3 | [number, number] | [number, number, number];

/** wttfzN 烟花绽放参数接口 */
export interface FireworksOptions {
  /** 同时发射的火箭组数（1 ~ 8） */
  numRockets: number;
  /** 单发最小粒子数 */
  particlesMin: number;
  /** 单发最大粒子数（最高 200） */
  particlesMax: number;
  /** 整体动画时间流速倍率 */
  speed: number;
  /** 单发生命周期时长（秒） */
  duration: number;
  /** 重力加速度 */
  gravity: number;
  /** 爆炸散开半径缩放 */
  explosionScale: number;
  /** 焰火整体亮度倍率 */
  brightness: number;
  /** 烟花整体不透明度 */
  opacity: number;
  /** 随机种子（用于错开多组烟花发射节奏与色彩） */
  seed: number;
  /** 面片宽高比（自动按 width / height 同步） */
  aspect: number;
  /** 是否启用原版材质自带的水面折射倒影 */
  waterReflection: boolean;
  /** 粒子采样质量缩放（0.35 ~ 1.0，默认 0.85，低功耗设备可调低以显著提帧） */
  qualityScale: number;
  /** 最大可见渲染距离（米，超出后自动跳过更新与渲染，默认 25000） */
  maxVisibleDistance: number;
}

/** 烟花默认参数（盛大庆典） */
export const DEFAULT_FIREWORKS_OPTIONS: FireworksOptions = {
  numRockets: 4,
  particlesMin: 28,
  particlesMax: 160,
  speed: 0.85,
  duration: 2.2,
  gravity: 9.81,
  explosionScale: 1.0,
  brightness: 1.5,
  opacity: 1.0,
  seed: 1.0,
  aspect: 1.6,
  waterReflection: false,
  qualityScale: 0.85,
  maxVisibleDistance: 25000,
};

/** 烟花预设配置表 */
export const FIREWORKS_PRESETS: Record<
  FireworksPresetKey,
  { label: string; patch: Partial<FireworksOptions> }
> = {
  celebration: {
    label: '盛大庆典',
    patch: {
      numRockets: 4,
      particlesMin: 28,
      particlesMax: 160,
      speed: 0.85,
      duration: 2.2,
      gravity: 9.81,
      explosionScale: 1.0,
      brightness: 1.5,
    },
  },
  romantic: {
    label: '柔和星火',
    patch: {
      numRockets: 2,
      particlesMin: 24,
      particlesMax: 100,
      speed: 0.58,
      duration: 2.5,
      gravity: 6.8,
      explosionScale: 0.85,
      brightness: 1.25,
    },
  },
  grandFinale: {
    label: '密集齐放',
    patch: {
      numRockets: 7,
      particlesMin: 45,
      particlesMax: 195,
      speed: 1.15,
      duration: 2.0,
      gravity: 10.5,
      explosionScale: 1.18,
      brightness: 1.8,
    },
  },
};

let isFireworksMaterialRegistered = false;

/**
 * 向 Cesium.Material 缓存注册 FireworksWttfzN 标准 Fabric 材质（幂等）
 */
export function registerFireworksMaterial(): void {
  if (isFireworksMaterialRegistered) {
    return;
  }

  const materialCache = (Cesium.Material as unknown as {
    _materialCache: {
      addMaterial: (type: string, definition: Record<string, unknown>) => void;
      getMaterial?: (type: string) => unknown;
    };
  })._materialCache;

  if (materialCache.getMaterial?.(FIREWORKS_MATERIAL_TYPE)) {
    isFireworksMaterialRegistered = true;
    return;
  }

  materialCache.addMaterial(FIREWORKS_MATERIAL_TYPE, {
    fabric: {
      type: FIREWORKS_MATERIAL_TYPE,
      uniforms: {
        u_time: 0.0,
        u_numRockets: DEFAULT_FIREWORKS_OPTIONS.numRockets,
        u_particlesMin: DEFAULT_FIREWORKS_OPTIONS.particlesMin,
        u_particlesMax: DEFAULT_FIREWORKS_OPTIONS.particlesMax,
        u_speed: DEFAULT_FIREWORKS_OPTIONS.speed,
        u_duration: DEFAULT_FIREWORKS_OPTIONS.duration,
        u_gravity: DEFAULT_FIREWORKS_OPTIONS.gravity,
        u_explosionScale: DEFAULT_FIREWORKS_OPTIONS.explosionScale,
        u_brightness: DEFAULT_FIREWORKS_OPTIONS.brightness,
        u_opacity: DEFAULT_FIREWORKS_OPTIONS.opacity,
        u_seed: DEFAULT_FIREWORKS_OPTIONS.seed,
        u_aspect: DEFAULT_FIREWORKS_OPTIONS.aspect,
        u_waterReflection: DEFAULT_FIREWORKS_OPTIONS.waterReflection ? 1.0 : 0.0,
        u_qualityScale: DEFAULT_FIREWORKS_OPTIONS.qualityScale,
      },
      source: FIREWORKS_SHADER_SOURCE,
    },
    translucent: true,
  });

  isFireworksMaterialRegistered = true;
}

/**
 * 烟花材质控制器：管理标准 Cesium.Material 实例、帧时间驱动与预设调参
 */
export class FireworksController {
  public readonly material: Cesium.Material;
  private readonly viewer: Cesium.Viewer;
  private options: FireworksOptions;
  private readonly startTimestamp: number;
  private removePreRenderListener: (() => void) | null = null;

  constructor(viewer: Cesium.Viewer, partialOptions?: Partial<FireworksOptions>) {
    registerFireworksMaterial();
    this.viewer = viewer;
    this.startTimestamp = performance.now();
    this.options = {
      ...DEFAULT_FIREWORKS_OPTIONS,
      ...partialOptions,
    };

    this.material = Cesium.Material.fromType(FIREWORKS_MATERIAL_TYPE);
    this.syncUniforms();
    this.bindPreRender();
  }

  /** 获取当前参数快照 */
  public getOptions(): FireworksOptions {
    return { ...this.options };
  }

  /** 实时更新烟花参数 */
  public updateOptions(partial: Partial<FireworksOptions>): void {
    this.options = {
      ...this.options,
      ...partial,
    };
    this.syncUniforms();
  }

  /** 应用烟花预设 */
  public applyPreset(presetKey: FireworksPresetKey): FireworksOptions {
    this.updateOptions(FIREWORKS_PRESETS[presetKey].patch);
    return this.getOptions();
  }

  /** 销毁时间监听（幂等） */
  public destroy(): void {
    if (this.removePreRenderListener) {
      this.removePreRenderListener();
      this.removePreRenderListener = null;
    }
  }

  private bindPreRender(): void {
    const onPreRender = () => {
      this.material.uniforms.u_time = (performance.now() - this.startTimestamp) * 0.001;
    };
    this.removePreRenderListener = this.viewer.scene.preRender.addEventListener(onPreRender);
  }

  private syncUniforms(): void {
    const uniforms = this.material.uniforms;
    uniforms.u_numRockets = this.options.numRockets;
    uniforms.u_particlesMin = this.options.particlesMin;
    uniforms.u_particlesMax = this.options.particlesMax;
    uniforms.u_speed = this.options.speed;
    uniforms.u_duration = this.options.duration;
    uniforms.u_gravity = this.options.gravity;
    uniforms.u_explosionScale = this.options.explosionScale;
    uniforms.u_brightness = this.options.brightness;
    uniforms.u_opacity = this.options.opacity;
    uniforms.u_seed = this.options.seed;
    uniforms.u_aspect = this.options.aspect;
    uniforms.u_waterReflection = this.options.waterReflection ? 1.0 : 0.0;
    uniforms.u_qualityScale = this.options.qualityScale;
  }
}

/** 创建独立烟花材质参数 */
export interface CreateFireworksMaterialParams extends Partial<FireworksOptions> {
  /** 可选烟花预设键值 */
  preset?: FireworksPresetKey;
}

/** 独立烟花材质实例 */
export interface FireworksMaterialInstance {
  readonly material: Cesium.Material;
  readonly controller: FireworksController;
  update: (options: Partial<FireworksOptions>) => void;
  setPreset: (preset: FireworksPresetKey) => FireworksOptions;
  getOptions: () => FireworksOptions;
  destroy: () => void;
}

/** 一键创建 3D 烟花参数 */
export interface CreateFireworksParams extends CreateFireworksMaterialParams {
  /** 烟花发射基准点地理坐标（支持 [lon, lat]、[lon, lat, height] 或 Cartesian3） */
  position: FireworksPositionInput;
  /** 烟花幕布横向宽度（米，默认 1600） */
  width?: number;
  /** 烟花幕布竖直高度（米，默认 1000） */
  height?: number;
  /** 是否始终水平绕天顶轴旋转以正对相机（圆柱公告牌，默认 true） */
  billboard?: boolean;
  /** 初始是否显示（默认 true） */
  show?: boolean;
}

/** 一键创建的 3D 烟花实例 */
export interface FireworksInstance {
  readonly primitive: Cesium.Primitive;
  readonly material: Cesium.Material;
  readonly controller: FireworksController;
  readonly position: Cesium.Cartesian3;
  /** 实时更新烟花参数 */
  update: (options: Partial<FireworksOptions>) => void;
  /** 切换烟花预设 */
  setPreset: (preset: FireworksPresetKey) => FireworksOptions;
  /** 更新发射点地理坐标 */
  setPosition: (position: FireworksPositionInput) => void;
  /** 切换显隐状态 */
  setVisible: (visible: boolean) => void;
  /** 获取当前参数快照 */
  getOptions: () => FireworksOptions;
  /** 销毁 3D Primitive 与帧监听（幂等） */
  destroy: () => void;
}

/**
 * 解析经纬度元组或 Cartesian3 为笛卡尔世界坐标
 */
function resolveFireworksPosition(pos: FireworksPositionInput): Cesium.Cartesian3 {
  if (Array.isArray(pos)) {
    return Cesium.Cartesian3.fromDegrees(pos[0], pos[1], pos[2] ?? 0);
  }
  return Cesium.Cartesian3.clone(pos);
}

/**
 * 合并烟花预设与自定义参数
 */
function mergeFireworksParams(params?: CreateFireworksMaterialParams): Partial<FireworksOptions> {
  if (!params) {
    return {};
  }
  const { preset, ...customOptions } = params;
  const presetPatch = preset ? FIREWORKS_PRESETS[preset].patch : {};
  return {
    ...presetPatch,
    ...customOptions,
  };
}

/**
 * 在局部 ENU 平面构建底部锚定于原点的竖直发光面片几何（XZ 平面，Z 向上）
 */
function createVerticalBillboardGeometry(width: number, height: number): Cesium.Geometry {
  const halfW = width * 0.5;
  const positions = new Float64Array([
    -halfW, 0.0, 0.0,
     halfW, 0.0, 0.0,
     halfW, 0.0, height,
    -halfW, 0.0, height,
  ]);

  // 局部 -Y 指向相机，法线取 -Y 保证面片正面朝向观察者
  const normals = new Float32Array([
    0.0, -1.0, 0.0,
    0.0, -1.0, 0.0,
    0.0, -1.0, 0.0,
    0.0, -1.0, 0.0,
  ]);

  const sts = new Float32Array([
    0.0, 0.0,
    1.0, 0.0,
    1.0, 1.0,
    0.0, 1.0,
  ]);

  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);

  const attributes = new Cesium.GeometryAttributes();
  attributes.position = new Cesium.GeometryAttribute({
    componentDatatype: Cesium.ComponentDatatype.DOUBLE,
    componentsPerAttribute: 3,
    values: positions,
  });
  attributes.normal = new Cesium.GeometryAttribute({
    componentDatatype: Cesium.ComponentDatatype.FLOAT,
    componentsPerAttribute: 3,
    values: normals,
  });
  attributes.st = new Cesium.GeometryAttribute({
    componentDatatype: Cesium.ComponentDatatype.FLOAT,
    componentsPerAttribute: 2,
    values: sts,
  });

  const boundingSphere = Cesium.BoundingSphere.fromVertices(Array.from(positions));

  return new Cesium.Geometry({
    attributes,
    indices,
    primitiveType: Cesium.PrimitiveType.TRIANGLES,
    boundingSphere,
  });
}

/**
 * 仅创建带自动时间动画的 wttfzN 烟花 Cesium.Material 实例（供自定义几何复用）
 */
export function createFireworksMaterial(
  viewer: Cesium.Viewer,
  params?: CreateFireworksMaterialParams,
): FireworksMaterialInstance {
  const controller = new FireworksController(viewer, mergeFireworksParams(params));
  return {
    material: controller.material,
    controller,
    update: (next) => controller.updateOptions(next),
    setPreset: (presetKey) => controller.applyPreset(presetKey),
    getOptions: () => controller.getOptions(),
    destroy: () => controller.destroy(),
  };
}

/**
 * 一键在 Cesium 3D 场景指定经纬度上空创建绽放烟花（支持水平圆柱朝向相机与动态调参）
 */
export function createFireworks(
  viewer: Cesium.Viewer,
  params: CreateFireworksParams,
): FireworksInstance {
  const width = params.width ?? 1600;
  const height = params.height ?? 1000;
  const useBillboard = params.billboard ?? true;

  const {
    position: rawPosition,
    width: _width,
    height: _height,
    billboard: _billboard,
    show,
    ...materialParams
  } = params;

  const mergedOptions = mergeFireworksParams({
    ...materialParams,
    aspect: materialParams.aspect ?? width / Math.max(height, 1),
  });

  const controller = new FireworksController(viewer, mergedOptions);
  const origin = resolveFireworksPosition(rawPosition);
  const enuMatrix = Cesium.Transforms.eastNorthUpToFixedFrame(origin);
  const enuInverse = Cesium.Matrix4.inverseTransformation(enuMatrix, new Cesium.Matrix4());

  const geometry = createVerticalBillboardGeometry(width, height);
  const appearance = new Cesium.MaterialAppearance({
    material: controller.material,
    flat: true,
    translucent: true,
    closed: false,
    materialSupport: Cesium.MaterialAppearance.MaterialSupport.TEXTURED,
    renderState: {
      depthTest: { enabled: true },
      depthMask: false,
      cull: { enabled: false },
    },
  });

  const primitive = new Cesium.Primitive({
    geometryInstances: new Cesium.GeometryInstance({
      geometry,
    }),
    appearance,
    modelMatrix: Cesium.Matrix4.clone(enuMatrix),
    show: show ?? true,
    asynchronous: false,
  });

  viewer.scene.primitives.add(primitive);

  const camLocalScratch = new Cesium.Cartesian3();
  const rotZScratch = new Cesium.Matrix3();
  let lastYaw = 0;
  let userVisible = show ?? true;

  const updateModelMatrix = () => {
    if (!userVisible) {
      primitive.show = false;
      return;
    }

    // 超出最大可见视距自动剔除，避免高空俯瞰空耗片元循环
    const maxDist = controller.getOptions().maxVisibleDistance;
    const camDist = Cesium.Cartesian3.distance(viewer.camera.positionWC, origin);
    if (camDist > maxDist) {
      primitive.show = false;
      return;
    }

    primitive.show = true;
    if (!useBillboard) {
      Cesium.Matrix4.clone(enuMatrix, primitive.modelMatrix);
      return;
    }

    // 计算相机在局部 ENU 空间的水平方位，绕天顶 Z 轴旋转使 -Y 面朝向相机
    Cesium.Matrix4.multiplyByPoint(enuInverse, viewer.camera.positionWC, camLocalScratch);
    const horizDist = Math.hypot(camLocalScratch.x, camLocalScratch.y);
    if (horizDist > 1.0) {
      lastYaw = Math.atan2(camLocalScratch.x, -camLocalScratch.y);
    }
    Cesium.Matrix3.fromRotationZ(lastYaw, rotZScratch);
    Cesium.Matrix4.multiplyByMatrix3(enuMatrix, rotZScratch, primitive.modelMatrix);
  };

  updateModelMatrix();
  const removeBillboardListener = viewer.scene.preRender.addEventListener(updateModelMatrix);

  let isDestroyed = false;

  return {
    primitive,
    material: controller.material,
    controller,
    position: origin,
    update: (next) => {
      controller.updateOptions(next);
      updateModelMatrix();
    },
    setPreset: (presetKey) => controller.applyPreset(presetKey),
    setPosition: (nextPos) => {
      const nextCartesian = resolveFireworksPosition(nextPos);
      Cesium.Cartesian3.clone(nextCartesian, origin);
      Cesium.Transforms.eastNorthUpToFixedFrame(origin, undefined, enuMatrix);
      Cesium.Matrix4.inverseTransformation(enuMatrix, enuInverse);
      updateModelMatrix();
    },
    setVisible: (visible) => {
      if (!isDestroyed) {
        userVisible = visible;
        updateModelMatrix();
      }
    },
    getOptions: () => controller.getOptions(),
    destroy: () => {
      if (isDestroyed) {
        return;
      }
      isDestroyed = true;
      removeBillboardListener();
      controller.destroy();
      if (!viewer.isDestroyed()) {
        viewer.scene.primitives.remove(primitive);
      }
    },
  };
}
