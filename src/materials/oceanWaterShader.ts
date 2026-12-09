/**
 * 基于 Shadertoy MdXyzX ("Very fast procedural ocean" by afl_ext) 移植的 Cesium 大面积水域 GLSL 着色器
 * 性能优化：
 * 1. 单遍解析梯度法线：利用 wavedx 导数直接累加空间梯度，消除 2/3 重复波浪循环；
 * 2. 黄金角矩阵递推方向 (WAVE_ROT)：消除每层循环的 sin/cos 方向计算；
 * 3. RTE 双精度相对坐标 + 像素足迹抗锯齿 + 动态最大倍频数 u_maxOctaves。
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
uniform float u_maxOctaves;
uniform vec4 u_deepColor;
uniform vec4 u_shallowColor;
uniform vec3 u_cameraOffsetFromCenter;
uniform vec3 u_eastAxis;
uniform vec3 u_northAxis;
uniform vec3 u_upAxis;
uniform vec3 u_customSunDirTS;

const int MAX_WAVE_OCTAVES = 20;
// 黄金角 (2.39996323 rad) 2D 旋转矩阵，免去每层 sin/cos 计算
const mat2 WAVE_ROT = mat2(-0.73736888, 0.67549029, -0.67549029, -0.73736888);

// 兼容 GLSL 100/300 的 3x3 矩阵转置辅助函数
mat3 transposeMat3(mat3 m) {
  return mat3(
    m[0][0], m[1][0], m[2][0],
    m[0][1], m[1][1], m[2][1],
    m[0][2], m[1][2], m[2][2]
  );
}

// 计算单层波浪高度与负导数（移植自 MdXyzX）
vec2 wavedx(vec2 position, vec2 direction, float frequency, float timeshift) {
  float x = dot(direction, position) * frequency + timeshift;
  float wave = exp(sin(x) - 1.0);
  float dx = wave * cos(x);
  return vec2(wave, -dx);
}

// 单遍解析计算多倍频波浪高度与切空间法线（性能比 3 点有限差分提升约 3 倍）
vec3 computeOceanWaveAnalytical(
  vec2 position,
  float time,
  float dragMult,
  float aaPixelSize,
  float heightScale,
  int maxOctaves,
  out float centerHeight
) {
  vec2 dir = vec2(0.0, 1.0);
  float frequency = 1.0;
  float timeMultiplier = 2.0;
  float weight = 1.0;
  float sumOfValues = 0.0;
  float sumOfWeights = 0.0;
  vec2 sumGrad = vec2(0.0);

  for (int i = 0; i < MAX_WAVE_OCTAVES; i++) {
    if (i >= maxOctaves) {
      break;
    }

    // 根据像素足迹平滑衰减亚像素高频波，消除远景摩尔纹并提前退出
    float aaFade = 1.0 - smoothstep(0.18, 0.90, aaPixelSize * frequency);
    if (aaFade < 0.004) {
      break;
    }

    vec2 res = wavedx(position, dir, frequency, time * timeMultiplier);
    float effectiveWeight = weight * aaFade;

    // 水平拖拽形成尖锐波峰与宽阔波谷
    position += dir * res.y * effectiveWeight * dragMult;

    sumOfValues += res.x * effectiveWeight;
    sumOfWeights += effectiveWeight;
    // 解析空间梯度：d(wave)/dP = dir * (-res.y * frequency)
    sumGrad += dir * (-res.y * frequency * effectiveWeight);

    weight *= 0.8;
    frequency *= 1.18;
    timeMultiplier *= 1.07;
    dir = WAVE_ROT * dir;
  }

  float invW = 1.0 / max(sumOfWeights, 0.0001);
  centerHeight = sumOfValues * invW;
  vec2 grad = sumGrad * (invW * heightScale);
  return normalize(vec3(-grad.x, -grad.y, 1.0));
}

// 廉价物理大气散射近似（精简死代码与 pow 调用）
vec3 extra_cheap_atmosphere(vec3 raydir, vec3 sundir) {
  sundir.y = max(sundir.y, -0.07);
  float special_trick = 1.0 / (raydir.y + 0.1);
  float special_trick2 = 1.0 / (sundir.y * 11.0 + 1.0);
  float rdot = dot(sundir, raydir);
  float raysundt = rdot * rdot;
  vec3 suncolor = mix(vec3(1.0), max(vec3(0.0), vec3(1.0) - vec3(5.5, 13.0, 22.4) / 22.4), special_trick2);
  vec3 bluesky = (vec3(5.5, 13.0, 22.4) / 22.4) * suncolor;
  vec3 bluesky2 = max(vec3(0.0), bluesky - vec3(5.5, 13.0, 22.4) * 0.002 * (special_trick - 6.0 * sundir.y * sundir.y));
  bluesky2 *= special_trick * (0.24 + raysundt * 0.24);
  float oneMinusY = 1.0 - raydir.y;
  return bluesky2 * (1.0 + oneMinusY * oneMinusY * oneMinusY);
}

// 计算大气背景反射颜色（输入为切空间 Z-up 向量）
vec3 getAtmosphere(vec3 dirTS, vec3 sunDirTS) {
  vec3 raydir = vec3(dirTS.x, max(dirTS.z, 0.001), dirTS.y);
  vec3 sundir = normalize(vec3(sunDirTS.x, sunDirTS.z, sunDirTS.y));
  return extra_cheap_atmosphere(raydir, sundir) * 0.5;
}

// 计算太阳耀斑与圆盘高光
vec3 getSun(vec3 dirTS, vec3 sunDirTS) {
  float sunCos = max(0.0, dot(dirTS, sunDirTS));
  float sunDisc = pow(sunCos, 720.0) * 210.0;
  float c2 = sunCos * sunCos;
  float c4 = c2 * c2;
  float c16 = c4 * c4 * c4 * c4;
  float sunHalo = (c16 * c16 * c16 * c16) * 1.6;
  vec3 sunTint = mix(vec3(1.0, 0.72, 0.42), vec3(1.0, 0.96, 0.88), clamp(sunDirTS.z * 2.5, 0.0, 1.0));
  return sunTint * (sunDisc + sunHalo);
}

// ACES Filmic 色调映射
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

czm_material czm_getMaterial(czm_materialInput materialInput) {
  czm_material material = czm_getDefaultMaterial(materialInput);

  // 1. 计算片元相对于水域参考中心的米制平面坐标
  vec3 fragOffsetFromCamWC = czm_inverseViewRotation * (-materialInput.positionToEyeEC);
  vec3 relPosWC = u_cameraOffsetFromCenter + fragOffsetFromCamWC;
  vec2 worldPosMeters = vec2(dot(relPosWC, u_eastAxis), dot(relPosWC, u_northAxis));
  vec2 wavePos = worldPosMeters * u_waveScale;

  // 2. 依据视角距离计算连续衰减与像素足迹
  float dist = length(materialInput.positionToEyeEC);
  float detailFade = 1.0 - smoothstep(350.0, 7500.0, dist);
  float aaPixelSize = dist * u_waveScale * 0.00055;
  float animTime = u_time * u_waveSpeed;

  // 3. 单遍解析计算法线与波高；远距离完全跳过循环直出平静水面
  float waveHeightNorm = 0.42;
  vec3 normalTS = vec3(0.0, 0.0, 1.0);
  if (detailFade > 0.005) {
    int maxOctaves = int(clamp(u_maxOctaves, 4.0, float(MAX_WAVE_OCTAVES)));
    vec3 waveNormal = computeOceanWaveAnalytical(
      wavePos,
      animTime,
      u_dragMult,
      aaPixelSize,
      u_waveHeight * u_waveScale * 1.65,
      maxOctaves,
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

  // 5. Schlick 菲涅尔反射（乘法替代 pow(5)）+ 大气散射 + 太阳波光
  float ndotv = clamp(dot(normalTS, viewDirTS), 0.0, 1.0);
  float oneMinusNdotV = 1.0 - ndotv;
  float om2 = oneMinusNdotV * oneMinusNdotV;
  float fresnel = (0.04 + 0.96 * (om2 * om2 * oneMinusNdotV)) * u_fresnelScale;
  fresnel = clamp(fresnel, 0.0, 1.0);

  vec3 reflectDirTS = reflect(-viewDirTS, normalTS);
  reflectDirTS.z = abs(reflectDirTS.z);

  vec3 skyReflect = getAtmosphere(reflectDirTS, sunDirTS) * u_skyReflectIntensity;
  vec3 sunReflect = getSun(reflectDirTS, sunDirTS) * u_sunSpecularIntensity;
  vec3 reflection = skyReflect + sunReflect;

  // 浅水次表面散射项
  float sunHeightFactor = 0.25 + 0.75 * clamp(sunDirTS.z + 0.15, 0.0, 1.0);
  vec3 scattering = mix(u_deepColor.rgb, u_shallowColor.rgb, clamp(waveHeightNorm, 0.0, 1.0)) * sunHeightFactor;

  // 近景波峰微弱泡沫提亮
  float crestMask = smoothstep(0.76, 0.96, waveHeightNorm) * (1.0 - smoothstep(800.0, 6000.0, dist));
  vec3 foamColor = vec3(0.85, 0.92, 0.97) * sunHeightFactor * 0.35;

  vec3 hdrColor = mix(scattering, reflection, fresnel) + foamColor * crestMask;

  // 6. ACES 色调映射与伽马编码
  vec3 tonemapped = aces_tonemap(hdrColor * u_exposure);
  vec3 finalColor = pow(tonemapped, vec3(1.0 / 2.2));

  material.emission = finalColor;
  material.diffuse = vec3(0.0);
  material.specular = 0.0;
  material.alpha = clamp(mix(u_alpha, 1.0, fresnel * 0.55), 0.0, 1.0);

  return material;
}
`;
