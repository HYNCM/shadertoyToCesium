/**
 * 基于 Shadertoy wttfzN ("fireworks with fake physics" by stduhpf) 移植的 Cesium 3D 烟花着色器
 * 特性：
 * 1. 保留原版抛物线升空、重力下坠、二次脉冲爆炸膨胀与末期粒子闪烁物理近似；
 * 2. 可选开启原版水波折射倒影；
 * 3. 使用纯数学片元抖动替代 iChannel0 噪声贴图去色带，无需任何外部纹理；
 * 4. 自发光反预乘 + 四周边缘羽化透明通道，在 Cesium 3D 场景中无矩形黑框。
 */
export const FIREWORKS_SHADER_SOURCE = /* glsl */ `
uniform float u_time;
uniform float u_numRockets;
uniform float u_particlesMin;
uniform float u_particlesMax;
uniform float u_speed;
uniform float u_duration;
uniform float u_gravity;
uniform float u_explosionScale;
uniform float u_brightness;
uniform float u_opacity;
uniform float u_seed;
uniform float u_aspect;
uniform float u_waterReflection;

const int MAX_PARTICLES_LOOP = 200;
const int MAX_ROCKETS_LOOP = 8;

// 2D 伪随机哈希（移植自 wttfzN）
vec2 hash21(float p) {
  vec3 p3 = fract(vec3(p) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

// 3D 伪随机色相哈希（移植自 wttfzN）
vec3 hash31(float p) {
  vec3 p2 = fract(p * vec3(5.3983, 5.4427, 6.9371));
  p2 += dot(p2.zxy, p2.xyz + vec3(21.5351, 14.3137, 15.3219));
  return fract(vec3(
    p2.x * p2.y * 95.4337,
    p2.y * p2.z * 97.597,
    p2.z * p2.x * 93.8365
  ));
}

// 极坐标随机喷射方向（移植自 wttfzN）
vec2 dir(float id) {
  vec2 h = hash21(id);
  h.y *= 2.0 * acos(-1.0);
  return h.x * vec2(cos(h.y), sin(h.y));
}

// 单次爆炸粒子团计算（移植自 wttfzN，增加安全分母保护与动态缩放）
float bang(vec2 uv, float t, float id) {
  float o = 0.0;
  if (t <= 0.0) {
    return 0.04 / max(dot(uv, uv), 0.002);
  }

  float s = (sqrt(t) + t * exp2(-t / 0.125) * 0.8) * 10.0 * u_explosionScale;
  float brightness = sqrt(max(1.0 - t, 0.0)) * 0.015 * (step(0.0001, t) * 0.9 + 0.1);
  float blinkI = exp2(-t / 0.125);
  float particles = u_particlesMin + (u_particlesMax - u_particlesMin) * fract(cos(id) * 45241.45);

  for (int i = 0; i < MAX_PARTICLES_LOOP; i++) {
    float fi = float(i);
    if (fi >= particles) {
      break;
    }

    vec2 d = dir(fi + 0.012 * id);
    vec2 p = d * s;

    vec2 h = hash21(5.33345 * fi + 0.015 * id);
    float blink = mix(cos((t + h.x) * 10.0 * (2.0 + h.y) + h.x * h.y * 10.0) * 0.3 + 0.7, 1.0, blinkI);

    vec2 diff = uv - p;
    o += blink * brightness / max(dot(diff, diff), 0.0015);
  }
  return o;
}

// 单发烟花发射升空与爆炸轨迹（移植自 wttfzN）
float firework(vec2 uv, float t, float id) {
  if (id < 1.0) {
    return 0.0;
  }
  const float ExT = 0.25;
  vec2 h = hash21(id * 5.645) * 2.0 - 1.0;
  vec2 offset = vec2(h.x * 0.1, 0.0);
  h.y = h.y * 0.95;
  h.y *= abs(h.y);
  vec2 di = vec2(h.y, sqrt(max(1.0 - h.y * h.y, 0.0)));
  float thrust = sqrt(min(t, ExT) / ExT) * 25.0;
  vec2 p = offset + u_duration * (di * thrust + vec2(0.0, -u_gravity) * t) * t;

  return sqrt(max(1.0 - t, 0.0)) * bang(uv - p, max(0.0, (t - ExT) / (1.0 - ExT)), id);
}

// 片元级 Interleaved Gradient Noise，替代原版 iChannel0 纹理抖动去色带
float interleavedGradientNoise(vec2 fragCoord) {
  vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
  return fract(magic.z * fract(dot(fragCoord, magic.xy)));
}

czm_material czm_getMaterial(czm_materialInput materialInput) {
  czm_material material = czm_getDefaultMaterial(materialInput);
  vec2 st = materialInput.st;

  // 根据面片宽高比保持正圆球形绽放，并留出顶部/两侧足够裕量避免裁切
  float aspectScale = u_aspect / 1.6;
  vec2 uv = vec2((st.x - 0.5) * 80.0 * aspectScale, st.y * 52.0 - 1.5);

  float time = 0.75 * u_time * u_speed;
  float t = time / max(u_duration, 0.2);
  float reflFactor = 1.0;

  // 可选原版 wttfzN 水波倒影模式
  if (u_waterReflection >= 0.5) {
    uv = vec2((st.x - 0.5) * 76.0 * aspectScale, st.y * 62.0 - 16.0);
    if (uv.y < 0.0) {
      const float h0 = 5.0;
      const float dcam = 1000.5;
      float y = uv.y - h0;
      float z = dcam * h0 / y;
      float x = uv.x * z / dcam;

      uv += vec2(
        sin((x * 1.5 + z * 0.75) * 0.0005 - t * 1.5),
        cos((z * 2.0 - x * 0.5) * 0.0005 - t * 2.69)
      ) * (
        sin(x * 0.07 + z * 0.09 + sin(x * 0.2 - t) - t * 15.0) +
        cos(z * 0.1 - x * (0.08 + 0.001 * sin(x * 0.01 - t)) - t * 16.0) * 0.7 +
        cos(z * 0.01 + x * 0.004 - t * 10.0) * 1.7
      ) * 0.15 * dcam / z;

      float ndv = -uv.y / sqrt(dcam * dcam + uv.y * uv.y);
      reflFactor = mix(0.95, 0.58, pow(1.0 - ndv, 5.0));
      uv.y = -uv.y;
    }
  }

  vec3 col = vec3(0.0);
  float numRockets = clamp(u_numRockets, 1.0, float(MAX_ROCKETS_LOOP));

  for (int i = 0; i < MAX_ROCKETS_LOOP; i++) {
    float fi = float(i);
    if (fi >= numRockets) {
      break;
    }

    float T = 1.0 + t + fi / numRockets;
    float id = floor(T) - fi / numRockets + u_seed * 13.71;

    vec3 color = hash31(id * 0.75645);
    color /= max(color.r, max(color.g, max(color.b, 0.001)));

    col += firework(uv, fract(T), id) * color;
  }

  // 扣除多粒子反平方长尾叠加产生的全局微弱底噪，彻底避免高密度下出现矩形灰雾底衬
  vec3 rawCol = max(reflFactor * col * u_brightness - vec3(0.065), 0.0);
  vec3 mapped = 1.0 - exp(-rawCol);
  vec3 gammaCol = pow(clamp(mapped, 0.0, 1.0), vec3(1.0 / 2.2));
  float dither = (interleavedGradientNoise(gl_FragCoord.xy) - 0.5) / 255.0;
  gammaCol = clamp(gammaCol + dither, 0.0, 1.0);

  // 矩形四边宽范围平滑羽化，消除公告牌边缘轮廓
  float edgeX = smoothstep(0.0, 0.14, st.x) * smoothstep(1.0, 0.86, st.x);
  float edgeY = smoothstep(0.0, 0.10, st.y) * smoothstep(1.0, 0.84, st.y);
  float edgeFade = edgeX * edgeY;

  gammaCol *= edgeFade;
  float lum = max(gammaCol.r, max(gammaCol.g, gammaCol.b));
  float alpha = clamp(smoothstep(0.035, 0.42, lum) * u_opacity, 0.0, 1.0);

  material.diffuse = vec3(0.0);
  material.emission = gammaCol;
  material.specular = 0.0;
  material.alpha = alpha;

  return material;
}
`;
