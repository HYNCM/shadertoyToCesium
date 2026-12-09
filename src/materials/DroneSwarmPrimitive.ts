import * as Cesium from 'cesium';
import { DRONE_SWARM_FS, DRONE_SWARM_VS } from './droneSwarmShader';
import {
  createImageFormation,
  createTextFormation,
  type ImageFormationOptions,
  type TextFormationOptions,
} from './droneFormationSampler';

/** Cesium 内部 Renderer 模块接口（用于类型安全访问自定义 DrawCommand 管线） */
interface CesiumBufferHandle {
  copyFromArrayView: (arrayView: ArrayBufferView, offsetInBytes?: number) => void;
  destroy: () => void;
}

interface CesiumVertexArrayHandle {
  destroy: () => void;
}

interface CesiumShaderProgramHandle {
  destroy: () => void;
}

interface CesiumDrawCommandHandle {
  vertexArray: CesiumVertexArrayHandle;
  shaderProgram: CesiumShaderProgramHandle;
  modelMatrix: Cesium.Matrix4;
  boundingVolume: Cesium.BoundingSphere;
}

interface CesiumRendererInternals {
  Buffer: {
    createVertexBuffer: (options: {
      context: unknown;
      typedArray: ArrayBufferView;
      usage: number;
    }) => CesiumBufferHandle;
  };
  BufferUsage: {
    STATIC_DRAW: number;
    DYNAMIC_DRAW: number;
  };
  VertexArray: new (options: {
    context: unknown;
    attributes: Array<{
      index: number;
      vertexBuffer: CesiumBufferHandle;
      componentsPerAttribute: number;
      componentDatatype: number;
    }>;
  }) => CesiumVertexArrayHandle;
  ShaderProgram: {
    fromCache: (options: {
      context: unknown;
      vertexShaderSource: string;
      fragmentShaderSource: string;
      attributeLocations: Record<string, number>;
    }) => CesiumShaderProgramHandle;
  };
  RenderState: {
    fromCache: (options: Record<string, unknown>) => unknown;
  };
  DrawCommand: new (options: Record<string, unknown>) => CesiumDrawCommandHandle;
  Pass: {
    TRANSLUCENT: number;
  };
  destroyObject: (object: unknown) => undefined;
}

const CesiumRenderer = Cesium as unknown as CesiumRendererInternals;

/** 内置 5 种 3D 无人机阵型名称 */
export type DroneFormationName = 'galaxy' | 'heart' | 'sphere' | 'torus' | 'starburst';

/** 自定义阵型点云接口 */
export interface CustomDroneFormation {
  name: string;
  label?: string;
  positions: Float32Array;
  colors: Float32Array;
}

/** 经纬度位置输入 */
export type DroneSwarmPositionInput = Cesium.Cartesian3 | [number, number] | [number, number, number];

/** 无人机蜂群内置阵型中文名称映射 */
export const DRONE_FORMATION_LABELS: Record<DroneFormationName, string> = {
  galaxy: '螺旋星系',
  heart: '3D 心形',
  sphere: '霓虹球体',
  torus: '星际旋环',
  starburst: '立体星芒',
};

/** 无人机蜂群渲染与物理参数 */
export interface DroneSwarmOptions {
  /** 过渡飞行弧线高度扰动（米） */
  arcHeight: number;
  /** 悬停呼吸微颤幅度（米） */
  hoverAmplitude: number;
  /** 透视缩放粒子基准大小 */
  pointScale: number;
  /** 最小粒子像素半径 */
  minPointSize: number;
  /** 最大粒子像素半径 */
  maxPointSize: number;
  /** 呼吸闪烁频率 */
  twinkleSpeed: number;
  /** 发光亮度倍率 */
  brightness: number;
  /** 阵型变换过渡时长（秒） */
  transitionDuration: number;
  /** 单阵型定格停留时长（秒） */
  holdDuration: number;
  /** 是否自动循环编排 */
  autoPlay: boolean;
  /** 阵型正面朝向地理方位角（度，0=正北，90=正东，180=正南，默认 180） */
  headingDeg: number;
}

/** 无人机蜂群默认参数 */
export const DEFAULT_DRONE_SWARM_OPTIONS: DroneSwarmOptions = {
  arcHeight: 28,
  hoverAmplitude: 0.7,
  pointScale: 3400,
  minPointSize: 3.0,
  maxPointSize: 22.0,
  twinkleSpeed: 6.0,
  brightness: 1.15,
  transitionDuration: 5.0,
  holdDuration: 2.2,
  autoPlay: true,
  headingDeg: 180,
};

