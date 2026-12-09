import * as Cesium from 'cesium';
import { OCEAN_WATER_SHADER_SOURCE } from './oceanWaterShader';

/** 材质在 Cesium 缓存中的注册类型名称 */
export const OCEAN_WATER_MATERIAL_TYPE = 'MdXyzXOceanWater';

/** 大面积程序化海浪材质参数接口 */
export interface OceanWaterOptions {
  /** 水域参考中心（用于计算相对米制坐标，避免大尺度浮点抖动） */
  centerPosition: Cesium.Cartesian3;
  /** 波浪空间缩放（越小波长越长，建议 0.015 ~ 0.12） */
  waveScale: number;
  /** 波浪法线高度强度 */
  waveHeight: number;
  /** 波浪动画速度倍率 */
  waveSpeed: number;
  /** 水平拖拽锐度（对应 MdXyzX 中的 DRAG_MULT，默认 0.38） */
  dragMult: number;
  /** 菲涅尔反射强度系数 */
  fresnelScale: number;
  /** 天空散射反射倍率 */
  skyReflectIntensity: number;
  /** 太阳高光倍率 */
  sunSpecularIntensity: number;
  /** 色调映射曝光度 */
  exposure: number;
  /** 水体基础不透明度 */
  alpha: number;
  /** 深水颜色（十六进制字符串，如 #061c36） */
  deepColor: string;
  /** 次表面散射/波峰浅水色（十六进制字符串） */
  shallowColor: string;
  /** 是否跟随 Cesium 场景实时太阳方向 */
  useSceneSun: boolean;
  /** 自定义太阳高度角（度） */
  sunElevation: number;
  /** 自定义太阳方位角（度，0=正北，90=正东，180=正南） */
  sunAzimuth: number;
  /** 最大波浪叠加倍频数（4 ~ 20，默认 14，均衡性能与画质） */
  maxOctaves: number;
}

/** 适用于大面积海域与湖泊的默认材质参数 */
export const DEFAULT_OCEAN_WATER_OPTIONS: Omit<OceanWaterOptions, 'centerPosition'> = {
  waveScale: 0.032,
  waveHeight: 1.35,
  waveSpeed: 1.0,
  dragMult: 0.38,
  fresnelScale: 0.9,
  skyReflectIntensity: 1.15,
  sunSpecularIntensity: 1.35,
  exposure: 1.25,
  alpha: 0.92,
  deepColor: '#051a33',
  shallowColor: '#0b526e',
  useSceneSun: false,
  sunElevation: 20,
  sunAzimuth: 215,
  maxOctaves: 14,
};

let isMaterialRegistered = false;

/**
 * 根据局部 ENU 坐标系与球面角度计算切空间太阳方向（Z-up）
 */
function computeTangentSpaceSunDirection(elevationDeg: number, azimuthDeg: number): Cesium.Cartesian3 {
  const elev = Cesium.Math.toRadians(elevationDeg);
  const azim = Cesium.Math.toRadians(azimuthDeg);
  const cosElev = Math.cos(elev);
  // 切空间坐标定义：X=东，Y=北，Z=天顶
  const east = cosElev * Math.sin(azim);
  const north = cosElev * Math.cos(azim);
  const up = Math.sin(elev);
  return Cesium.Cartesian3.normalize(new Cesium.Cartesian3(east, north, up), new Cesium.Cartesian3());
}

/**
 * 计算参考中心点的局部 ENU 三个正交单位轴（世界坐标）
 */
function computeEnuAxes(centerPosition: Cesium.Cartesian3): {
  east: Cesium.Cartesian3;
  north: Cesium.Cartesian3;
  up: Cesium.Cartesian3;
} {
  const enuMatrix = Cesium.Transforms.eastNorthUpToFixedFrame(centerPosition);
  const east4 = Cesium.Matrix4.getColumn(enuMatrix, 0, new Cesium.Cartesian4());
  const north4 = Cesium.Matrix4.getColumn(enuMatrix, 1, new Cesium.Cartesian4());
  const up4 = Cesium.Matrix4.getColumn(enuMatrix, 2, new Cesium.Cartesian4());
  const east = Cesium.Cartesian3.fromCartesian4(east4);
  const north = Cesium.Cartesian3.fromCartesian4(north4);
  const up = Cesium.Cartesian3.fromCartesian4(up4);
  return {
    east: Cesium.Cartesian3.normalize(east, east),
    north: Cesium.Cartesian3.normalize(north, north),
    up: Cesium.Cartesian3.normalize(up, up),
  };
}

