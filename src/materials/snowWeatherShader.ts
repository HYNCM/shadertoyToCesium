/**
 * 基于 Shadertoy 4lfcz4 ("Snow is falling" by tholzer) 移植的 Cesium 环境天气着色器
 * 包含：
 * 1. 核心算法段 SNOW_CORE_GLSL（2D Simplex Noise、5 层 FBM 与 66 层视差飘雪算法）
 * 2. 全屏 Cesium PostProcessStage 片元着色器（结合真实 3D 深度寒雾与视差降雪）
 * 3. 标准 Cesium Fabric Material 着色器（用于挂接在任意 Primitive / 天气穹顶上复用）
 */

const SNOW_CORE_GLSL = /* glsl */ `
#define MAX_SNOW_LAYERS 66
#define mod289(x) mod(x, 289.0)

vec3 permute(vec3 x) {
  return mod289(((x * 34.0) + 1.0) * x);
}

// 2D Simplex 噪声（移植自 4lfcz4）
float snoise(vec2 v) {
  const vec4 C = vec4(
    0.211324865405187,
    0.366025403784439,
    -0.577350269189626,
    0.024390243902439
  );
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);

  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;

  i = mod289(i);
  vec3 p = permute(
    permute(i.y + vec3(0.0, i1.y, 1.0)) +
    i.x + vec3(0.0, i1.x, 1.0)
  );

  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;

  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;

  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);

  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;

  return 130.0 * dot(m, g);
}

// 5 层分形布朗运动噪声（移植自 4lfcz4，用于寒雾与风雪纹理）
float fbm(vec2 p) {
  float f = 0.0;
  float w = 0.5;
  for (int i = 0; i < 5; i++) {
    f += w * snoise(p);
    p *= 2.0;
    w *= 0.5;
  }
  return f;
}

// 多层视差雪花计算（忠实还原 4lfcz4 的 snowing 算法并增加动态参数与零除保护）
float snowing(
  vec2 uv,
  float time,
  float layers,
  float depthSpread,
  float windWidth,
  float fallSpeed,
  float flakeScale,
  vec2 cameraOffset
) {
  const mat3 p = mat3(
    13.323122, 23.5112, 21.71123,
    21.1212,   28.7312, 11.9312,
    21.8112,   14.7212, 61.3934
  );

  vec2 baseUv = uv * flakeScale;
  baseUv.x += cameraOffset.x;
  baseUv.y += cameraOffset.y;

  float acc = 0.0;
  float dof = 5.0 * sin(time * 0.1);

  for (int i = 0; i < MAX_SNOW_LAYERS; i++) {
    float fi = float(i);
    if (fi >= layers) {
      break;
    }

    vec2 q = baseUv * (1.0 + fi * depthSpread);
    float w = windWidth * mod(fi * 7.238917, 1.0) - windWidth * 0.1 * sin(time * 2.0 + fi);
    q += vec2(q.y * w, fallSpeed * time / (1.0 + fi * depthSpread * 0.03));

    vec3 n = vec3(floor(q), 31.189 + fi);
    vec3 m = floor(n) * 0.00001 + fract(n);
    // 防止分母接近 0 产生异常白点伪影
    vec3 denom = max(fract(p * m), vec3(0.0001));
    vec3 mp = (31415.9 + m) / denom;
    vec3 r = fract(mp);

    vec2 s = abs(mod(q, 1.0) - 0.5 + 0.9 * r.xy - 0.45);
    s += 0.01 * abs(2.0 * fract(10.0 * q.yx) - 1.0);
    float d = 0.6 * max(s.x - s.y, s.x + s.y) + max(s.x, s.y) - 0.01;
    float edge = 0.05 + 0.05 * min(0.5 * abs(fi - 5.0 - dof), 1.0);
    acc += smoothstep(edge, -edge, d) * (r.x / (1.0 + 0.02 * fi * depthSpread));
  }

  return acc;
}
`;