/** 确定性伪随机序列（[0, 1)），保证多次生成同一阵型分布一致 */
function seededRandom(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453123;
  return x - Math.floor(x);
}

/** 十六进制颜色或 RGB 线性插值写入 Float32Array */
function writeMixedColor(
  target: Float32Array,
  offset: number,
  c1: [number, number, number],
  c2: [number, number, number],
  t: number,
): void {
  target[offset] = c1[0] + (c2[0] - c1[0]) * t;
  target[offset + 1] = c1[1] + (c2[1] - c1[1]) * t;
  target[offset + 2] = c1[2] + (c2[2] - c1[2]) * t;
}

/**
 * 生成内置 3D 无人机阵型点云与渐变配色（局部 ENU 米制坐标）
 */
export function generateDroneFormation(
  name: DroneFormationName,
  count: number,
  scale = 1.0,
): { positions: Float32Array; colors: Float32Array } {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const u = i / Math.max(count - 1, 1);
    const r1 = seededRandom(i * 3.17 + 1.0);
    const r2 = seededRandom(i * 7.31 + 2.0);
    const r3 = seededRandom(i * 11.43 + 3.0);

    if (name === 'galaxy') {
      // 双旋臂螺旋星系：青蓝 -> 霓虹紫
      const arm = i % 2 === 0 ? 0 : Math.PI;
      const radius = Math.sqrt(u) * 145 * scale;
      const angle = u * Math.PI * 5.5 + arm + (r1 - 0.5) * 0.45;
      positions[i3] = Math.cos(angle) * radius;
      positions[i3 + 1] = Math.sin(angle) * radius;
      positions[i3 + 2] = (r2 - 0.5) * 18 * scale + Math.sin(u * Math.PI) * 12 * scale;
      writeMixedColor(colors, i3, [0.1, 0.78, 1.0], [0.58, 0.32, 1.0], u);
    } else if (name === 'heart') {
      // 3D 立体心形点云：玫红 -> 柔粉白
      const theta = u * Math.PI * 2.0 + (r1 - 0.5) * 0.12;
      const s = 6.2 * scale;
      const sinT = Math.sin(theta);
      const hx = s * 16.0 * sinT * sinT * sinT;
      const hz =
        s *
        (13.0 * Math.cos(theta) -
          5.0 * Math.cos(2.0 * theta) -
          2.0 * Math.cos(3.0 * theta) -
          Math.cos(4.0 * theta));
      const hy = (r2 - 0.5) * 24.0 * scale * (1.0 - Math.abs(Math.cos(theta)) * 0.45);
      positions[i3] = hx;
      positions[i3 + 1] = hy;
      positions[i3 + 2] = hz + 20.0 * scale;
      writeMixedColor(colors, i3, [1.0, 0.16, 0.48], [1.0, 0.68, 0.85], r3);
    } else if (name === 'sphere') {
      // 斐波那契球面 + 外环光环：金黄 -> 极光青
      if (i < count * 0.72) {
        const idx = i / (count * 0.72);
        const y = 1.0 - idx * 2.0;
        const ringR = Math.sqrt(Math.max(1.0 - y * y, 0.0));
        const phi = i * goldenAngle;
        const rad = 82.0 * scale;
        positions[i3] = Math.cos(phi) * ringR * rad;
        positions[i3 + 1] = Math.sin(phi) * ringR * rad;
        positions[i3 + 2] = y * rad;
        writeMixedColor(colors, i3, [1.0, 0.84, 0.25], [0.18, 0.95, 0.85], idx);
      } else {
        const ringAngle = u * Math.PI * 16.0;
        const rad = (118.0 + (r1 - 0.5) * 18.0) * scale;
        const rx = Math.cos(ringAngle) * rad;
        const ry = Math.sin(ringAngle) * rad;
        // 倾斜 28 度星环
        const tilt = 0.49;
        positions[i3] = rx;
        positions[i3 + 1] = ry * Math.cos(tilt);
        positions[i3 + 2] = ry * Math.sin(tilt);
        writeMixedColor(colors, i3, [0.22, 0.92, 1.0], [0.8, 0.96, 1.0], r2);
      }
    } else if (name === 'torus') {
      // 3D 螺旋星际旋环：电光蓝 -> 霓虹紫红
      const majorR = 92.0 * scale;
      const minorR = 32.0 * scale;
      const theta = u * Math.PI * 2.0 * 13.0;
      const phi = u * Math.PI * 2.0;
      const ring = majorR + minorR * Math.cos(theta);
      const px = ring * Math.cos(phi);
      const py = ring * Math.sin(phi);
      const pz = minorR * Math.sin(theta);
      // 绕 X 轴立起 42 度方便水平视角欣赏
      const tilt = 0.73;
      positions[i3] = px;
      positions[i3 + 1] = py * Math.cos(tilt) - pz * Math.sin(tilt);
      positions[i3 + 2] = py * Math.sin(tilt) + pz * Math.cos(tilt);
      writeMixedColor(colors, i3, [0.22, 0.74, 0.98], [0.92, 0.38, 0.98], 0.5 + 0.5 * Math.sin(theta));
    } else {
      // starburst：3D 十二芒星立体星芒：暖金 -> 焰红
      const rays = 12;
      const rayIdx = i % rays;
      const rayPhi = rayIdx * goldenAngle * 2.5;
      const rayY = 1.0 - (rayIdx / (rays - 1)) * 2.0;
      const rayRing = Math.sqrt(Math.max(1.0 - rayY * rayY, 0.0));
      const dirX = Math.cos(rayPhi) * rayRing;
      const dirY = Math.sin(rayPhi) * rayRing;
      const dirZ = rayY;
      const dist = (15.0 + Math.pow(r1, 0.75) * 115.0) * scale;
      const spread = 6.5 * scale * (1.0 - r1 * 0.5);
      positions[i3] = dirX * dist + (r2 - 0.5) * spread;
      positions[i3 + 1] = dirY * dist + (r3 - 0.5) * spread;
      positions[i3 + 2] = dirZ * dist + (r1 - 0.5) * spread;
      writeMixedColor(colors, i3, [1.0, 0.85, 0.25], [1.0, 0.28, 0.08], r1);
    }
  }

  return { positions, colors };
}

