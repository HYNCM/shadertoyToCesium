import * as Cesium from 'cesium';
import {
  DEFAULT_OCEAN_WATER_OPTIONS,
  OceanWaterController,
  OceanWaterOptions,
  DEFAULT_SNOW_WEATHER_OPTIONS,
  SNOW_WEATHER_PRESETS,
  SnowWeatherController,
  SnowWeatherOptions,
  SnowWeatherPresetKey,
  DEFAULT_FIREWORKS_OPTIONS,
  FIREWORKS_PRESETS,
  FireworksInstance,
  FireworksOptions,
  FireworksPresetKey,
  DEFAULT_DRONE_SWARM_OPTIONS,
  DRONE_FORMATION_LABELS,
  DroneFormationName,
  DroneSwarmInstance,
  DroneSwarmOptions,
  PERFORMANCE_PRESETS,
  PerformancePresetConfig,
  PerformanceProfile,
} from '../materials';

/** 视角预设配置 */
export interface CameraPreset {
  id: string;
  label: string;
  lon: number;
  lat: number;
  height: number;
  headingDeg: number;
  pitchDeg: number;
  /** 飞往该水域时同步切换参考中心 */
  waterCenter: Cesium.Cartesian3;
}

/** 面板外部协同控制项 */
export interface ControlPanelExtra {
  droneSwarm: DroneSwarmInstance;
  fireworks: FireworksInstance[];
  initialNightMode: boolean;
  onToggleNightMode: (enabled: boolean) => void;
  initialPerformanceProfile: PerformanceProfile;
  onChangePerformanceProfile: (profile: PerformanceProfile) => PerformancePresetConfig;
}

interface GenericSliderConfig<K extends string> {
  key: K;
  label: string;
  min: number;
  max: number;
  step: number;
  digits: number;
}

type OceanSliderKey = keyof Pick<
  OceanWaterOptions,
  | 'waveScale'
  | 'waveHeight'
  | 'waveSpeed'
  | 'dragMult'
  | 'fresnelScale'
  | 'sunSpecularIntensity'
  | 'exposure'
  | 'alpha'
  | 'sunElevation'
  | 'sunAzimuth'
>;

type SnowSliderKey = keyof Pick<
  SnowWeatherOptions,
  | 'layers'
  | 'snowIntensity'
  | 'fallSpeed'
  | 'windWidth'
  | 'depthSpread'
  | 'flakeScale'
  | 'fogStrength'
  | 'coldTint'
>;

type FireworksSliderKey = keyof Pick<
  FireworksOptions,
  | 'numRockets'
  | 'particlesMax'
  | 'speed'
  | 'explosionScale'
  | 'brightness'
  | 'gravity'
>;

type DroneSliderKey =
  | 'progress'
  | keyof Pick<
      DroneSwarmOptions,
      'headingDeg' | 'pointScale' | 'brightness' | 'arcHeight' | 'hoverAmplitude' | 'transitionDuration'
    >;

const OCEAN_SLIDERS: GenericSliderConfig<OceanSliderKey>[] = [
  { key: 'waveScale', label: '波浪频率缩放', min: 0.008, max: 0.12, step: 0.002, digits: 3 },
  { key: 'waveHeight', label: '浪高强度', min: 0.2, max: 3.5, step: 0.05, digits: 2 },
  { key: 'waveSpeed', label: '流速倍率', min: 0.0, max: 3.0, step: 0.05, digits: 2 },
  { key: 'dragMult', label: '波峰拖拽锐度', min: 0.0, max: 0.75, step: 0.02, digits: 2 },
  { key: 'fresnelScale', label: '菲涅尔反射', min: 0.1, max: 1.5, step: 0.05, digits: 2 },
  { key: 'sunSpecularIntensity', label: '太阳耀斑强度', min: 0.0, max: 3.0, step: 0.05, digits: 2 },
  { key: 'exposure', label: 'ACES 曝光度', min: 0.4, max: 2.5, step: 0.05, digits: 2 },
  { key: 'alpha', label: '水体不透明度', min: 0.35, max: 1.0, step: 0.02, digits: 2 },
  { key: 'sunElevation', label: '太阳高度角 (°)', min: 3, max: 80, step: 1, digits: 0 },
  { key: 'sunAzimuth', label: '太阳方位角 (°)', min: 0, max: 360, step: 2, digits: 0 },
];

const SNOW_SLIDERS: GenericSliderConfig<SnowSliderKey>[] = [
  { key: 'layers', label: '降雪层数 (LAYERS)', min: 10, max: 66, step: 1, digits: 0 },
  { key: 'snowIntensity', label: '雪花亮度', min: 0.2, max: 2.0, step: 0.05, digits: 2 },
  { key: 'fallSpeed', label: '下落速度', min: 0.05, max: 1.2, step: 0.02, digits: 2 },
  { key: 'windWidth', label: '风偏摆动', min: 0.0, max: 0.9, step: 0.02, digits: 2 },
  { key: 'depthSpread', label: '景深层次', min: 0.08, max: 0.35, step: 0.01, digits: 2 },
  { key: 'flakeScale', label: '雪花密度缩放', min: 0.5, max: 2.2, step: 0.05, digits: 2 },
  { key: 'fogStrength', label: '冬日寒雾强度', min: 0.0, max: 0.9, step: 0.02, digits: 2 },
  { key: 'coldTint', label: '冷色调氛围', min: 0.0, max: 0.7, step: 0.02, digits: 2 },
];

