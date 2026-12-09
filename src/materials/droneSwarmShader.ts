/**
 * 自定义 GPU 粒子无人机蜂群着色器（GL_POINTS + 局部 ENU 米制坐标）
 * 性能优化：
 * 1. 顶点着色器用乘法替代 pow，减少超越函数开销；
 * 2. 片元着色器用 dot(uv, uv) > 0.25 裁剪圆形，消除每片元 sqrt 开销。
 */

/** 无人机蜂群顶点着色器 */
export const DRONE_SWARM_VS = /* glsl */ `
in vec3 a_posA;
in vec3 a_posB;
in vec3 a_colorA;
in vec3 a_colorB;
in float a_seed;

uniform float u_t;
uniform float u_time;
uniform float u_arcHeight;
uniform float u_hoverAmplitude;
uniform float u_pointScale;
uniform float u_minPointSize;
uniform float u_maxPointSize;
uniform float u_twinkleSpeed;

out vec3 v_color;
out float v_twinkle;

void main() {
  // 三次缓动曲线（纯乘法避免 pow）
  float t;
  if (u_t < 0.5) {
    t = 4.0 * u_t * u_t * u_t;
  } else {
    float k = -2.0 * u_t + 2.0;
    t = 1.0 - 0.5 * k * k * k;
  }

  vec3 pos = mix(a_posA, a_posB, t);
  float arc = sin(t * 3.14159265) * u_arcHeight * (a_seed - 0.5);
  pos.z += arc + sin(u_time * 3.0 + a_seed * 6.2831853) * u_hoverAmplitude;
  pos.x += cos(u_time * 2.2 + a_seed * 12.56637) * (u_hoverAmplitude * 0.45);

  v_color = mix(a_colorA, a_colorB, t);
  v_twinkle = 0.8 + 0.2 * sin(u_time * u_twinkleSpeed + a_seed * 20.0);

  vec4 mvPosition = czm_modelView * vec4(pos, 1.0);
  gl_Position = czm_projection * mvPosition;

  float dist = max(-mvPosition.z, 1.0);
  gl_PointSize = clamp(
    (u_pointScale / dist) * czm_pixelRatio,
    u_minPointSize * czm_pixelRatio,
    u_maxPointSize * czm_pixelRatio
  );
}
`;

/** 无人机蜂群片元着色器 */
export const DRONE_SWARM_FS = /* glsl */ `
uniform float u_brightness;

in vec3 v_color;
in float v_twinkle;

void main() {
  // 直接比较半径平方 d2 > 0.25，免去每片元 sqrt 计算
  vec2 uv = gl_PointCoord - vec2(0.5);
  float d2 = dot(uv, uv);
  if (d2 > 0.25) {
    discard;
  }

  float core = exp(-d2 * 26.0);
  float glow = exp(-d2 * 7.5) * 0.72;
  vec3 coreColor = mix(v_color, vec3(1.0), 0.36);
  vec3 finalColor = (v_color * glow + coreColor * core * 0.95) * u_brightness;
  float alpha = clamp((core + glow) * v_twinkle, 0.0, 1.0);

  out_FragColor = vec4(finalColor, alpha);
}
`;