/** DroneParticlePrimitive 构造配置 */
export interface DroneParticlePrimitiveOptions {
  modelMatrix: Cesium.Matrix4;
  count: number;
  posA: Float32Array;
  posB: Float32Array;
  colorA: Float32Array;
  colorB: Float32Array;
  seeds: Float32Array;
  boundingRadius?: number;
  renderOptions?: Partial<DroneSwarmOptions>;
}

/**
 * 自定义 GPU 粒子无人机蜂群 Primitive（GL_POINTS + 局部 ENU 防抖 + ADDITIVE_BLEND）
 */
export class DroneParticlePrimitive {
  public modelMatrix: Cesium.Matrix4;
  public readonly count: number;
  public show = true;
  public progress = 0.0;
  public time = 0.0;
  public renderOptions: DroneSwarmOptions;

  private posA: Float32Array;
  private posB: Float32Array;
  private colorA: Float32Array;
  private colorB: Float32Array;
  private readonly seeds: Float32Array;
  private readonly boundingRadius: number;
  private readonly boundingSphere: Cesium.BoundingSphere;

  private vertexBuffers: {
    posA: CesiumBufferHandle;
    posB: CesiumBufferHandle;
    colorA: CesiumBufferHandle;
    colorB: CesiumBufferHandle;
    seeds: CesiumBufferHandle;
  } | null = null;
  private drawCommand: CesiumDrawCommandHandle | null = null;
  private _destroyed = false;

  constructor(options: DroneParticlePrimitiveOptions) {
    this.modelMatrix = Cesium.Matrix4.clone(options.modelMatrix);
    this.count = options.count;
    this.posA = options.posA;
    this.posB = options.posB;
    this.colorA = options.colorA;
    this.colorB = options.colorB;
    this.seeds = options.seeds;
    this.boundingRadius = options.boundingRadius ?? 320;
    this.boundingSphere = new Cesium.BoundingSphere(
      Cesium.Matrix4.getTranslation(this.modelMatrix, new Cesium.Cartesian3()),
      this.boundingRadius,
    );
    this.renderOptions = {
      ...DEFAULT_DRONE_SWARM_OPTIONS,
      ...options.renderOptions,
    };
  }

  /** 动态更新起点与终点阵型缓冲（支持运行时零重建切换任意阵型） */
  public updateFormationBuffers(
    posA: Float32Array,
    posB: Float32Array,
    colorA: Float32Array,
    colorB: Float32Array,
  ): void {
    this.posA = posA;
    this.posB = posB;
    this.colorA = colorA;
    this.colorB = colorB;

    if (this.vertexBuffers) {
      this.vertexBuffers.posA.copyFromArrayView(posA);
      this.vertexBuffers.posB.copyFromArrayView(posB);
      this.vertexBuffers.colorA.copyFromArrayView(colorA);
      this.vertexBuffers.colorB.copyFromArrayView(colorB);
    }
  }