const FIREWORKS_SLIDERS: GenericSliderConfig<FireworksSliderKey>[] = [
  { key: 'numRockets', label: '同时发射组数', min: 1, max: 8, step: 1, digits: 0 },
  { key: 'particlesMax', label: '最大粒子数', min: 40, max: 200, step: 5, digits: 0 },
  { key: 'speed', label: '绽放速度', min: 0.2, max: 2.0, step: 0.05, digits: 2 },
  { key: 'explosionScale', label: '爆炸半径缩放', min: 0.5, max: 1.8, step: 0.05, digits: 2 },
  { key: 'brightness', label: '火光亮度', min: 0.5, max: 3.0, step: 0.05, digits: 2 },
  { key: 'gravity', label: '重力下坠系数', min: 2.0, max: 18.0, step: 0.2, digits: 1 },
];

const DRONE_SLIDERS: GenericSliderConfig<DroneSliderKey>[] = [
  { key: 'progress', label: '手动过渡进度', min: 0.0, max: 1.0, step: 0.01, digits: 2 },
  { key: 'headingDeg', label: '阵型朝向角 (°)', min: 0, max: 360, step: 2, digits: 0 },
  { key: 'pointScale', label: '粒子像素缩放', min: 1200, max: 8000, step: 100, digits: 0 },
  { key: 'brightness', label: '发光亮度', min: 0.4, max: 2.5, step: 0.05, digits: 2 },
  { key: 'arcHeight', label: '飞行弧线扰动', min: 0, max: 80, step: 2, digits: 0 },
  { key: 'hoverAmplitude', label: '悬停微颤幅度', min: 0.0, max: 3.0, step: 0.05, digits: 2 },
  { key: 'transitionDuration', label: '变换时长 (s)', min: 1.5, max: 12.0, step: 0.5, digits: 1 },
];

/**
 * 动态绘制用于演示图片转无人机阵型的彩色徽标 DataURL（零外部网络依赖）
 */
function createSampleLogoDataUrl(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 280;
  canvas.height = 280;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 280, 280);

  // 绘制外侧行星环
  ctx.save();
  ctx.translate(140, 140);
  ctx.rotate(-0.38);
  const ringGrad = ctx.createLinearGradient(-120, 0, 120, 0);
  ringGrad.addColorStop(0, '#00f2fe');
  ringGrad.addColorStop(1, '#ff6ec7');
  ctx.strokeStyle = ringGrad;
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.ellipse(0, 0, 114, 34, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 绘制中心五角星徽标
  const starGrad = ctx.createLinearGradient(60, 40, 220, 230);
  starGrad.addColorStop(0, '#ffd700');
  starGrad.addColorStop(1, '#ff5e3a');
  ctx.fillStyle = starGrad;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 78 : 34;
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const x = 140 + Math.cos(angle) * r;
    const y = 140 + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();

  return canvas.toDataURL('image/png');
}

/**
 * 格式化相机海拔高度显示
 */