/**
 * 向 Cesium.Material 缓存注册 MdXyzX 大面积海浪材质（幂等）
 */
export function registerOceanWaterMaterial(): void {
  if (isMaterialRegistered) {
    return;
  }

  // Material._materialCache 在 Cesium 类型定义中为内部属性，使用索引安全访问
  const materialCache = (Cesium.Material as unknown as {
    _materialCache: {
      addMaterial: (type: string, definition: Record<string, unknown>) => void;
      getMaterial?: (type: string) => unknown;
    };
  })._materialCache;

  if (materialCache.getMaterial?.(OCEAN_WATER_MATERIAL_TYPE)) {
    isMaterialRegistered = true;
    return;
  }

  const defaultSunDir = computeTangentSpaceSunDirection(
    DEFAULT_OCEAN_WATER_OPTIONS.sunElevation,
    DEFAULT_OCEAN_WATER_OPTIONS.sunAzimuth,
  );

  materialCache.addMaterial(OCEAN_WATER_MATERIAL_TYPE, {
    fabric: {
      type: OCEAN_WATER_MATERIAL_TYPE,
      uniforms: {
        u_time: 0.0,
        u_waveScale: DEFAULT_OCEAN_WATER_OPTIONS.waveScale,
        u_waveHeight: DEFAULT_OCEAN_WATER_OPTIONS.waveHeight,
        u_waveSpeed: DEFAULT_OCEAN_WATER_OPTIONS.waveSpeed,
        u_dragMult: DEFAULT_OCEAN_WATER_OPTIONS.dragMult,
        u_fresnelScale: DEFAULT_OCEAN_WATER_OPTIONS.fresnelScale,
        u_skyReflectIntensity: DEFAULT_OCEAN_WATER_OPTIONS.skyReflectIntensity,
        u_sunSpecularIntensity: DEFAULT_OCEAN_WATER_OPTIONS.sunSpecularIntensity,
        u_exposure: DEFAULT_OCEAN_WATER_OPTIONS.exposure,
        u_alpha: DEFAULT_OCEAN_WATER_OPTIONS.alpha,
        u_useSceneSun: DEFAULT_OCEAN_WATER_OPTIONS.useSceneSun ? 1.0 : 0.0,
        u_maxOctaves: DEFAULT_OCEAN_WATER_OPTIONS.maxOctaves,
        u_deepColor: Cesium.Color.fromCssColorString(DEFAULT_OCEAN_WATER_OPTIONS.deepColor),
        u_shallowColor: Cesium.Color.fromCssColorString(DEFAULT_OCEAN_WATER_OPTIONS.shallowColor),
        u_cameraOffsetFromCenter: new Cesium.Cartesian3(0.0, 0.0, 0.0),
        u_eastAxis: new Cesium.Cartesian3(1.0, 0.0, 0.0),
        u_northAxis: new Cesium.Cartesian3(0.0, 1.0, 0.0),
        u_upAxis: new Cesium.Cartesian3(0.0, 0.0, 1.0),
        u_customSunDirTS: defaultSunDir,
      },
      source: OCEAN_WATER_SHADER_SOURCE,
    },
    translucent: true,
  });

  isMaterialRegistered = true;
}

/**
 * 大面积海浪材质控制器：负责材质实例创建、每帧双精度 RTE 坐标同步与实时调参
 */
export class OceanWaterController {
  public readonly material: Cesium.Material;
  private readonly viewer: Cesium.Viewer;
  private options: OceanWaterOptions;
  private readonly startTimestamp: number;
  private readonly cameraOffsetScratch = new Cesium.Cartesian3();
  private removePreRenderListener: (() => void) | null = null;

  constructor(viewer: Cesium.Viewer, partialOptions: Partial<OceanWaterOptions> & { centerPosition: Cesium.Cartesian3 }) {
    registerOceanWaterMaterial();
    this.viewer = viewer;
    this.startTimestamp = performance.now();
    this.options = {
      ...DEFAULT_OCEAN_WATER_OPTIONS,
      ...partialOptions,
      centerPosition: Cesium.Cartesian3.clone(partialOptions.centerPosition),
    };

    this.material = Cesium.Material.fromType(OCEAN_WATER_MATERIAL_TYPE);
    this.syncAllUniforms();
    this.bindPreRender();
  }

  /** 获取当前材质参数快照 */
  public getOptions(): OceanWaterOptions {
    return {
      ...this.options,
      centerPosition: Cesium.Cartesian3.clone(this.options.centerPosition),
    };
  }