  /** 更新局部 ENU 变换矩阵并同步包围球 */
  public setModelMatrix(nextMatrix: Cesium.Matrix4): void {
    Cesium.Matrix4.clone(nextMatrix, this.modelMatrix);
    Cesium.Matrix4.getTranslation(this.modelMatrix, this.boundingSphere.center);
    if (this.drawCommand) {
      Cesium.Matrix4.clone(this.modelMatrix, this.drawCommand.modelMatrix);
      Cesium.BoundingSphere.clone(this.boundingSphere, this.drawCommand.boundingVolume);
    }
  }

  public update(frameState: { context: unknown; commandList: CesiumDrawCommandHandle[] }): void {
    if (!this.show || this._destroyed || this.count <= 0) {
      return;
    }
    if (!this.drawCommand) {
      this.createCommand(frameState.context);
    }
    if (this.drawCommand) {
      frameState.commandList.push(this.drawCommand);
    }
  }

  public isDestroyed(): boolean {
    return this._destroyed;
  }

  public destroy(): undefined {
    if (this._destroyed) {
      return undefined;
    }
    this._destroyed = true;
    if (this.drawCommand) {
      this.drawCommand.vertexArray.destroy();
      this.drawCommand.shaderProgram.destroy();
      this.drawCommand = null;
    }
    this.vertexBuffers = null;
    return CesiumRenderer.destroyObject(this);
  }

  private createCommand(context: unknown): void {
    const createBuf = (arr: Float32Array, usage: number) =>
      CesiumRenderer.Buffer.createVertexBuffer({
        context,
        typedArray: arr,
        usage,
      });

    const dynamicUsage = CesiumRenderer.BufferUsage.DYNAMIC_DRAW;
    const staticUsage = CesiumRenderer.BufferUsage.STATIC_DRAW;

    const posABuf = createBuf(this.posA, dynamicUsage);
    const posBBuf = createBuf(this.posB, dynamicUsage);
    const colorABuf = createBuf(this.colorA, dynamicUsage);
    const colorBBuf = createBuf(this.colorB, dynamicUsage);
    const seedsBuf = createBuf(this.seeds, staticUsage);

    this.vertexBuffers = {
      posA: posABuf,
      posB: posBBuf,
      colorA: colorABuf,
      colorB: colorBBuf,
      seeds: seedsBuf,
    };

    const vertexArray = new CesiumRenderer.VertexArray({
      context,
      attributes: [
        {
          index: 0,
          vertexBuffer: posABuf,
          componentsPerAttribute: 3,
          componentDatatype: Cesium.ComponentDatatype.FLOAT,
        },
        {
          index: 1,
          vertexBuffer: posBBuf,
          componentsPerAttribute: 3,
          componentDatatype: Cesium.ComponentDatatype.FLOAT,
        },
        {
          index: 2,
          vertexBuffer: colorABuf,
          componentsPerAttribute: 3,
          componentDatatype: Cesium.ComponentDatatype.FLOAT,
        },
        {
          index: 3,
          vertexBuffer: colorBBuf,
          componentsPerAttribute: 3,
          componentDatatype: Cesium.ComponentDatatype.FLOAT,
        },
        {
          index: 4,
          vertexBuffer: seedsBuf,
          componentsPerAttribute: 1,
          componentDatatype: Cesium.ComponentDatatype.FLOAT,
        },
      ],
    });

    const shaderProgram = CesiumRenderer.ShaderProgram.fromCache({
      context,
      vertexShaderSource: DRONE_SWARM_VS,
      fragmentShaderSource: DRONE_SWARM_FS,
      attributeLocations: {
        a_posA: 0,
        a_posB: 1,
        a_colorA: 2,
        a_colorB: 3,
        a_seed: 4,
      },
    });

    const renderState = CesiumRenderer.RenderState.fromCache({
      depthTest: { enabled: true },
      depthMask: false,
      blending: Cesium.BlendingState.ADDITIVE_BLEND,
    });

    this.drawCommand = new CesiumRenderer.DrawCommand({
      vertexArray,
      primitiveType: Cesium.PrimitiveType.POINTS,
      shaderProgram,
      renderState,
      modelMatrix: Cesium.Matrix4.clone(this.modelMatrix),
      boundingVolume: Cesium.BoundingSphere.clone(this.boundingSphere),
      cull: false,
      pass: CesiumRenderer.Pass.TRANSLUCENT,
      uniformMap: {
        u_t: () => this.progress,
        u_time: () => this.time,
        u_arcHeight: () => this.renderOptions.arcHeight,
        u_hoverAmplitude: () => this.renderOptions.hoverAmplitude,
        u_pointScale: () => this.renderOptions.pointScale,
        u_minPointSize: () => this.renderOptions.minPointSize,
        u_maxPointSize: () => this.renderOptions.maxPointSize,
        u_twinkleSpeed: () => this.renderOptions.twinkleSpeed,
        u_brightness: () => this.renderOptions.brightness,
      },
    });
  }
}

