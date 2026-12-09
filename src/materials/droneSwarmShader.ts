/**
 * 自定义 GPU 粒子无人机蜂群着色器（GL_POINTS + 局部 ENU 米制坐标）
 * 核心原理：
 * 1. 顶点着色器在局部 ENU 米制空间完成起点/终点阵型的三次缓动插值、飞行弧线扰动与悬停微颤；
 * 2. 片元着色器利用 gl_PointCoord 计算径向指数光晕，配合 ADDITIVE_BLEND 叠加夜空灯光效果，无需贴图。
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
  // 三次缓动曲线 (Cubic Ease-In-Out)
  float t = u_t < 0.5
    ? 4.0 * u_t * u_t * u_t
    : 1.0 - pow(-2.0 * u_t + 2.0, 3.0) / 2.0;

  // 起点到终点位置插值 + 飞行途中立体弧线扰动 + 悬停微颤
  vec3 pos = mix(a_posA, a_posB, t);
  float arc = sin(t * 3.14159265) * u_arcHeight * (a_seed - 0.5);
  pos.z += arc + sin(u_time * 3.0 + a_seed * 6.2831853) * u_hoverAmplitude;
  pos.x += cos(u_time * 2.2 + a_seed * 12.56637) * (u_hoverAmplitude * 0.45);

  // 颜色渐变插值与呼吸闪烁因子
  v_color = mix(a_colorA, a_colorB, t);
  v_twinkle = 0.8 + 0.2 * sin(u_time * u_twinkleSpeed + a_seed * 20.0);

  vec4 mvPosition = czm_modelView * vec4(pos, 1.0);
  gl_Position = czm_projection * mvPosition;

  // 近大远小视距缩放，并按屏幕像素比适配高清屏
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
  // 计算片元到粒子中心距离，生成核心亮白 + 外圈指数衰减光晕
  vec2 uv = gl_PointCoord - vec2(0.5);
  float d = length(uv);
  if (d > 0.5) {
    discard;
  }

  // 保留主体原色光晕与高饱和核心，防止纯白中心冲淡金黄/彩光
  float core = exp(-d * d * 26.0);
  float glow = exp(-d * d * 7.5) * 0.72;
  vec3 coreColor = mix(v_color, vec3(1.0), 0.36);
  vec3 finalColor = (v_color * glow + coreColor * core * 0.95) * u_brightness;
  float alpha = clamp((core + glow) * v_twinkle, 0.0, 1.0);

  out_FragColor = vec4(finalColor, alpha);
}
`;