  /** 实时更新任意部分参数 */
  public updateOptions(partial: Partial<OceanWaterOptions>): void {
    const prevCenter = this.options.centerPosition;
    this.options = {
      ...this.options,
      ...partial,
      centerPosition: partial.centerPosition
        ? Cesium.Cartesian3.clone(partial.centerPosition)
        : prevCenter,
    };

    if (partial.centerPosition) {
      this.syncCenterAxes();
    }
    this.syncScalarAndColorUniforms();
  }

  /** 切换水域参考中心（例如切换观察不同海域时减少相对坐标绝对值） */
  public setCenter(centerPosition: Cesium.Cartesian3): void {
    this.options.centerPosition = Cesium.Cartesian3.clone(centerPosition);
    this.syncCenterAxes();
  }

  /** 销毁监听并释放资源（幂等） */
  public destroy(): void {
    if (this.removePreRenderListener) {
      this.removePreRenderListener();
      this.removePreRenderListener = null;
    }
  }

  private bindPreRender(): void {
    const onPreRender = () => {
      // 更新平滑连续时间
      const elapsedSeconds = (performance.now() - this.startTimestamp) * 0.001;
      this.material.uniforms.u_time = elapsedSeconds;

      // 在 JS 双精度 (float64) 下计算相机相对水域中心偏移，彻底消除单精度抖动
      Cesium.Cartesian3.subtract(
        this.viewer.camera.positionWC,
        this.options.centerPosition,
        this.cameraOffsetScratch,
      );
      Cesium.Cartesian3.clone(
        this.cameraOffsetScratch,
        this.material.uniforms.u_cameraOffsetFromCenter,
      );
    };

    this.removePreRenderListener = this.viewer.scene.preRender.addEventListener(onPreRender);
  }

  private syncAllUniforms(): void {
    this.syncCenterAxes();
    this.syncScalarAndColorUniforms();
  }

  private syncCenterAxes(): void {
    const axes = computeEnuAxes(this.options.centerPosition);
    Cesium.Cartesian3.clone(axes.east, this.material.uniforms.u_eastAxis);
    Cesium.Cartesian3.clone(axes.north, this.material.uniforms.u_northAxis);
    Cesium.Cartesian3.clone(axes.up, this.material.uniforms.u_upAxis);
  }

  private syncScalarAndColorUniforms(): void {
    const uniforms = this.material.uniforms;
    uniforms.u_waveScale = this.options.waveScale;
    uniforms.u_waveHeight = this.options.waveHeight;
    uniforms.u_waveSpeed = this.options.waveSpeed;
    uniforms.u_dragMult = this.options.dragMult;
    uniforms.u_fresnelScale = this.options.fresnelScale;
    uniforms.u_skyReflectIntensity = this.options.skyReflectIntensity;
    uniforms.u_sunSpecularIntensity = this.options.sunSpecularIntensity;
    uniforms.u_exposure = this.options.exposure;
    uniforms.u_alpha = this.options.alpha;
    uniforms.u_useSceneSun = this.options.useSceneSun ? 1.0 : 0.0;
    uniforms.u_maxOctaves = this.options.maxOctaves;

    Cesium.Color.fromCssColorString(this.options.deepColor, uniforms.u_deepColor);
    Cesium.Color.fromCssColorString(this.options.shallowColor, uniforms.u_shallowColor);

    const sunDirTS = computeTangentSpaceSunDirection(
      this.options.sunElevation,
      this.options.sunAzimuth,
    );
    Cesium.Cartesian3.clone(sunDirTS, uniforms.u_customSunDirTS);
  }
}

/** 经纬度点元组：[经度, 纬度] 或 [经度, 纬度, 高度] */
export type LonLatTuple = [number, number] | [number, number, number];

/** 水域边界坐标输入：支持扁平经纬度数组、二维经纬度点对数组或 Cartesian3 数组 */
export type WaterPositionsInput = number[] | LonLatTuple[] | Cesium.Cartesian3[];

/** 水域矩形范围输入：支持 Cesium.Rectangle（弧度）或角度范围对象 */
export type WaterRectangleInput =
  | Cesium.Rectangle
  | { west: number; south: number; east: number; north: number };

/** 水域外观与波浪可选样式参数 */
export type OceanWaterStyleOptions = Partial<Omit<OceanWaterOptions, 'centerPosition'>>;

