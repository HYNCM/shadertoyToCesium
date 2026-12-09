import * as Cesium from 'cesium';
import {
  DEFAULT_OCEAN_WATER_OPTIONS,
  OceanWaterController,
  OceanWaterOptions,
} from '../materials/OceanWaterMaterial';
import {
  DEFAULT_SNOW_WEATHER_OPTIONS,
  SNOW_WEATHER_PRESETS,
  SnowWeatherController,
  SnowWeatherOptions,
  SnowWeatherPresetKey,
} from '../materials/SnowWeatherMaterial';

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
 * 创建并挂载右上角「环境天气 (4lfcz4) + 大面积水域 (MdXyzX)」双标签控制面板
 */
export function createControlPanel(
  root: HTMLElement,
  viewer: Cesium.Viewer,
  controllers: OceanWaterController[],
  presets: CameraPreset[],
  snowWeather: SnowWeatherController,
): () => void {
  const panel = document.createElement('aside');
  panel.className = 'ocean-panel';

  panel.innerHTML = `
    <div class="ocean-panel-header">
      <div class="ocean-panel-title">
        <strong>Cesium Shadertoy 材质实验室</strong>
        <span>4lfcz4 降雪天气 · MdXyzX 海洋水域</span>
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
        <div class="ocean-section-title">大面积水域视角切换</div>
        <div class="ocean-btn-grid" data-role="preset-list"></div>
      </div>

      <div class="ocean-tabs" role="tablist">
        <button type="button" class="ocean-tab-btn active" data-tab="weather">环境天气 (4lfcz4)</button>
        <button type="button" class="ocean-tab-btn" data-tab="water">大面积水域 (MdXyzX)</button>
      </div>

      <div class="ocean-tab-pane active" data-pane="weather">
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
  const presetListEl = panel.querySelector<HTMLDivElement>('[data-role="preset-list"]')!;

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

  // 渲染相机视角预设按钮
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

  syncSnowUi(snowWeather.getOptions(), 'moderate');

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

  // ===== 大面积水域 (MdXyzX) 控制绑定 =====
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

  // FPS 与相机高度实时监控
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
      frameCount = 0;
      lastSampleTime = now;
    }
  });

  return () => {
    removePostRender();
    panel.remove();
  };
}