function formatAltitude(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${Math.max(0, meters).toFixed(0)} m`;
}

/**
 * 飞往指定的地理视角
 */
export function flyToCameraPreset(viewer: Cesium.Viewer, preset: CameraPreset, duration = 1.6): void {
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(preset.lon, preset.lat, preset.height),
    orientation: {
      heading: Cesium.Math.toRadians(preset.headingDeg),
      pitch: Cesium.Math.toRadians(preset.pitchDeg),
      roll: 0.0,
    },
    duration,
  });
}

/**
 * 通用滑块列表构建辅助函数
 */
function buildSliderGroup<K extends string, T extends Record<K, number>>(
  container: HTMLElement,
  configs: GenericSliderConfig<K>[],
  onUpdate: (key: K, value: number) => void,
): (values: T) => void {
  const refs = new Map<
    K,
    { input: HTMLInputElement; valueEl: HTMLSpanElement; digits: number }
  >();

  for (const cfg of configs) {
    const row = document.createElement('label');
    row.className = 'ocean-control-row';
    row.innerHTML = `
      <div class="ocean-control-header">
        <span>${cfg.label}</span>
        <span></span>
      </div>
      <input type="range" min="${cfg.min}" max="${cfg.max}" step="${cfg.step}" />
    `;
    const input = row.querySelector<HTMLInputElement>('input')!;
    const valueEl = row.querySelector<HTMLSpanElement>('.ocean-control-header span:last-child')!;

    input.addEventListener('input', () => {
      const numVal = Number(input.value);
      valueEl.textContent = numVal.toFixed(cfg.digits);
      onUpdate(cfg.key, numVal);
    });

    container.appendChild(row);
    refs.set(cfg.key, { input, valueEl, digits: cfg.digits });
  }

  return (values: T) => {
    for (const cfg of configs) {
      const ref = refs.get(cfg.key);
      if (!ref) continue;
      const val = values[cfg.key];
      ref.input.value = String(val);
      ref.valueEl.textContent = val.toFixed(ref.digits);
    }
  };
}

/**
 * 创建并挂载右上角四标签控制面板（无人机 / 烟花 / 天气 / 水域）
 */
export function createControlPanel(
  root: HTMLElement,
  viewer: Cesium.Viewer,
  controllers: OceanWaterController[],
  presets: CameraPreset[],
  snowWeather: SnowWeatherController,
  extra: ControlPanelExtra,
): () => void {
  const panel = document.createElement('aside');
  panel.className = 'ocean-panel';

  panel.innerHTML = `
    <div class="ocean-panel-header">
      <div class="ocean-panel-title">
        <strong>Cesium Shadertoy 材质实验室</strong>
        <span>无人机蜂群 · 烟花 · 降雪 · 大面积水域</span>
      </div>
      <button type="button" class="ocean-toggle-btn" data-role="toggle">收起</button>
    </div>
    <div class="ocean-panel-body">
      <div class="ocean-stats">
        <div class="ocean-stat-item">
          <span class="ocean-stat-label">实时帧率</span>
          <span class="ocean-stat-value" data-role="fps">-- FPS</span>
        </div>
        <div class="ocean-stat-item">
          <span class="ocean-stat-label">相机海拔</span>
          <span class="ocean-stat-value" data-role="alt">-- m</span>
        </div>
      </div>

      <div class="ocean-section">
        <div class="ocean-perf-header">
          <div class="ocean-section-title">设备性能模式</div>
          <span class="ocean-perf-scale" data-role="perf-scale">1.00x</span>
        </div>
        <div class="ocean-perf-row" data-role="perf-list"></div>
      </div>

      <div class="ocean-section">
        <div class="ocean-section-title">场景视角切换</div>
        <div class="ocean-btn-grid" data-role="preset-list"></div>
      </div>

      <div class="ocean-tabs" role="tablist">
        <button type="button" class="ocean-tab-btn active" data-tab="drone">无人机 (GPU)</button>
        <button type="button" class="ocean-tab-btn" data-tab="fireworks">烟花 (wttfzN)</button>
        <button type="button" class="ocean-tab-btn" data-tab="weather">天气 (4lfcz4)</button>
        <button type="button" class="ocean-tab-btn" data-tab="water">水域 (MdXyzX)</button>
      </div>

      <div class="ocean-tab-pane active" data-pane="drone">
        <div class="ocean-section">
          <label class="ocean-checkbox-row">
            <span data-role="drone-count-label">开启无人机蜂群 (${extra.droneSwarm.count} 架)</span>
            <input type="checkbox" data-role="drone-enabled" />
          </label>
          <label class="ocean-checkbox-row">
            <span>自动循环编排</span>
            <input type="checkbox" data-role="drone-autoplay" />
          </label>
          <div class="ocean-section-title">机群规模（GPU 粒子数）</div>
          <div class="ocean-btn-grid" data-role="drone-counts"></div>
          <div class="ocean-section-title">3D 阵型一键切换</div>
          <div class="ocean-btn-grid" data-role="drone-formations"></div>
        </div>

        <div class="ocean-section">
          <div class="ocean-section-title">文字 / 图片阵型转换</div>
          <div class="ocean-input-row">
            <input
              type="text"
              class="ocean-text-input"
              data-role="drone-text-input"
              value="星河璀璨"
              placeholder="输入中文文字或数字..."
              maxlength="16"
            />
            <button type="button" class="ocean-btn primary" data-role="drone-text-apply">变换文字</button>
          </div>
          <div class="ocean-btn-grid">
            <button type="button" class="ocean-btn" data-role="drone-text-star">星河璀璨</button>
            <button type="button" class="ocean-btn" data-role="drone-text-2026">2026</button>
            <button type="button" class="ocean-btn" data-role="drone-sample-logo">示例 Logo</button>
            <button type="button" class="ocean-btn" data-role="drone-upload-btn">上传图片</button>
          </div>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            class="ocean-hidden-file"
            data-role="drone-file-input"
          />
          <label class="ocean-checkbox-row">
            <span>智能自动抠图 (任意纯色背景)</span>
            <input type="checkbox" data-role="drone-auto-bg" checked />
          </label>
          <label class="ocean-checkbox-row">
            <span>JPG 黑底去背景</span>
            <input type="checkbox" data-role="drone-dark-bg" />
          </label>
          <label class="ocean-control-row">
            <div class="ocean-control-header">
              <span>抠图色差容差</span>
              <span data-role="drone-tol-val">0.24</span>
            </div>
            <input type="range" min="0.05" max="0.55" step="0.01" value="0.24" data-role="drone-tol-input" />
          </label>
          <label class="ocean-control-row">
            <div class="ocean-control-header">
              <span>轮廓加权比例</span>
              <span data-role="drone-edge-val">0.42</span>
            </div>
            <input type="range" min="0.00" max="0.80" step="0.02" value="0.42" data-role="drone-edge-input" />
          </label>
        </div>

        <div class="ocean-section">
          <div class="ocean-section-title">飞行与发光参数</div>
          <div data-role="drone-sliders"></div>
          <button type="button" class="ocean-btn primary" data-role="drone-reset">重置无人机参数</button>
        </div>
      </div>

      <div class="ocean-tab-pane" data-pane="fireworks">
        <div class="ocean-section">
          <label class="ocean-checkbox-row">
            <span>开启 3D 烟花绽放</span>
            <input type="checkbox" data-role="fw-enabled" />
          </label>
          <label class="ocean-checkbox-row">
            <span>夜空氛围模式</span>
            <input type="checkbox" data-role="fw-night-mode" />
          </label>
          <label class="ocean-checkbox-row">
            <span>自带底部水面倒影</span>
            <input type="checkbox" data-role="fw-water-refl" />
          </label>
          <div class="ocean-btn-grid" data-role="fw-presets"></div>
        </div>

        <div class="ocean-section">
          <div class="ocean-section-title">发射与物理参数</div>
          <div data-role="fw-sliders"></div>
          <button type="button" class="ocean-btn primary" data-role="fw-reset">重置烟花参数</button>
        </div>
      </div>

      <div class="ocean-tab-pane" data-pane="weather">
        <div class="ocean-section">
          <label class="ocean-checkbox-row">
            <span>开启降雪环境天气</span>
            <input type="checkbox" data-role="snow-enabled" />
          </label>
          <label class="ocean-checkbox-row">
            <span>高空自动淡出 (5~22km)</span>
            <input type="checkbox" data-role="snow-auto-fade" />
          </label>
          <div class="ocean-btn-grid" data-role="weather-presets"></div>
        </div>

        <div class="ocean-section">
          <div class="ocean-section-title">风雪与寒雾参数</div>
          <div data-role="snow-sliders"></div>
        </div>

        <div class="ocean-section">
          <div class="ocean-section-title">天气色调</div>
          <div class="ocean-color-grid">
            <label class="ocean-color-item">
              <span>雪花色调</span>
              <input type="color" data-role="snow-color" />
            </label>
            <label class="ocean-color-item">
              <span>寒雾色调</span>
              <input type="color" data-role="fog-color" />
            </label>
          </div>
          <button type="button" class="ocean-btn primary" data-role="snow-reset">重置天气参数</button>
        </div>
      </div>

      <div class="ocean-tab-pane" data-pane="water">
        <div class="ocean-section">
          <div class="ocean-section-title">波浪与光学参数</div>
          <div data-role="ocean-sliders"></div>
        </div>

        <div class="ocean-section">
          <div class="ocean-section-title">水色与光照</div>
          <label class="ocean-checkbox-row">
            <span>跟随 Cesium 场景太阳</span>
            <input type="checkbox" data-role="use-scene-sun" />
          </label>
          <div class="ocean-color-grid">
            <label class="ocean-color-item">
              <span>深海基色</span>
              <input type="color" data-role="deep-color" />
            </label>
            <label class="ocean-color-item">
              <span>散射浅色</span>
              <input type="color" data-role="shallow-color" />
            </label>
          </div>
          <button type="button" class="ocean-btn primary" data-role="ocean-reset">重置水域参数</button>
        </div>
      </div>
    </div>
  `;

  root.appendChild(panel);

  const toggleBtn = panel.querySelector<HTMLButtonElement>('[data-role="toggle"]')!;
  const fpsEl = panel.querySelector<HTMLSpanElement>('[data-role="fps"]')!;
  const altEl = panel.querySelector<HTMLSpanElement>('[data-role="alt"]')!;
  const perfScaleEl = panel.querySelector<HTMLSpanElement>('[data-role="perf-scale"]')!;
  const perfListEl = panel.querySelector<HTMLDivElement>('[data-role="perf-list"]')!;
  const presetListEl = panel.querySelector<HTMLDivElement>('[data-role="preset-list"]')!;

  // 性能档位切换栏
  const perfBtns = new Map<PerformanceProfile, HTMLButtonElement>();
  const syncPerfUi = (activeProfile: PerformanceProfile, resScale: number) => {
    perfScaleEl.textContent = `${resScale.toFixed(2)}x`;
    perfBtns.forEach((btn, key) => {
      btn.classList.toggle('active', key === activeProfile);
    });
  };

  (['high', 'balanced', 'eco'] as PerformanceProfile[]).forEach((profileKey) => {
    const def = PERFORMANCE_PRESETS[profileKey];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ocean-btn';
    btn.textContent = def.label;
    btn.title = def.description;
    btn.dataset.perfProfile = profileKey;
    btn.addEventListener('click', () => {
      const applied = extra.onChangePerformanceProfile(profileKey);
      syncPerfUi(profileKey, applied.resolutionScale);
    });
    perfListEl.appendChild(btn);
    perfBtns.set(profileKey, btn);
  });
  syncPerfUi(extra.initialPerformanceProfile, viewer.resolutionScale);

  // 标签页切换
  const tabBtns = panel.querySelectorAll<HTMLButtonElement>('.ocean-tab-btn');
  const tabPanes = panel.querySelectorAll<HTMLDivElement>('.ocean-tab-pane');
  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.tab;
      tabBtns.forEach((b) => b.classList.toggle('active', b === btn));
      tabPanes.forEach((p) => p.classList.toggle('active', p.dataset.pane === targetTab));
    });
  });

  toggleBtn.addEventListener('click', () => {
    const collapsed = panel.classList.toggle('collapsed');
    toggleBtn.textContent = collapsed ? '展开' : '收起';
  });

  // 渲染视角预设按钮
  for (const preset of presets) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ocean-btn';
    btn.textContent = preset.label;
    btn.dataset.presetId = preset.id;
    btn.addEventListener('click', () => {
      for (const ctrl of controllers) {
        ctrl.setCenter(preset.waterCenter);
      }
      flyToCameraPreset(viewer, preset);
    });
    presetListEl.appendChild(btn);
  }

  // ===== 无人机蜂群 (GPU 粒子) 控制绑定 =====
  const droneEnabledInput = panel.querySelector<HTMLInputElement>('[data-role="drone-enabled"]')!;
  const droneAutoPlayInput = panel.querySelector<HTMLInputElement>('[data-role="drone-autoplay"]')!;
  const droneCountLabelEl = panel.querySelector<HTMLSpanElement>('[data-role="drone-count-label"]')!;
  const droneCountsEl = panel.querySelector<HTMLDivElement>('[data-role="drone-counts"]')!;
  const droneFormationsEl = panel.querySelector<HTMLDivElement>('[data-role="drone-formations"]')!;
  const droneSlidersEl = panel.querySelector<HTMLDivElement>('[data-role="drone-sliders"]')!;
  const droneResetBtn = panel.querySelector<HTMLButtonElement>('[data-role="drone-reset"]')!;
  const droneTextInput = panel.querySelector<HTMLInputElement>('[data-role="drone-text-input"]')!;
  const droneTextApplyBtn = panel.querySelector<HTMLButtonElement>('[data-role="drone-text-apply"]')!;
  const droneTextStarBtn = panel.querySelector<HTMLButtonElement>('[data-role="drone-text-star"]')!;
  const droneText2026Btn = panel.querySelector<HTMLButtonElement>('[data-role="drone-text-2026"]')!;
  const droneSampleLogoBtn = panel.querySelector<HTMLButtonElement>('[data-role="drone-sample-logo"]')!;
  const droneUploadBtn = panel.querySelector<HTMLButtonElement>('[data-role="drone-upload-btn"]')!;
  const droneFileInput = panel.querySelector<HTMLInputElement>('[data-role="drone-file-input"]')!;
  const droneAutoBgInput = panel.querySelector<HTMLInputElement>('[data-role="drone-auto-bg"]')!;
  const droneDarkBgInput = panel.querySelector<HTMLInputElement>('[data-role="drone-dark-bg"]')!;
  const droneTolInput = panel.querySelector<HTMLInputElement>('[data-role="drone-tol-input"]')!;
  const droneTolValEl = panel.querySelector<HTMLSpanElement>('[data-role="drone-tol-val"]')!;
  const droneEdgeInput = panel.querySelector<HTMLInputElement>('[data-role="drone-edge-input"]')!;
  const droneEdgeValEl = panel.querySelector<HTMLSpanElement>('[data-role="drone-edge-val"]')!;

  const syncDroneSliders = buildSliderGroup<
    DroneSliderKey,
    DroneSwarmOptions & { progress: number }
  >(droneSlidersEl, DRONE_SLIDERS, (key, value) => {
    if (key === 'progress') {
      extra.droneSwarm.setAutoPlay(false);
      droneAutoPlayInput.checked = false;
      extra.droneSwarm.setProgress(value);
    } else if (key === 'headingDeg') {
      extra.droneSwarm.setHeading(value);
    } else {
      extra.droneSwarm.update({ [key]: value } as Partial<DroneSwarmOptions>);
    }
  });

  const countPresets = [4000, 8000, 12000, 20000];
  const countBtns = new Map<number, HTMLButtonElement>();
  const formationBtns = new Map<DroneFormationName, HTMLButtonElement>();

  const syncDroneUi = () => {
    const opts = extra.droneSwarm.getOptions();
    droneCountLabelEl.textContent = `开启无人机蜂群 (${opts.count} 架)`;
    droneEnabledInput.checked = extra.droneSwarm.primitive.show;
    droneAutoPlayInput.checked = opts.autoPlay;
    syncDroneSliders(opts);
    countBtns.forEach((btn, cnt) => {
      btn.classList.toggle('active', opts.count === cnt);
    });
    formationBtns.forEach((btn, name) => {
      btn.classList.toggle('active', opts.formationName === name);
    });
  };

  for (const cnt of countPresets) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ocean-btn';
    btn.textContent = `${cnt} 架`;
    btn.dataset.droneCount = String(cnt);
    btn.addEventListener('click', async () => {
      await extra.droneSwarm.setCount(cnt);
      syncDroneUi();
    });
    droneCountsEl.appendChild(btn);
    countBtns.set(cnt, btn);
  }

  (Object.keys(DRONE_FORMATION_LABELS) as DroneFormationName[]).forEach((name) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ocean-btn';
    btn.textContent = DRONE_FORMATION_LABELS[name];
    btn.dataset.formation = name;
    btn.addEventListener('click', () => {
      extra.droneSwarm.setFormation(name);
      syncDroneUi();
    });
    droneFormationsEl.appendChild(btn);
    formationBtns.set(name, btn);
  });

  syncDroneUi();

  droneEnabledInput.addEventListener('change', () => {
    extra.droneSwarm.setVisible(droneEnabledInput.checked);
  });

  droneAutoPlayInput.addEventListener('change', () => {
    extra.droneSwarm.setAutoPlay(droneAutoPlayInput.checked);
  });

  const applyCustomText = (text: string, colorStart = '#00f2fe', colorEnd = '#ff6ec7') => {
    droneTextInput.value = text;
    extra.droneSwarm.setTextFormation(text, {
      colorStart,
      colorEnd,
      physicalWidth: 320,
    });
    syncDroneUi();
  };

  droneTextApplyBtn.addEventListener('click', () => {
    applyCustomText(droneTextInput.value);
  });

  droneTextInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      applyCustomText(droneTextInput.value);
    }
  });

  droneTextStarBtn.addEventListener('click', () => {
    applyCustomText('星河璀璨', '#00f2fe', '#ff6ec7');
  });

  droneText2026Btn.addEventListener('click', () => {
    applyCustomText('2026', '#ffd700', '#ff6d00');
  });

  const getImageSampleOptions = () => ({
    physicalWidth: 280,
    autoRemoveBackground: droneAutoBgInput.checked,
    backgroundTolerance: Number(droneTolInput.value),
    edgeWeightRatio: Number(droneEdgeInput.value),
    removeDarkBackground: droneDarkBgInput.checked,
  });

  // 平滑动画过渡到 1.00 后定格展示上传图片，避免被自动轮播打断
  let customAnimRaf = 0;
  const playOnceToTarget = (durationMs = 1400) => {
    cancelAnimationFrame(customAnimRaf);
    extra.droneSwarm.setAutoPlay(false);
    const start = performance.now();
    const tick = () => {
      const p = Math.min(1.0, (performance.now() - start) / durationMs);
      extra.droneSwarm.setProgress(p);
      if (p < 1.0) {
        customAnimRaf = requestAnimationFrame(tick);
      } else {
        syncDroneUi();
      }
    };
    customAnimRaf = requestAnimationFrame(tick);
  };

  let resampleTimer: number | undefined;
  const scheduleImageResample = () => {
    window.clearTimeout(resampleTimer);
    resampleTimer = window.setTimeout(async () => {
      await extra.droneSwarm.resampleActiveImage(getImageSampleOptions());
      syncDroneUi();
    }, 100);
  };

  droneAutoBgInput.addEventListener('change', scheduleImageResample);
  droneDarkBgInput.addEventListener('change', scheduleImageResample);
  droneTolInput.addEventListener('input', () => {
    droneTolValEl.textContent = Number(droneTolInput.value).toFixed(2);
    scheduleImageResample();
  });
  droneEdgeInput.addEventListener('input', () => {
    droneEdgeValEl.textContent = Number(droneEdgeInput.value).toFixed(2);
    scheduleImageResample();
  });

  droneSampleLogoBtn.addEventListener('click', async () => {
    await extra.droneSwarm.setImageFormation(createSampleLogoDataUrl(), getImageSampleOptions());
    playOnceToTarget();
    syncDroneUi();
  });

  droneUploadBtn.addEventListener('click', () => {
    droneFileInput.click();
  });

  droneFileInput.addEventListener('change', async () => {
    const file = droneFileInput.files?.[0];
    if (!file) return;
    try {
      await extra.droneSwarm.setImageFormation(file, getImageSampleOptions());
      playOnceToTarget();
      syncDroneUi();
    } catch (err) {
      console.error('图片阵型转换失败:', err);
    } finally {
      droneFileInput.value = '';
    }
  });

  droneResetBtn.addEventListener('click', () => {
    extra.droneSwarm.update({
      ...DEFAULT_DRONE_SWARM_OPTIONS,
      headingDeg: 38,
      pointScale: 4200,
      brightness: 1.25,
    });
    extra.droneSwarm.setAutoPlay(true);
    extra.droneSwarm.setVisible(true);
    syncDroneUi();
  });

  // ===== 烟花绽放 (wttfzN) 控制绑定 =====
  const fwEnabledInput = panel.querySelector<HTMLInputElement>('[data-role="fw-enabled"]')!;
  const fwNightModeInput = panel.querySelector<HTMLInputElement>('[data-role="fw-night-mode"]')!;
  const fwWaterReflInput = panel.querySelector<HTMLInputElement>('[data-role="fw-water-refl"]')!;
  const fwPresetsEl = panel.querySelector<HTMLDivElement>('[data-role="fw-presets"]')!;
  const fwSlidersEl = panel.querySelector<HTMLDivElement>('[data-role="fw-sliders"]')!;
  const fwResetBtn = panel.querySelector<HTMLButtonElement>('[data-role="fw-reset"]')!;

  const updateAllFireworks = (partial: Partial<FireworksOptions>) => {
    for (const fw of extra.fireworks) {
      fw.update(partial);
    }
  };

  const syncFireworksSliders = buildSliderGroup<FireworksSliderKey, FireworksOptions>(
    fwSlidersEl,
    FIREWORKS_SLIDERS,
    (key, value) => {
      updateAllFireworks({ [key]: value } as Partial<FireworksOptions>);
    },
  );

  const fwPresetBtns = new Map<FireworksPresetKey, HTMLButtonElement>();
  const syncFireworksUi = (opts: FireworksOptions, activePreset?: FireworksPresetKey) => {
    fwWaterReflInput.checked = opts.waterReflection;
    syncFireworksSliders(opts);
    fwPresetBtns.forEach((btn, key) => {
      btn.classList.toggle('active', activePreset === key);
    });
  };

  (Object.keys(FIREWORKS_PRESETS) as FireworksPresetKey[]).forEach((presetKey) => {
    const def = FIREWORKS_PRESETS[presetKey];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ocean-btn';
    btn.textContent = def.label;
    btn.dataset.fwPreset = presetKey;
    btn.addEventListener('click', () => {
      let latest = extra.fireworks[0]?.getOptions() ?? DEFAULT_FIREWORKS_OPTIONS;
      for (const fw of extra.fireworks) {
        latest = fw.setPreset(presetKey);
      }
      syncFireworksUi(latest, presetKey);
    });
    fwPresetsEl.appendChild(btn);
    fwPresetBtns.set(presetKey, btn);
  });

  fwEnabledInput.checked = true;
  fwNightModeInput.checked = extra.initialNightMode;
  syncFireworksUi(extra.fireworks[0]?.getOptions() ?? DEFAULT_FIREWORKS_OPTIONS, 'celebration');

  fwEnabledInput.addEventListener('change', () => {
    for (const fw of extra.fireworks) {
      fw.setVisible(fwEnabledInput.checked);
    }
  });

  // ===== 大面积水域 (MdXyzX) 同步辅助 =====
  const oceanSlidersEl = panel.querySelector<HTMLDivElement>('[data-role="ocean-sliders"]')!;
  const useSceneSunInput = panel.querySelector<HTMLInputElement>('[data-role="use-scene-sun"]')!;
  const deepColorInput = panel.querySelector<HTMLInputElement>('[data-role="deep-color"]')!;
  const shallowColorInput = panel.querySelector<HTMLInputElement>('[data-role="shallow-color"]')!;
  const oceanResetBtn = panel.querySelector<HTMLButtonElement>('[data-role="ocean-reset"]')!;

  const updateAllOceanControllers = (partial: Partial<OceanWaterOptions>) => {
    for (const ctrl of controllers) {
      ctrl.updateOptions(partial);
    }
  };

  const syncOceanSliders = buildSliderGroup<
    OceanSliderKey,
    Omit<OceanWaterOptions, 'centerPosition'>
  >(oceanSlidersEl, OCEAN_SLIDERS, (key, value) => {
    updateAllOceanControllers({ [key]: value } as Partial<OceanWaterOptions>);
  });

  const syncOceanUi = (opts: Omit<OceanWaterOptions, 'centerPosition'>) => {
    syncOceanSliders(opts);
    useSceneSunInput.checked = opts.useSceneSun;
    deepColorInput.value = opts.deepColor;
    shallowColorInput.value = opts.shallowColor;
  };

  fwNightModeInput.addEventListener('change', () => {
    extra.onToggleNightMode(fwNightModeInput.checked);
    if (controllers[0]) {
      syncOceanUi(controllers[0].getOptions());
    }
  });

  fwWaterReflInput.addEventListener('change', () => {
    updateAllFireworks({ waterReflection: fwWaterReflInput.checked });
  });

  fwResetBtn.addEventListener('click', () => {
    updateAllFireworks({
      ...FIREWORKS_PRESETS.celebration.patch,
      waterReflection: false,
    });
    syncFireworksUi(extra.fireworks[0]?.getOptions() ?? DEFAULT_FIREWORKS_OPTIONS, 'celebration');
  });

  // ===== 环境天气 (4lfcz4) 控制绑定 =====
  const snowEnabledInput = panel.querySelector<HTMLInputElement>('[data-role="snow-enabled"]')!;
  const snowAutoFadeInput = panel.querySelector<HTMLInputElement>('[data-role="snow-auto-fade"]')!;
  const weatherPresetsEl = panel.querySelector<HTMLDivElement>('[data-role="weather-presets"]')!;
  const snowSlidersEl = panel.querySelector<HTMLDivElement>('[data-role="snow-sliders"]')!;
  const snowColorInput = panel.querySelector<HTMLInputElement>('[data-role="snow-color"]')!;
  const fogColorInput = panel.querySelector<HTMLInputElement>('[data-role="fog-color"]')!;
  const snowResetBtn = panel.querySelector<HTMLButtonElement>('[data-role="snow-reset"]')!;

  const syncSnowSliders = buildSliderGroup<SnowSliderKey, SnowWeatherOptions>(
    snowSlidersEl,
    SNOW_SLIDERS,
    (key, value) => {
      snowWeather.updateOptions({ [key]: value } as Partial<SnowWeatherOptions>);
    },
  );

  const weatherPresetBtns = new Map<SnowWeatherPresetKey, HTMLButtonElement>();
  const syncSnowUi = (opts: SnowWeatherOptions, activePreset?: SnowWeatherPresetKey) => {
    snowEnabledInput.checked = opts.enabled;
    snowAutoFadeInput.checked = opts.autoAltitudeFade;
    snowColorInput.value = opts.snowColor;
    fogColorInput.value = opts.fogColor;
    syncSnowSliders(opts);
    weatherPresetBtns.forEach((btn, key) => {
      btn.classList.toggle('active', activePreset === key);
    });
  };

  (Object.keys(SNOW_WEATHER_PRESETS) as SnowWeatherPresetKey[]).forEach((presetKey) => {
    const presetDef = SNOW_WEATHER_PRESETS[presetKey];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ocean-btn';
    btn.textContent = presetDef.label;
    btn.dataset.weatherPreset = presetKey;
    btn.addEventListener('click', () => {
      const updated = snowWeather.applyPreset(presetKey);
      syncSnowUi(updated, presetKey);
    });
    weatherPresetsEl.appendChild(btn);
    weatherPresetBtns.set(presetKey, btn);
  });

  const initialSnow = snowWeather.getOptions();
  syncSnowUi(initialSnow, initialSnow.enabled ? 'moderate' : 'clear');

  snowEnabledInput.addEventListener('change', () => {
    snowWeather.setEnabled(snowEnabledInput.checked);
    syncSnowUi(snowWeather.getOptions());
  });

  snowAutoFadeInput.addEventListener('change', () => {
    snowWeather.updateOptions({ autoAltitudeFade: snowAutoFadeInput.checked });
  });

  snowColorInput.addEventListener('input', () => {
    snowWeather.updateOptions({ snowColor: snowColorInput.value });
  });

  fogColorInput.addEventListener('input', () => {
    snowWeather.updateOptions({ fogColor: fogColorInput.value });
  });

  snowResetBtn.addEventListener('click', () => {
    snowWeather.updateOptions(DEFAULT_SNOW_WEATHER_OPTIONS);
    syncSnowUi(snowWeather.getOptions(), 'moderate');
  });

  syncOceanUi(controllers[0]?.getOptions() ?? DEFAULT_OCEAN_WATER_OPTIONS);

  useSceneSunInput.addEventListener('change', () => {
    updateAllOceanControllers({ useSceneSun: useSceneSunInput.checked });
  });

  deepColorInput.addEventListener('input', () => {
    updateAllOceanControllers({ deepColor: deepColorInput.value });
  });

  shallowColorInput.addEventListener('input', () => {
    updateAllOceanControllers({ shallowColor: shallowColorInput.value });
  });

  oceanResetBtn.addEventListener('click', () => {
    updateAllOceanControllers(DEFAULT_OCEAN_WATER_OPTIONS);
    syncOceanUi(DEFAULT_OCEAN_WATER_OPTIONS);
  });

  // FPS、相机高度以及自动编排进度实时监控
  let frameCount = 0;
  let lastSampleTime = performance.now();
  const removePostRender = viewer.scene.postRender.addEventListener(() => {
    frameCount += 1;
    const now = performance.now();
    const dt = now - lastSampleTime;
    if (dt >= 400) {
      const fps = Math.round((frameCount * 1000) / dt);
      fpsEl.textContent = `${fps} FPS`;
      altEl.textContent = formatAltitude(viewer.camera.positionCartographic.height);
      const droneOpts = extra.droneSwarm.getOptions();
      if (droneOpts.autoPlay) {
        syncDroneUi();
      }
      frameCount = 0;
      lastSampleTime = now;
    }
  });

  return () => {
    removePostRender();
    panel.remove();
  };
}
