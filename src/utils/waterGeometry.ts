import * as Cesium from 'cesium';
import {
  createOceanWater,
  OceanWaterInstance,
  OceanWaterStyleOptions,
  WaterPositionsInput,
} from '../materials';

/** 大面积水域预设描述 */
export interface WaterRegionPreset {
  id: string;
  name: string;
  description: string;
  /** 经纬度平面坐标数组 [lon1, lat1, lon2, lat2, ...] */
  degreesArray: number[];
  /** 水面海拔高度（米） */
  height?: number;
  /** 默认近景观察视角 */
  defaultView: {
    lon: number;
    lat: number;
    height: number;
    headingDeg: number;
    pitchDeg: number;
  };
}

/**
 * 预设 1：舟山外海—东海开阔大海域（约 85km × 85km，约 7,200 平方公里）
 * 适合测试超大尺度海洋表面波浪连续性、远景抗锯齿与地球曲率贴合
 */
export const EAST_CHINA_SEA_PRESET: WaterRegionPreset = {
  id: 'east-china-sea',
  name: '东海开阔海域',
  description: '约 85km × 85km 超大面积海洋，展示 MdXyzX 尖锐波峰、太阳耀斑与远景 LOD',
  degreesArray: [
    122.65, 29.70,
    123.55, 29.70,
    123.55, 30.50,
    122.65, 30.50,
  ],
  height: 0.0,
  defaultView: {
    lon: 123.08,
    lat: 30.02,
    height: 180,
    headingDeg: 215,
    pitchDeg: -12,
  },
};

/**
 * 预设 2：太湖全域大面积水域（约 65km × 50km，约 2,300 平方公里）
 * 真实不规则岸线多边形，用于验证大面积不规则水域与底图贴合及半透明过渡
 */
export const TAIHU_LAKE_PRESET: WaterRegionPreset = {
  id: 'taihu-lake',
  name: '太湖大面积水域',
  description: '不规则多边形大湖泊（~2,300 km²），检验米制坐标无拉伸与岸线贴合效果',
  degreesArray: [
    120.06, 31.53,
    120.17, 31.49,
    120.22, 31.41,
    120.30, 31.46,
    120.39, 31.42,
    120.46, 31.32,
    120.53, 31.25,
    120.50, 31.15,
    120.43, 31.07,
    120.38, 30.97,
    120.26, 30.94,
    120.14, 30.93,
    120.02, 30.96,
    119.95, 31.05,
    119.91, 31.18,
    119.93, 31.31,
    119.98, 31.43,
  ],
  height: 0.0,
  defaultView: {
    lon: 120.22,
    lat: 31.18,
    height: 3200,
    headingDeg: 205,
    pitchDeg: -22,
  },
};

/**
 * 兼容封装：直接委托 materials/createOceanWater 创建大面积水域
 */
export function createLargeWaterPrimitive(
  viewer: Cesium.Viewer,
  positions: WaterPositionsInput,
  options?: OceanWaterStyleOptions & {
    height?: number;
    granularityDeg?: number;
  },
): OceanWaterInstance {
  return createOceanWater(viewer, {
    positions,
    ...options,
  });
}