/** 一键创建无人机蜂群参数 */
export interface CreateDroneSwarmParams extends Partial<DroneSwarmOptions> {
  /** 表演中心经纬度或世界坐标（[lon, lat]、[lon, lat, height] 或 Cartesian3） */
  position: DroneSwarmPositionInput;
  /** 无人机数量（默认 4000，GPU 粒子轻松支撑 50000+） */
  count?: number;
  /** 编排阵型序列（支持内置名称或自定义点云数组，默认 5 种内置阵型循环） */
  formations?: Array<DroneFormationName | CustomDroneFormation>;
  /** 阵型整体空间缩放倍率（默认 1.0） */
  scale?: number;
  /** 初始显示状态（默认 true） */
  show?: boolean;
}

/** 无人机蜂群实例操作句柄 */
export interface DroneSwarmInstance {
  readonly primitive: DroneParticlePrimitive;
  readonly count: number;
  readonly position: Cesium.Cartesian3;
  /** 切换至指定索引、内置名称或自定义阵型（支持飞行中途丝滑过渡） */
  setFormation: (target: number | DroneFormationName | CustomDroneFormation) => void;
  /** 切换至下一阵型 */
  nextFormation: () => void;
  /** 手动设定过渡进度（0 ~ 1） */
  setProgress: (progress: number) => void;
  /** 开启或暂停自动编排 */
  setAutoPlay: (autoPlay: boolean) => void;
  /** 实时更新渲染或编排参数 */
  update: (options: Partial<DroneSwarmOptions>) => void;
  /** 设置阵型正面朝向地理方位角（度，0=正北，90=正东，180=正南） */
  setHeading: (headingDeg: number) => void;
  /** 动态修改无人机机群总数（自动重采样当前阵型或图文源） */
  setCount: (nextCount: number) => Promise<void>;
  /** 实时调整当前活跃图片阵型的抠图容差/轮廓权重并刷新（无活跃图片时返回 false） */
  resampleActiveImage: (options: Partial<ImageFormationOptions>) => Promise<boolean>;
  /** 一键变换为中文文字渐变阵型 */
  setTextFormation: (text: string, options?: TextFormationOptions) => void;
  /** 一键变换为图片 / Logo 阵型 */
  setImageFormation: (source: string | File | Blob, options?: ImageFormationOptions) => Promise<void>;
  /** 更新表演中心地理坐标 */
  setPosition: (position: DroneSwarmPositionInput) => void;
  /** 切换显隐状态 */
  setVisible: (visible: boolean) => void;
  /** 获取当前参数与进度快照 */
  getOptions: () => DroneSwarmOptions & {
    count: number;
    progress: number;
    formationIndex: number;
    formationName: string;
  };
  /** 销毁 Primitive 与帧监听（幂等） */
  destroy: () => void;
}

function resolveDronePosition(pos: DroneSwarmPositionInput): Cesium.Cartesian3 {
  if (Array.isArray(pos)) {
    return Cesium.Cartesian3.fromDegrees(pos[0], pos[1], pos[2] ?? 0);
  }
  return Cesium.Cartesian3.clone(pos);
}

/** 计算与 GLSL 一致的三次缓动插值系数 */
function cubicEaseInOut(u: number): number {
  return u < 0.5 ? 4.0 * u * u * u : 1.0 - Math.pow(-2.0 * u + 2.0, 3.0) / 2.0;
}

/** 根据当前实时插值采样出瞬时位置与颜色，确保中途切阵型不瞬移 */
function snapshotInterpolatedBuffer(
  a: Float32Array,
  b: Float32Array,
  rawProgress: number,
  out: Float32Array,
): void {
  const t = cubicEaseInOut(Cesium.Math.clamp(rawProgress, 0.0, 1.0));
  for (let i = 0; i < out.length; i++) {
    out[i] = a[i] + (b[i] - a[i]) * t;
  }
}

type CachedCustomSource =
  | { type: 'text'; text: string; options?: TextFormationOptions }
  | { type: 'image'; source: string | File | Blob; options?: ImageFormationOptions };

/**
 * 一键在 Cesium 场景创建高性能 GPU 粒子无人机蜂群表演
 */
