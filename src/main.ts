import * as Cesium from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import './style.css';
import {
  createFireworks,
  createOceanWater,
  createSnowWeather,
  DEFAULT_OCEAN_WATER_OPTIONS,
} from './materials';
import { EAST_CHINA_SEA_PRESET, TAIHU_LAKE_PRESET } from './utils/waterGeometry';
import { CameraPreset, createControlPanel, flyToCameraPreset } from './ui/controlPanel';

/**
 * 创建免 Cesium Ion Token 的卫星影像图层（失败时自动降级到 OpenStreetMap）
 */
function createDefaultImageryLayer(): Cesium.ImageryLayer {
  const arcgisPromise = Cesium.ArcGisMapServerImageryProvider.fromUrl(
    'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer',
  ).catch(() => {
    return new Cesium.OpenStreetMapImageryProvider({
      url: 'https://tile.openstreetmap.org/',
    });
  });

  return Cesium.ImageryLayer.fromProviderAsync(arcgisPromise);
}

function initApp(): void {
  const baseLayer = createDefaultImageryLayer();

  const viewer = new Cesium.Viewer('cesiumContainer', {
    baseLayer,
    geocoder: false,
    homeButton: false,
    sceneModePicker: false,
    baseLayerPicker: false,
    navigationHelpButton: false,
    animation: false,
    timeline: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    requestRenderMode: false,
  });

  // 开启抗锯齿与大气渲染效果
  viewer.scene.postProcessStages.fxaa.enabled = true;
  viewer.scene.globe.enableLighting = true;
  if (viewer.scene.skyAtmosphere) {
    viewer.scene.skyAtmosphere.show = true;
  }

  // 1. 加载大面积水域（东海开阔海域 + 太湖大水域）
  const eastChinaSea = createOceanWater(viewer, {
    positions: EAST_CHINA_SEA_PRESET.degreesArray,
    height: EAST_CHINA_SEA_PRESET.height,
    granularityDeg: 0.03,
  });

  const taihuLake = createOceanWater(viewer, {
    positions: TAIHU_LAKE_PRESET.degreesArray,
    height: TAIHU_LAKE_PRESET.height,
    granularityDeg: 0.02,
    waveScale: 0.055,
    waveHeight: 1.05,
    alpha: 0.88,
  });

  // 2. 在东海与太湖上空布置 3 组错峰 3D 烟花绽放（wttfzN）
  const ecsFireworkLeft = createFireworks(viewer, {
    position: [123.068, 30.008, 0],
    width: 1500,
    height: 950,
    seed: 1.3,
    preset: 'celebration',
  });

  const ecsFireworkRight = createFireworks(viewer, {
    position: [123.082, 30.004, 0],
    width: 1400,
    height: 900,
    seed: 7.9,
    preset: 'celebration',
  });

  const taihuFirework = createFireworks(viewer, {
    position: [120.205, 31.155, 0],
    width: 2400,
    height: 1500,
    seed: 15.2,
    preset: 'celebration',
  });

  // 3. 接入 4lfcz4 环境降雪天气（初始晴朗，可在面板随时一键开启叠加雪夜烟花）
  const snowWeather = createSnowWeather(viewer, {
    preset: 'clear',
  });

  // 4. 夜空氛围切换辅助：压暗地球底图与大气，突出烟花自发光与夜海倒影
  const applyNightAtmosphere = (enabled: boolean) => {
    if (enabled) {
      baseLayer.brightness = 0.28;
      baseLayer.contrast = 1.15;
      viewer.scene.backgroundColor = new Cesium.Color(0.01, 0.015, 0.03, 1.0);
      if (viewer.scene.skyAtmosphere) {
        viewer.scene.skyAtmosphere.brightnessShift = -0.68;
        viewer.scene.skyAtmosphere.saturationShift = -0.25;
      }
      const nightOceanPatch = {
        deepColor: '#020b1a',
        shallowColor: '#062642',
        sunElevation: 6,
        sunAzimuth: 210,
        sunSpecularIntensity: 0.65,
        skyReflectIntensity: 0.52,
        exposure: 0.85,
      };
      eastChinaSea.update(nightOceanPatch);
      taihuLake.update(nightOceanPatch);
    } else {
      baseLayer.brightness = 1.0;
      baseLayer.contrast = 1.0;
      viewer.scene.backgroundColor = Cesium.Color.BLACK;
      if (viewer.scene.skyAtmosphere) {
        viewer.scene.skyAtmosphere.brightnessShift = 0.0;
        viewer.scene.skyAtmosphere.saturationShift = 0.0;
      }
      const dayOceanPatch = {
        deepColor: DEFAULT_OCEAN_WATER_OPTIONS.deepColor,
        shallowColor: DEFAULT_OCEAN_WATER_OPTIONS.shallowColor,
        sunElevation: DEFAULT_OCEAN_WATER_OPTIONS.sunElevation,
        sunAzimuth: DEFAULT_OCEAN_WATER_OPTIONS.sunAzimuth,
        sunSpecularIntensity: DEFAULT_OCEAN_WATER_OPTIONS.sunSpecularIntensity,
        skyReflectIntensity: DEFAULT_OCEAN_WATER_OPTIONS.skyReflectIntensity,
        exposure: DEFAULT_OCEAN_WATER_OPTIONS.exposure,
      };
      eastChinaSea.update(dayOceanPatch);
      taihuLake.update(dayOceanPatch);
    }
  };

  // 默认开启夜空氛围以突出海上烟花夜景
  applyNightAtmosphere(true);

  const presets: CameraPreset[] = [
    {
      id: 'ecs-fireworks',
      label: '海上烟花夜景 (220m)',
      lon: 123.088,
      lat: 30.024,
      height: 220,
      headingDeg: 215,
      pitchDeg: -5,
      waterCenter: eastChinaSea.centerPosition,
    },
    {
      id: 'ecs-mid',
      label: '中空海域 (3km)',
      lon: 123.10,
      lat: 30.10,
      height: 3000,
      headingDeg: 210,
      pitchDeg: -22,
      waterCenter: eastChinaSea.centerPosition,
    },
    {
      id: 'ecs-high',
      label: '高空全景 (45km)',
      lon: 123.10,
      lat: 30.10,
      height: 45000,
      headingDeg: 200,
      pitchDeg: -42,
      waterCenter: eastChinaSea.centerPosition,
    },
    {
      id: 'taihu',
      label: '太湖大水域 (3km)',
      ...TAIHU_LAKE_PRESET.defaultView,
      waterCenter: taihuLake.centerPosition,
    },
  ];

  const panelRoot = document.getElementById('controlPanelRoot');
  if (panelRoot) {
    createControlPanel(
      panelRoot,
      viewer,
      [eastChinaSea.controller, taihuLake.controller],
      presets,
      snowWeather.controller,
      {
        fireworks: [ecsFireworkLeft, ecsFireworkRight, taihuFirework],
        initialNightMode: true,
        onToggleNightMode: applyNightAtmosphere,
      },
    );
  }

  // 初始定位至海上烟花夜景视角
  flyToCameraPreset(viewer, presets[0], 0);
}

initApp();
