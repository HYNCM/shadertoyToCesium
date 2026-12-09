import * as Cesium from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import './style.css';
import { createOceanWater, createSnowWeather } from './materials';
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
  const viewer = new Cesium.Viewer('cesiumContainer', {
    baseLayer: createDefaultImageryLayer(),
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

  // 示例 1：一行创建东海开阔大海域（约 7,200 km²）
  const eastChinaSea = createOceanWater(viewer, {
    positions: EAST_CHINA_SEA_PRESET.degreesArray,
    height: EAST_CHINA_SEA_PRESET.height,
    granularityDeg: 0.03,
  });

  // 示例 2：一行创建太湖大面积水域（约 2,300 km²）
  const taihuLake = createOceanWater(viewer, {
    positions: TAIHU_LAKE_PRESET.degreesArray,
    height: TAIHU_LAKE_PRESET.height,
    granularityDeg: 0.02,
    waveScale: 0.055,
    waveHeight: 1.05,
    alpha: 0.88,
  });

  // 示例 3：一行开启 4lfcz4 环境降雪天气（默认中雪预设，支持高空自动淡出）
  const snowWeather = createSnowWeather(viewer, {
    preset: 'moderate',
  });

  const presets: CameraPreset[] = [
    {
      id: 'ecs-low',
      label: '低空近景 (180m)',
      lon: 123.08,
      lat: 30.02,
      height: 180,
      headingDeg: 215,
      pitchDeg: -12,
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
    );
  }

  // 初始定位至东海低空斜俯视角，直观展示大面积海浪与环境降雪融合效果
  flyToCameraPreset(viewer, presets[0], 0);
}

initApp();
