/**
 * Cesium 程序化材质模块统一导出入口
 * - 大面积水域材质（MdXyzX）：createOceanWater / createOceanWaterMaterial
 * - 环境降雪天气（4lfcz4）：createSnowWeather / createSnowMaterial
 * - 3D 烟花绽放（wttfzN）：createFireworks / createFireworksMaterial
 * 本目录仅依赖 cesium，可直接整体复制到任意 Cesium 项目中使用。
 */

export {
  OCEAN_WATER_MATERIAL_TYPE,
  DEFAULT_OCEAN_WATER_OPTIONS,
  registerOceanWaterMaterial,
  OceanWaterController,
  createOceanWaterMaterial,
  createOceanWater,
} from './OceanWaterMaterial';
export type {
  OceanWaterOptions,
  LonLatTuple,
  WaterPositionsInput,
  WaterRectangleInput,
  OceanWaterStyleOptions,
  CreateOceanWaterParams,
  CreateOceanWaterMaterialParams,
  OceanWaterMaterialInstance,
  OceanWaterInstance,
} from './OceanWaterMaterial';

export {
  SNOW_WEATHER_MATERIAL_TYPE,
  DEFAULT_SNOW_WEATHER_OPTIONS,
  SNOW_WEATHER_PRESETS,
  registerSnowWeatherMaterial,
  createSnowWeatherMaterial,
  SnowWeatherController,
  createSnowWeather,
  createSnowMaterial,
} from './SnowWeatherMaterial';
export type {
  SnowWeatherPresetKey,
  SnowWeatherOptions,
  CreateSnowWeatherParams,
  SnowWeatherInstance,
  SnowMaterialInstance,
} from './SnowWeatherMaterial';

export {
  FIREWORKS_MATERIAL_TYPE,
  DEFAULT_FIREWORKS_OPTIONS,
  FIREWORKS_PRESETS,
  registerFireworksMaterial,
  FireworksController,
  createFireworksMaterial,
  createFireworks,
} from './FireworksMaterial';
export type {
  FireworksPresetKey,
  FireworksPositionInput,
  FireworksOptions,
  CreateFireworksMaterialParams,
  FireworksMaterialInstance,
  CreateFireworksParams,
  FireworksInstance,
} from './FireworksMaterial';