/** 一键创建大面积水域参数 */
export interface CreateOceanWaterParams extends OceanWaterStyleOptions {
  /** 多边形边界坐标（与 rectangle 二选一必填） */
  positions?: WaterPositionsInput;
  /** 矩形经纬度范围（与 positions 二选一必填） */
  rectangle?: WaterRectangleInput;
  /** 水面海拔高度（米，默认 0） */
  height?: number;
  /** 贴合地球椭球曲率的网格细分粒度（度，默认 0.025） */
  granularityDeg?: number;
  /** 初始显隐状态（默认 true） */
  show?: boolean;
  /** 可选嵌套样式配置对象（与顶层样式字段等价，两者均可传） */
  options?: OceanWaterStyleOptions;
}

/** 仅创建大面积水域材质参数（供外部自建 Primitive 时使用） */
export interface CreateOceanWaterMaterialParams extends OceanWaterStyleOptions {
  /** 水域参考中心（支持经纬度元组或 Cartesian3，用于 RTE 防抖与局部 ENU 轴计算） */
  center: Cesium.Cartesian3 | LonLatTuple;
}

/** 独立水域材质实例（含自动动画与 RTE 同步） */
export interface OceanWaterMaterialInstance {
  readonly material: Cesium.Material;
  readonly controller: OceanWaterController;
  update: (options: OceanWaterStyleOptions) => void;
  setCenter: (center: Cesium.Cartesian3 | LonLatTuple) => void;
  getOptions: () => OceanWaterOptions;
  destroy: () => void;
}

/** 一键创建的大面积水域实例句柄 */
export interface OceanWaterInstance {
  readonly primitive: Cesium.Primitive;
  readonly material: Cesium.Material;
  readonly controller: OceanWaterController;
  readonly centerPosition: Cesium.Cartesian3;
  /** 实时更新波浪与光学参数 */
  update: (options: OceanWaterStyleOptions) => void;
  /** 切换水域显示或隐藏 */
  setVisible: (visible: boolean) => void;
  /** 更新 RTE 参考中心 */
  setCenter: (center: Cesium.Cartesian3 | LonLatTuple) => void;
  /** 获取当前完整参数快照 */
  getOptions: () => OceanWaterOptions;
  /** 销毁水域 Primitive 与帧监听（幂等） */
  destroy: () => void;
}

/**
 * 将经纬度元组或 Cartesian3 统一解析为 Cartesian3
 */
function resolveCenterPosition(center: Cesium.Cartesian3 | LonLatTuple): Cesium.Cartesian3 {
  if (Array.isArray(center)) {
    return Cesium.Cartesian3.fromDegrees(center[0], center[1], center[2] ?? 0);
  }
  return Cesium.Cartesian3.clone(center);
}

/**
 * 解析矩形或多种格式多边形坐标为 Cartesian3[]
 */
function resolveWaterPositions(
  positions?: WaterPositionsInput,
  rectangle?: WaterRectangleInput,
  height = 0,
): Cesium.Cartesian3[] {
  if (rectangle) {
    const rect =
      rectangle instanceof Cesium.Rectangle
        ? rectangle
        : Cesium.Rectangle.fromDegrees(
            rectangle.west,
            rectangle.south,
            rectangle.east,
            rectangle.north,
          );
    const west = Cesium.Math.toDegrees(rect.west);
    const south = Cesium.Math.toDegrees(rect.south);
    const east = Cesium.Math.toDegrees(rect.east);
    const north = Cesium.Math.toDegrees(rect.north);
    return Cesium.Cartesian3.fromDegreesArray([
      west, south,
      east, south,
      east, north,
      west, north,
    ]);
  }

  if (!positions || positions.length === 0) {
    throw new Error('createOceanWater: 请传入有效的 positions 或 rectangle 参数');
  }

  const first = positions[0];
  if (typeof first === 'number') {
    const flat = positions as number[];
    if (flat.length < 6 || flat.length % 2 !== 0) {
      throw new Error('createOceanWater: 扁平经纬度数组至少需要 3 个顶点且长度为偶数（[lon, lat, ...]）');
    }
    return Cesium.Cartesian3.fromDegreesArray(flat);
  }

  if (Array.isArray(first)) {
    const tuples = positions as LonLatTuple[];
    if (tuples.length < 3) {
      throw new Error('createOceanWater: 多边形至少需要 3 个经纬度顶点');
    }
    const flatDegrees: number[] = [];
    for (const pt of tuples) {
      flatDegrees.push(pt[0], pt[1]);
    }
    return Cesium.Cartesian3.fromDegreesArray(flatDegrees);
  }

  const cartesians = positions as Cesium.Cartesian3[];
  if (cartesians.length < 3) {
    throw new Error('createOceanWater: Cartesian3 多边形至少需要 3 个顶点');
  }
  // height 仅在构建 PolygonGeometry 时作统一水面高程使用，此处返回克隆数组
  void height;
  return cartesians.map((c) => Cesium.Cartesian3.clone(c));
}