/** Cesium 全屏环境降雪天气 PostProcessStage 片元着色器 */
export const SNOW_WEATHER_POST_PROCESS_FS = /* glsl */ `
uniform sampler2D colorTexture;
uniform sampler2D depthTexture;

uniform float u_time;
uniform float u_layers;
uniform float u_depthSpread;
uniform float u_windWidth;
uniform float u_fallSpeed;
uniform float u_flakeScale;
uniform float u_snowIntensity;
uniform float u_fogStrength;
uniform float u_fogDensity;
uniform float u_coldTint;
uniform float u_altitudeFade;
uniform vec2 u_cameraOffset;
uniform vec4 u_snowColor;
uniform vec4 u_fogColor;

in vec2 v_textureCoordinates;

${SNOW_CORE_GLSL}

void main(void) {
  vec4 sceneColor = texture(colorTexture, v_textureCoordinates);
  if (u_altitudeFade <= 0.001) {
    out_FragColor = sceneColor;
    return;
  }

  // 与原版 fragCoord.xy / iResolution.y 等效的长宽比校正 UV
  float aspect = czm_viewport.z / max(czm_viewport.w, 1.0);
  vec2 uv = vec2(v_textureCoordinates.x * aspect, v_textureCoordinates.y);

  // 读取 3D 场景深度，计算真实距离指数寒雾与地平线雾气
  float rawDepth = texture(depthTexture, v_textureCoordinates).r;
  float baseFog = 0.0;
  if (rawDepth < 0.99999) {
    vec4 eyePos = czm_windowToEyeCoordinates(gl_FragCoord.xy, rawDepth);
    float eyeDist = length(eyePos.xyz);
    baseFog = 1.0 - exp(-eyeDist * u_fogDensity);
  } else {
    // 天空像素按地平线高度平滑混合冬日灰蓝雾气
    baseFog = (1.0 - smoothstep(0.12, 0.85, v_textureCoordinates.y)) * 0.65;
  }

  // 结合原版 FBM 噪声叠加飘动的寒雾纹理层次
  float fogNoise = clamp(fbm(uv * 1.4 + vec2(u_time * 0.03, -u_time * 0.015)) * 0.5 + 0.5, 0.0, 1.0);
  float fogFactor = clamp(baseFog * (0.72 + 0.48 * fogNoise) * u_fogStrength * u_altitudeFade, 0.0, 0.88);

  // 冬日冷色调氛围调整（还原原版 vec3(0.9, 1.0, 1.1) 冷白倾向）
  vec3 coldScene = sceneColor.rgb * mix(vec3(1.0), vec3(0.88, 0.96, 1.08), u_coldTint * u_altitudeFade);
  vec3 withFog = mix(coldScene, u_fogColor.rgb, fogFactor);

  // 计算 66 层视差降雪并做柔和压缩，防止暴风雪叠加过曝
  float snowOut = snowing(
    uv,
    u_time,
    u_layers,
    u_depthSpread,
    u_windWidth,
    u_fallSpeed,
    u_flakeScale,
    u_cameraOffset
  );
  float snowCompressed = 1.0 - exp(-snowOut * u_snowIntensity * u_altitudeFade * 0.85);
  vec3 finalColor = clamp(withFog + snowCompressed * u_snowColor.rgb, 0.0, 1.0);

  out_FragColor = vec4(finalColor, sceneColor.a);
}
`;

/** 标准 Cesium Fabric 材质源码（可挂接于 Primitive / 天气幕布 / 穹顶复用） */
export const SNOW_WEATHER_FABRIC_SOURCE = /* glsl */ `
uniform float u_time;
uniform float u_layers;
uniform float u_depthSpread;
uniform float u_windWidth;
uniform float u_fallSpeed;
uniform float u_flakeScale;
uniform float u_snowIntensity;
uniform float u_fogStrength;
uniform vec2 u_cameraOffset;
uniform vec4 u_snowColor;
uniform vec4 u_fogColor;

${SNOW_CORE_GLSL}

czm_material czm_getMaterial(czm_materialInput materialInput) {
  czm_material material = czm_getDefaultMaterial(materialInput);
  vec2 uv = materialInput.st;

  float snowOut = snowing(
    uv,
    u_time,
    u_layers,
    u_depthSpread,
    u_windWidth,
    u_fallSpeed,
    u_flakeScale,
    u_cameraOffset
  );
  float fogNoise = clamp(fbm(uv * 2.0 + vec2(u_time * 0.04, -u_time * 0.02)) * 0.5 + 0.5, 0.0, 1.0);
  float fogAlpha = fogNoise * u_fogStrength * 0.35;
  float snowAlpha = clamp(1.0 - exp(-snowOut * u_snowIntensity * 0.9), 0.0, 1.0);

  vec3 color = mix(u_fogColor.rgb, u_snowColor.rgb, snowAlpha);
  material.emission = color;
  material.diffuse = vec3(0.0);
  material.specular = 0.0;
  material.alpha = clamp(fogAlpha + snowAlpha, 0.0, 1.0);

  return material;
}
`;