export function createDroneSwarm(
  viewer: Cesium.Viewer,
  params: CreateDroneSwarmParams,
): DroneSwarmInstance {
  let currentCount = Math.max(10, Math.floor(params.count ?? 4000));
  const scale = params.scale ?? 1.0;

  const {
    position: rawPosition,
    count: _count,
    formations: rawFormations,
    scale: _scale,
    show,
    ...optionOverrides
  } = params;

  const options: DroneSwarmOptions = {
    ...DEFAULT_DRONE_SWARM_OPTIONS,
    ...optionOverrides,
  };

  const formationList: Array<DroneFormationName | CustomDroneFormation> =
    rawFormations && rawFormations.length > 0
      ? rawFormations
      : ['galaxy', 'heart', 'sphere', 'torus', 'starburst'];

  const buildResolvedFormations = (targetCount: number) =>
    formationList.map((item) => {
      if (typeof item === 'string') {
        const generated = generateDroneFormation(item, targetCount, scale);
        return {
          name: item,
          positions: generated.positions,
          colors: generated.colors,
        };
      }
      if (targetCount !== currentCount && item.name.startsWith('text:')) {
        const text = item.name.slice(5);
        return createTextFormation(text, targetCount, {
          physicalWidth: 260 * scale,
        });
      }
      if (item.positions.length === targetCount * 3) {
        return {
          name: item.name,
          positions: item.positions,
          colors: item.colors,
        };
      }
      // 长度不匹配时安全截断或循环填充
      const resizedPos = new Float32Array(targetCount * 3);
      const resizedCol = new Float32Array(targetCount * 3);
      const srcLen = Math.max(1, Math.floor(item.positions.length / 3));
      for (let i = 0; i < targetCount; i++) {
        const si = (i % srcLen) * 3;
        const di = i * 3;
        resizedPos[di] = item.positions[si];
        resizedPos[di + 1] = item.positions[si + 1];
        resizedPos[di + 2] = item.positions[si + 2];
        resizedCol[di] = item.colors[si];
        resizedCol[di + 1] = item.colors[si + 1];
        resizedCol[di + 2] = item.colors[si + 2];
      }
      return {
        name: item.name,
        positions: resizedPos,
        colors: resizedCol,
      };
    });

  let resolvedFormations = buildResolvedFormations(currentCount);

  const buildSeeds = (targetCount: number) => {
    const arr = new Float32Array(targetCount);
    for (let i = 0; i < targetCount; i++) {
      arr[i] = seededRandom(i * 1.91 + 0.37);
    }
    return arr;
  };

  let posA = new Float32Array(currentCount * 3);
  let posB = new Float32Array(currentCount * 3);
  let colorA = new Float32Array(currentCount * 3);
  let colorB = new Float32Array(currentCount * 3);

  const firstFormation = resolvedFormations[0];
  let targetIndex = 0;

  posA.set(firstFormation.positions);
  colorA.set(firstFormation.colors);
  posB.set(firstFormation.positions);
  colorB.set(firstFormation.colors);

  const centerPosition = resolveDronePosition(rawPosition);
  const enuMatrix = new Cesium.Matrix4();
  const buildOrientedMatrix = () => {
    Cesium.Transforms.eastNorthUpToFixedFrame(centerPosition, undefined, enuMatrix);
    const rotRad = Cesium.Math.toRadians(180.0 - options.headingDeg);
    const rotZ = Cesium.Matrix3.fromRotationZ(rotRad);
    Cesium.Matrix4.multiplyByMatrix3(enuMatrix, rotZ, enuMatrix);
  };
  buildOrientedMatrix();

  let currentPrimitive = new DroneParticlePrimitive({
    modelMatrix: enuMatrix,
    count: currentCount,
    posA,
    posB,
    colorA,
    colorB,
    seeds: buildSeeds(currentCount),
    boundingRadius: 340 * scale,
    renderOptions: options,
  });
  currentPrimitive.show = show ?? true;
  currentPrimitive.progress = 1.0;

  viewer.scene.primitives.add(currentPrimitive);

  let phase: 'transition' | 'hold' = 'hold';
  let phaseElapsed = 0;
  let lastFrameTimestamp = performance.now();
  const startTimestamp = lastFrameTimestamp;
  let isDestroyed = false;
  let customFormationName: string | null = null;
  let lastCustomSource: CachedCustomSource | null = null;

  const beginTransitionTo = (
    nextPos: Float32Array,
    nextCol: Float32Array,
    nextIdx: number,
    customName: string | null = null,
  ) => {
    snapshotInterpolatedBuffer(posA, posB, currentPrimitive.progress, posA);
    snapshotInterpolatedBuffer(colorA, colorB, currentPrimitive.progress, colorA);
    posB.set(nextPos);
    colorB.set(nextCol);
    currentPrimitive.updateFormationBuffers(posA, posB, colorA, colorB);
    currentPrimitive.progress = 0.0;
    phase = 'transition';
    phaseElapsed = 0.0;
    targetIndex = nextIdx;
    customFormationName = customName;
  };

  const removePreUpdate = viewer.scene.preUpdate.addEventListener(() => {
    if (!currentPrimitive.show || isDestroyed) {
      return;
    }
    const now = performance.now();
    const dt = Math.min((now - lastFrameTimestamp) * 0.001, 0.1);
    lastFrameTimestamp = now;
    currentPrimitive.time = (now - startTimestamp) * 0.001;

    if (!options.autoPlay) {
      return;
    }

    phaseElapsed += dt;
    if (phase === 'transition') {
      const dur = Math.max(options.transitionDuration, 0.2);
      const p = Cesium.Math.clamp(phaseElapsed / dur, 0.0, 1.0);
      currentPrimitive.progress = p;
      if (p >= 1.0) {
        phase = 'hold';
        phaseElapsed = 0.0;
      }
    } else if (phaseElapsed >= options.holdDuration && resolvedFormations.length > 1) {
      lastCustomSource = null;
      const nextIdx = (targetIndex + 1) % resolvedFormations.length;
      const next = resolvedFormations[nextIdx];
      beginTransitionTo(next.positions, next.colors, nextIdx);
    }
  });

  const setFormation = (target: number | DroneFormationName | CustomDroneFormation) => {
    if (typeof target === 'number') {
      lastCustomSource = null;
      const idx =
        ((target % resolvedFormations.length) + resolvedFormations.length) %
        resolvedFormations.length;
      const f = resolvedFormations[idx];
      beginTransitionTo(f.positions, f.colors, idx);
      return;
    }
    if (typeof target === 'string') {
      lastCustomSource = null;
      const existingIdx = resolvedFormations.findIndex((item) => item.name === target);
      if (existingIdx >= 0) {
        const f = resolvedFormations[existingIdx];
        beginTransitionTo(f.positions, f.colors, existingIdx);
      } else {
        const generated = generateDroneFormation(target, currentCount, scale);
        beginTransitionTo(generated.positions, generated.colors, targetIndex);
      }
      return;
    }
    beginTransitionTo(target.positions, target.colors, targetIndex, target.name);
  };

  const setHeading = (headingDeg: number) => {
    options.headingDeg = headingDeg;
    currentPrimitive.renderOptions.headingDeg = headingDeg;
    buildOrientedMatrix();
    currentPrimitive.setModelMatrix(enuMatrix);
  };

  const setCount = async (nextCount: number) => {
    const safeCount = Math.max(10, Math.floor(nextCount));
    if (safeCount === currentCount || isDestroyed) {
      return;
    }

    const wasVisible = currentPrimitive.show;
    const savedProgress = currentPrimitive.progress;
    const savedTime = currentPrimitive.time;

    // 先生成新规模的点云数据（如是异步图片先完成采样再替换 Primitive）
    let activeFormation: { name: string; positions: Float32Array; colors: Float32Array };
    const nextResolved = buildResolvedFormations(safeCount);

    if (lastCustomSource?.type === 'text') {
      activeFormation = createTextFormation(lastCustomSource.text, safeCount, {
        physicalWidth: 260 * scale,
        ...lastCustomSource.options,
      });
    } else if (lastCustomSource?.type === 'image') {
      activeFormation = await createImageFormation(lastCustomSource.source, safeCount, {
        physicalWidth: 260 * scale,
        ...lastCustomSource.options,
      });
    } else {
      activeFormation = nextResolved[targetIndex] ?? nextResolved[0];
    }

    if (isDestroyed) return;

    currentCount = safeCount;
    resolvedFormations = nextResolved;
    posA = new Float32Array(safeCount * 3);
    posB = new Float32Array(safeCount * 3);
    colorA = new Float32Array(safeCount * 3);
    colorB = new Float32Array(safeCount * 3);

    posA.set(activeFormation.positions);
    colorA.set(activeFormation.colors);
    posB.set(activeFormation.positions);
    colorB.set(activeFormation.colors);

    const oldPrimitive = currentPrimitive;
    const nextPrimitive = new DroneParticlePrimitive({
      modelMatrix: enuMatrix,
      count: safeCount,
      posA,
      posB,
      colorA,
      colorB,
      seeds: buildSeeds(safeCount),
      boundingRadius: 340 * scale,
      renderOptions: options,
    });
    nextPrimitive.show = wasVisible;
    nextPrimitive.progress = 1.0;
    nextPrimitive.time = savedTime;
    void savedProgress;

    if (!viewer.isDestroyed()) {
      viewer.scene.primitives.remove(oldPrimitive);
      viewer.scene.primitives.add(nextPrimitive);
    }
    if (!oldPrimitive.isDestroyed()) {
      oldPrimitive.destroy();
    }
    currentPrimitive = nextPrimitive;
    phase = 'hold';
    phaseElapsed = 0.0;
  };

  const resampleActiveImage = async (
    nextImageOptions: Partial<ImageFormationOptions>,
  ): Promise<boolean> => {
    if (!lastCustomSource || lastCustomSource.type !== 'image' || isDestroyed) {
      return false;
    }
    const mergedImageOpts: ImageFormationOptions = {
      physicalWidth: 260 * scale,
      ...lastCustomSource.options,
      ...nextImageOptions,
    };
    lastCustomSource = {
      type: 'image',
      source: lastCustomSource.source,
      options: mergedImageOpts,
    };
    const formation = await createImageFormation(
      lastCustomSource.source,
      currentCount,
      mergedImageOpts,
    );
    if (isDestroyed) return false;

    // 实时重采样时直接写入目标并保持在当前进度（如 1.00 立即显示，无需重新从头飞 5 秒）
    posA.set(formation.positions);
    colorA.set(formation.colors);
    posB.set(formation.positions);
    colorB.set(formation.colors);
    currentPrimitive.updateFormationBuffers(posA, posB, colorA, colorB);
    currentPrimitive.progress = 1.0;
    customFormationName = formation.name;
    return true;
  };

  return {
    get primitive() {
      return currentPrimitive;
    },
    get count() {
      return currentCount;
    },
    position: centerPosition,
    setFormation,
    nextFormation: () => {
      const nextIdx = (targetIndex + 1) % resolvedFormations.length;
      setFormation(nextIdx);
    },
    setProgress: (progress) => {
      currentPrimitive.progress = Cesium.Math.clamp(progress, 0.0, 1.0);
    },
    setAutoPlay: (autoPlay) => {
      options.autoPlay = autoPlay;
      currentPrimitive.renderOptions.autoPlay = autoPlay;
      if (autoPlay) {
        lastFrameTimestamp = performance.now();
      }
    },
    update: (next) => {
      Object.assign(options, next);
      Object.assign(currentPrimitive.renderOptions, next);
      if (next.headingDeg !== undefined) {
        setHeading(next.headingDeg);
      }
    },
    setHeading,
    setCount,
    resampleActiveImage,
    setTextFormation: (text, textOptions) => {
      const mergedOpts: TextFormationOptions = {
        physicalWidth: 260 * scale,
        ...textOptions,
      };
      lastCustomSource = { type: 'text', text, options: mergedOpts };
      const formation = createTextFormation(text, currentCount, mergedOpts);
      setFormation(formation);
    },
    setImageFormation: async (source, imageOptions) => {
      const mergedOpts: ImageFormationOptions = {
        physicalWidth: 260 * scale,
        ...imageOptions,
      };
      lastCustomSource = { type: 'image', source, options: mergedOpts };
      const formation = await createImageFormation(source, currentCount, mergedOpts);
      if (!isDestroyed) {
        setFormation(formation);
      }
    },
    setPosition: (nextPos) => {
      const nextCartesian = resolveDronePosition(nextPos);
      Cesium.Cartesian3.clone(nextCartesian, centerPosition);
      buildOrientedMatrix();
      currentPrimitive.setModelMatrix(enuMatrix);
    },
    setVisible: (visible) => {
      if (!isDestroyed) {
        currentPrimitive.show = visible;
        if (visible) {
          lastFrameTimestamp = performance.now();
        }
      }
    },
    getOptions: () => ({
      ...options,
      count: currentCount,
      progress: currentPrimitive.progress,
      formationIndex: targetIndex,
      formationName:
        customFormationName ?? resolvedFormations[targetIndex]?.name ?? 'galaxy',
    }),
    destroy: () => {
      if (isDestroyed) {
        return;
      }
      isDestroyed = true;
      removePreUpdate();
      if (!viewer.isDestroyed()) {
        viewer.scene.primitives.remove(currentPrimitive);
      }
      if (!currentPrimitive.isDestroyed()) {
        currentPrimitive.destroy();
      }
    },
  };
}