/**
 * 计算笛卡尔顶点集合的质心并投影到指定海拔作为 RTE 原点
 */
function computeCartesianCenter(positions: Cesium.Cartesian3[], height = 0): Cesium.Cartesian3 {
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  for (const pos of positions) {
    sumX += pos.x;
    sumY += pos.y;
    sumZ += pos.z;
  }
  const avg = new Cesium.Cartesian3(
    sumX / positions.length,
    sumY / positions.length,
    sumZ / positions.length,
  );
  const carto = Cesium.Cartographic.fromCartesian(avg);
  if (!carto) {
    return Cesium.Cartesian3.clone(positions[0]);
  }
  return Cesium.Cartesian3.fromRadians(carto.longitude, carto.latitude, height);
}

/**
 * 提取纯水域样式字段（剔除结构字段）
 */
function extractStyleOptions(params: CreateOceanWaterParams): OceanWaterStyleOptions {
  const {
    positions: _positions,
    rectangle: _rectangle,
    height: _height,
    granularityDeg: _granularityDeg,
    show: _show,
    options,
    ...topLevelStyle
  } = params;
  return {
    ...topLevelStyle,
    ...options,
  };
}

/**
 * 仅创建可复用的 MdXyzX 大面积水域 Cesium.Material（自带时间动画与 RTE 防抖同步）
 * 适合已有自定义 Primitive / PolygonGeometry 的项目直接调用
 */
export function createOceanWaterMaterial(
  viewer: Cesium.Viewer,
  params: CreateOceanWaterMaterialParams,
): OceanWaterMaterialInstance {
  const { center, ...styleOptions } = params;
  const controller = new OceanWaterController(viewer, {
    ...styleOptions,
    centerPosition: resolveCenterPosition(center),
  });

  return {
    material: controller.material,
    controller,
    update: (next) => controller.updateOptions(next),
    setCenter: (nextCenter) => controller.setCenter(resolveCenterPosition(nextCenter)),
    getOptions: () => controller.getOptions(),
    destroy: () => controller.destroy(),
  };
}

/**
 * 一键创建贴合地球曲率的 MdXyzX 大面积水域并添加到 Cesium 场景
 */
export function createOceanWater(
  viewer: Cesium.Viewer,
  params: CreateOceanWaterParams,
): OceanWaterInstance {
  const height = params.height ?? 0.0;
  const granularity = Cesium.Math.toRadians(params.granularityDeg ?? 0.025);
  const cartesianPositions = resolveWaterPositions(params.positions, params.rectangle, height);
  const centerPosition = computeCartesianCenter(cartesianPositions, height);
  const styleOptions = extractStyleOptions(params);

  const controller = new OceanWaterController(viewer, {
    ...styleOptions,
    centerPosition,
  });

  const polygonGeometry = new Cesium.PolygonGeometry({
    polygonHierarchy: new Cesium.PolygonHierarchy(cartesianPositions),
    height,
    granularity,
    vertexFormat: Cesium.EllipsoidSurfaceAppearance.VERTEX_FORMAT,
  });

  const appearance = new Cesium.EllipsoidSurfaceAppearance({
    material: controller.material,
    aboveGround: false,
    translucent: true,
  });

  const primitive = new Cesium.Primitive({
    geometryInstances: new Cesium.GeometryInstance({
      geometry: polygonGeometry,
    }),
    appearance,
    show: params.show ?? true,
    asynchronous: false,
  });

  viewer.scene.primitives.add(primitive);

  let isDestroyed = false;

  return {
    primitive,
    material: controller.material,
    controller,
    centerPosition,
    update: (next) => controller.updateOptions(next),
    setVisible: (visible) => {
      if (!isDestroyed) {
        primitive.show = visible;
      }
    },
    setCenter: (nextCenter) => controller.setCenter(resolveCenterPosition(nextCenter)),
    getOptions: () => controller.getOptions(),
    destroy: () => {
      if (isDestroyed) {
        return;
      }
      isDestroyed = true;
      controller.destroy();
      if (!viewer.isDestroyed()) {
        viewer.scene.primitives.remove(primitive);
      }
    },
  };
}
