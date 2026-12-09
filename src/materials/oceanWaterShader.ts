/**
 * 基于 Shadertoy MdXyzX ("Very fast procedural ocean" by afl_ext) 移植的 Cesium 大面积水域 GLSL 着色器
 * 针对大面积水域（几十至上百公里级）做了以下关键改造：
 * 1. 采用 RTE（Relative-To-Eye）双精度减法坐标映射至局部 ENU 米制平面，彻底消除大尺度单精度坐标抖动与 UV 拉伸；
 * 2. 结合像素足迹 (aaPixelSize) 的高频倍频平滑衰减与动态迭代 LOD，避免远景摩尔纹与高空帧率下降；
 * 3. 保留 MdXyzX 核心指数正弦波、水平拖拽尖峰、大气散射反射、太阳高光、菲涅尔与 ACES 色调映射。
 */
export const OCEAN_WATER_SHADER_SOURCE = /* glsl */ `
uniform float u_time;
uniform float u_waveScale;
uniform float u_waveHeight;
uniform float u_waveSpeed;
uniform float u_dragMult;
uniform float u_fresnelScale;
uniform float u_skyReflectIntensity;
uniform float u_sunSpecularIntensity;
uniform float u_exposure;
uniform float u_alpha;
uniform float u_useSceneSun;
uniform vec4 u_deepColor;
uniform vec4 u_shallowColor;
uniform vec3 u_cameraOffsetFromCenter;
uniform vec3 u_eastAxis;
uniform vec3 u_northAxis;
uniform vec3 u_upAxis;
uniform vec3 u_customSunDirTS;

const int MAX_WAVE_OCTAVES = 28;

// 兼容 GLSL 100/300 的 3x3 矩阵转置辅助函数
mat3 transposeMat3(mat3 m) {
  return mat3(
    m[0][0], m[1][0], m[2][0],
    m[0][1], m[1][1], m[2][1],
    m[0][2], m[1][2], m[2][2]
  );
}

// 计算单层波浪高度与导数（移植自 MdXyzX）
vec2 wavedx(vec2 position, vec2 direction, float frequency, float timeshift) {
  float x = dot(direction, position) * frequency + timeshift;
  float wave = exp(sin(x) - 1.0);
  float dx = wave * cos(x);
  return vec2(wave, -dx);
}

// 多倍频波浪叠加（基于像素足迹平滑过滤亚像素高频波，避免硬切跳变）
float getwaves(vec2 position, int maxIterations, float time, float dragMult, float aaPixelSize) {
  float iter = 0.0;
  float frequency = 1.0;
  float timeMultiplier = 2.0;
  float weight = 1.0;
  float sumOfValues = 0.0;
  float sumOfWeights = 0.0;

  for (int i = 0; i < MAX_WAVE_OCTAVES; i++) {
    if (i >= maxIterations) {
      break;
    }

    // 根据像素足迹平滑衰减亚像素高频波，消除远景摩尔纹
    float aaFade = 1.0 - smoothstep(0.18, 0.92, aaPixelSize * frequency);
    if (aaFade < 0.002) {
      break;
    }

    vec2 dir = vec2(sin(iter), cos(iter));
    vec2 res = wavedx(position, dir, frequency, time * timeMultiplier);

    // 沿波浪导数方向进行水平拖拽，形成尖锐波峰与宽阔波谷
    position += dir * res.y * weight * dragMult * aaFade;

    float effectiveWeight = weight * aaFade;
    sumOfValues += res.x * effectiveWeight;
    sumOfWeights += effectiveWeight;

    weight = mix(weight, 0.0, 0.2);
    frequency *= 1.18;
    timeMultiplier *= 1.07;
    iter += 1232.399963;
  }

  return sumOfValues / max(sumOfWeights, 0.0001);
}

// 廉价物理大气散射近似（移植自 MdXyzX，输入为 Y-up 方向向量）
vec3 extra_cheap_atmosphere(vec3 raydir, vec3 sundir) {
  sundir.y = max(sundir.y, -0.07);
  float special_trick = 1.0 / (raydir.y * 1.0 + 0.1);
  float special_trick2 = 1.0 / (sundir.y * 11.0 + 1.0);
  float raysundt = pow(abs(dot(sundir, raydir)), 2.0);
  float sundt = pow(max(0.0, dot(sundir, raydir)), 8.0);
  float mymie = sundt * special_trick * 0.2;
  vec3 suncolor = mix(vec3(1.0), max(vec3(0.0), vec3(1.0) - vec3(5.5, 13.0, 22.4) / 22.4), special_trick2);
  vec3 bluesky = vec3(5.5, 13.0, 22.4) / 22.4 * suncolor;
  vec3 bluesky2 = max(vec3(0.0), bluesky - vec3(5.5, 13.0, 22.4) * 0.002 * (special_trick + -6.0 * sundir.y * sundir.y));
  bluesky2 *= special_trick * (0.24 + raysundt * 0.24);
  return bluesky2 * (1.0 + 1.0 * pow(1.0 - raydir.y, 3.0));
}

// 计算大气背景反射颜色（输入为切空间 Z-up 向量，内部转为 Y-up）
vec3 getAtmosphere(vec3 dirTS, vec3 sunDirTS) {
  vec3 raydir = vec3(dirTS.x, max(dirTS.z, 0.001), dirTS.y);
  vec3 sundir = normalize(vec3(sunDirTS.x, sunDirTS.z, sunDirTS.y));
  return extra_cheap_atmosphere(raydir, sundir) * 0.5;
}

// 计算太阳耀斑与圆盘高光（移植自 MdXyzX）
vec3 getSun(vec3 dirTS, vec3 sunDirTS) {
  float sunCos = max(0.0, dot(dirTS, sunDirTS));
  float sunDisc = pow(sunCos, 720.0) * 210.0;
  float sunHalo = pow(sunCos, 64.0) * 1.6;
  vec3 sunTint = mix(vec3(1.0, 0.72, 0.42), vec3(1.0, 0.96, 0.88), clamp(sunDirTS.z * 2.5, 0.0, 1.0));
  return sunTint * (sunDisc + sunHalo);
}

// ACES Filmic 色调映射（移植自 MdXyzX）
vec3 aces_tonemap(vec3 color) {
  mat3 m1 = mat3(
    0.59719, 0.07600, 0.02840,
    0.35458, 0.90834, 0.13383,
    0.04823, 0.01566, 0.83777
  );
  mat3 m2 = mat3(
    1.60475, -0.10208, -0.00327,
    -0.53108, 1.10813, -0.07276,
    -0.07367, -0.00605, 1.07602
  );
  vec3 v = m1 * color;
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return clamp(m2 * (a / b), 0.0, 1.0);
}

// 通过 3 点有限差分计算切空间波浪法线，并输出中心波浪高度
vec3 computeWaveNormalAndHeight(
  vec2 wavePos,
  float eps,
  int maxIterations,
  float time,
  float dragMult,
  float aaPixelSize,
  float heightScale,
  out float centerHeight
) {
  float h0 = getwaves(wavePos, maxIterations, time, dragMult, aaPixelSize);
  float hx = getwaves(wavePos + vec2(eps, 0.0), maxIterations, time, dragMult, aaPixelSize);
  float hy = getwaves(wavePos + vec2(0.0, eps), maxIterations, time, dragMult, aaPixelSize);

  centerHeight = h0;
  float scale = heightScale / max(eps, 0.001);
  vec3 tangentX = normalize(vec3(1.0, 0.0, (hx - h0) * scale));
  vec3 tangentY = normalize(vec3(0.0, 1.0, (hy - h0) * scale));
  return normalize(cross(tangentX, tangentY));
}

czm_material czm_getMaterial(czm_materialInput materialInput) {
  czm_material material = czm_getDefaultMaterial(materialInput);

  // 1. 计算片元相对于水域参考中心的米制平面坐标（全海域无拉伸、无抖动）
  vec3 fragOffsetFromCamWC = czm_inverseViewRotation * (-materialInput.positionToEyeEC);
  vec3 relPosWC = u_cameraOffsetFromCenter + fragOffsetFromCamWC;
  vec2 worldPosMeters = vec2(dot(relPosWC, u_eastAxis), dot(relPosWC, u_northAxis));
  vec2 wavePos = worldPosMeters * u_waveScale;

  // 2. 依据视角距离计算连续衰减与像素足迹（无硬切分界线）
  float dist = length(materialInput.positionToEyeEC);
  float detailFade = 1.0 - smoothstep(350.0, 7500.0, dist);
  float eps = max(0.04, dist * u_waveScale * 0.00085);
  float aaPixelSize = dist * u_waveScale * 0.00055;
  float animTime = u_time * u_waveSpeed;

  // 3. 计算波浪法线与高度；远距离平滑过渡至平静水面，消除周期条纹与高空开销
  float waveHeightNorm = 0.5;
  vec3 normalTS = vec3(0.0, 0.0, 1.0);
  if (detailFade > 0.005) {
    vec3 waveNormal = computeWaveNormalAndHeight(
      wavePos,
      eps,
      26,
      animTime,
      u_dragMult,
      aaPixelSize,
      u_waveHeight * u_waveScale * 1.4,
      waveHeightNorm
    );
    normalTS = normalize(mix(vec3(0.0, 0.0, 1.0), waveNormal, detailFade));
    waveHeightNorm = mix(0.42, waveHeightNorm, detailFade);
  }

  // 4. 将视线与太阳方向转换至切空间（Z-up）
  mat3 eyeToTangent = transposeMat3(materialInput.tangentToEyeMatrix);
  vec3 viewDirTS = normalize(eyeToTangent * normalize(materialInput.positionToEyeEC));
  viewDirTS.z = max(viewDirTS.z, 0.02);

  vec3 sunDirTS = normalize(u_customSunDirTS);
  if (u_useSceneSun > 0.5) {
    sunDirTS = normalize(eyeToTangent * normalize(czm_sunDirectionEC));
  }

  // 5. 菲涅尔反射 + 大气散射 + 太阳波光 + 水体次表面散射
  float ndotv = clamp(dot(normalTS, viewDirTS), 0.0, 1.0);
  float fresnel = (0.04 + (1.0 - 0.04) * pow(1.0 - ndotv, 5.0)) * u_fresnelScale;
  fresnel = clamp(fresnel, 0.0, 1.0);

  vec3 reflectDirTS = reflect(-viewDirTS, normalTS);
  reflectDirTS.z = abs(reflectDirTS.z);

  vec3 skyReflect = getAtmosphere(reflectDirTS, sunDirTS) * u_skyReflectIntensity;
  vec3 sunReflect = getSun(reflectDirTS, sunDirTS) * u_sunSpecularIntensity;
  vec3 reflection = skyReflect + sunReflect;

  // 浅水次表面散射项：受波峰高度和太阳高度调制
  float sunHeightFactor = 0.25 + 0.75 * clamp(sunDirTS.z + 0.15, 0.0, 1.0);
  vec3 scattering = mix(u_deepColor.rgb, u_shallowColor.rgb, clamp(waveHeightNorm, 0.0, 1.0)) * sunHeightFactor;

  // 波峰处微弱泡沫/浪花提亮（仅在近景生效）
  float crestMask = smoothstep(0.76, 0.96, waveHeightNorm) * (1.0 - smoothstep(800.0, 6000.0, dist));
  vec3 foamColor = vec3(0.85, 0.92, 0.97) * sunHeightFactor * 0.35;

  vec3 hdrColor = mix(scattering, reflection, fresnel) + foamColor * crestMask;

  // 6. ACES 色调映射与显示空间伽马编码
  vec3 tonemapped = aces_tonemap(hdrColor * u_exposure);
  vec3 finalColor = pow(tonemapped, vec3(1.0 / 2.2));

  // 使用 emission 直接输出完整海洋光影，避免 Cesium 默认 Phong 模型二次破坏色调
  material.emission = finalColor;
  material.diffuse = vec3(0.0);
  material.specular = 0.0;
  material.alpha = clamp(mix(u_alpha, 1.0, fresnel * 0.55), 0.0, 1.0);

  return material;
}
`;
