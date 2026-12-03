// The footfall layer's shaders (WebGL2, GLSL ES 3.00).
//
// Each pavement is a strip of quads extruded in screen space from its centre line, so widths are in
// pixels at every zoom and the joins are mitred. Brightness, width and colour follow the level, which
// the vertex shader blends between two period selections (u_selA, u_selB: weights over the four levels
// a vertex carries) so a period change cross-fades with no buffer upload. Beads of light travel along
// each line, computed in the fragment shader from one time uniform.

export const VERT = /* glsl */ `#version 300 es
precision highp float;

uniform mat4 u_matrix;      // tile units -> clip
uniform float u_upp;        // tile units per CSS pixel
uniform float u_zoom;
uniform vec4 u_selA;        // period weights over (all, lunch, eve, weekend)
uniform vec4 u_selB;
uniform float u_mix;
uniform float u_stops[6];   // log2 level at the middle of each class
uniform vec3 u_light[6];
uniform float u_shine[6];
uniform float u_core[6];
uniform float u_glow[6];
uniform float u_hover;      // line id under the pointer in this tile, or -1
uniform float u_sel;        // line id of the open street card in this tile, or -1
uniform float u_street;     // a street index lit by a tool, or -1
uniform float u_hlOn;       // 1 while a tool lights a set of lines (the rest step back)

layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_norm;
layout(location = 2) in vec3 a_line;   // dist (m), id, street (-1 unnamed)
layout(location = 3) in vec4 a_lv;     // levels x100: all, lunch, eve, weekend
layout(location = 4) in vec4 a_bits;   // conf, flags, side (0|1), unused
layout(location = 5) in float a_hl;    // lit by a tool

out vec3 v_color;
out float v_shine;
out float v_core;
out float v_glow;
out float v_haloAmt;
out float v_half;
out float v_across;
out float v_dist;
out float v_dir;
out float v_seed;
out float v_spacing;
out float v_speed;
out float v_beadLen;
out float v_bead;
out float v_alpha;

void main() {
  float level = mix(dot(a_lv, u_selA), dot(a_lv, u_selB), u_mix) / 100.0;
  float l = log2(max(level, 0.02));
  // position on the class ramp, 0..5, continuous between the middles of the classes
  float f = 0.0;
  if (l >= u_stops[5]) f = 5.0;
  else if (l > u_stops[0]) {
    for (int i = 0; i < 5; i++) {
      if (l < u_stops[i + 1]) { f = float(i) + (l - u_stops[i]) / (u_stops[i + 1] - u_stops[i]); break; }
    }
  }
  int i0 = int(floor(f));
  int i1 = min(i0 + 1, 5);
  float w = f - float(i0);
  vec3 color = mix(u_light[i0], u_light[i1], w);
  float shine = mix(u_shine[i0], u_shine[i1], w);
  float zs = clamp(exp2((u_zoom - 15.0) * 0.5), 0.45, 1.9);
  // exposure: zoomed out, many pavements share a pixel, so each gives less light and less glow
  float ex = clamp(exp2((u_zoom - 15.0) * 0.55), 0.12, 1.0);
  float core = mix(u_core[i0], u_core[i1], w) * zs;
  float glow = mix(u_glow[i0], u_glow[i1], w) * min(zs, 1.0) * mix(0.6, 1.0, ex);

  float conf = a_bits.x;
  float flags = a_bits.y;
  // low confidence: thinner and dimmer, never hidden
  if (conf < 0.5) { core *= 0.72; shine *= 0.62; glow *= 0.6; }
  // off the ground (footbridge, subway, stairs): a little quieter than the street
  float raised = mod(floor(flags / 2.0), 2.0);
  shine *= 1.0 - 0.25 * raised;

  float id = a_line.y;
  float focus = max(max(step(abs(id - u_hover), 0.5), step(abs(id - u_sel), 0.5)),
                    max(step(abs(a_line.z - u_street), 0.5) * step(-0.5, u_street), a_hl));
  float dim = u_hlOn * (1.0 - max(a_hl, step(abs(a_line.z - u_street), 0.5) * step(-0.5, u_street)));
  core = mix(core, core * 1.45 + 0.6, focus);
  glow = mix(glow, glow * 1.4 + 2.0, focus);
  color = mix(color, mix(color, vec3(1.0, 0.97, 0.92), 0.55), focus);
  shine = mix(shine, min(1.0, shine + 0.35), focus);
  shine *= 1.0 - 0.72 * dim;
  glow *= 1.0 - 0.6 * dim;

  float t = f / 5.0;
  v_color = color;
  // zoomed out, each line gives less light, so dense districts glow and quiet ones stay embers
  v_shine = shine * pow(ex, 0.75);
  v_core = core * 0.5;
  v_glow = glow;
  v_haloAmt = 0.3 * ex * ex;
  v_half = core * 0.5 + glow * 2.2 + 1.2;
  v_across = a_bits.z * 2.0 - 1.0;
  v_dist = a_line.x;
  v_dir = mod(id, 2.0) < 0.5 ? 1.0 : -1.0;
  v_seed = fract(sin(id * 0.6180339 + 1.7) * 43758.5453);
  v_spacing = mix(170.0, 46.0, pow(t, 0.8));
  v_speed = mix(9.0, 30.0, t);
  v_beadLen = mix(1.6, 3.0, t);
  v_bead = mix(0.22, 1.0, t) * (1.0 - dim) * (conf < 0.5 ? 0.6 : 1.0);
  v_alpha = mix(0.55, 0.9, t) * ex;

  vec2 tile = a_pos + a_norm * v_across * v_half * u_upp;
  gl_Position = u_matrix * vec4(tile, 0.0, 1.0);
}
`;

export const FRAG = /* glsl */ `#version 300 es
precision highp float;

uniform float u_time;       // seconds
uniform float u_mppA;       // metres per bead pixel at the lower whole zoom
uniform float u_frac;       // fractional zoom: the two bead octaves cross-fade by it
uniform float u_beads;      // 0 under reduced motion
uniform float u_opacity;    // mode fade x overview/detail cross-fade
uniform float u_dpr;
uniform vec2 u_igC;         // ignition centre, device px (GL origin bottom left)
uniform float u_igR;        // ignition front radius, device px (large once lit)
uniform float u_igBand;
uniform float u_igFlash;

in vec3 v_color;
in float v_shine;
in float v_core;
in float v_glow;
in float v_haloAmt;
in float v_half;
in float v_across;
in float v_dist;
in float v_dir;
in float v_seed;
in float v_spacing;
in float v_speed;
in float v_beadLen;
in float v_bead;
in float v_alpha;

out vec4 fragColor;

// one octave of beads: px is the distance along the line in this octave's pixels
float beads(float px, float stretch) {
  float s = px / v_spacing - v_dir * u_time * v_speed / v_spacing + v_seed;
  float x = (fract(s) - 0.5) * v_spacing * stretch;   // screen px from the bead's centre
  float behind = x * v_dir < 0.0 ? 2.6 : 1.0;           // a soft tail behind, a crisp head
  float k = x / (v_beadLen * behind);
  return exp(-k * k);
}

void main() {
  float d = abs(v_across) * v_half;                      // CSS px from the centre line
  float aa = 0.6;
  float core = 1.0 - smoothstep(v_core - aa, v_core + aa, d);
  float g = d / max(v_glow, 0.001);
  float halo = v_glow > 0.01 ? exp(-g * g) * v_haloAmt : 0.0;

  // the core burns close to its colour; the bloom around it is a deeper amber
  // with beads running, the line itself steps down a little so they have light to show above it
  float base = u_beads > 0.5 ? 0.78 : 1.0;
  vec3 col = v_color * core * v_shine * base + v_color * vec3(1.0, 0.72, 0.45) * halo * v_shine;
  float a = core * v_alpha;

  if (u_beads > 0.5 && v_bead > 0.0) {
    float pxA = v_dist / u_mppA;
    float st = exp2(u_frac);
    float b = mix(beads(pxA, st), beads(pxA * 2.0, st * 0.5), u_frac) * v_bead;
    float cw = v_core + 1.1;
    float mask = exp(-(d * d) / (cw * cw));
    col += mix(v_color, vec3(1.0, 0.97, 0.9), 0.75) * b * mask * 1.1;
    a = max(a, b * mask * 0.5);
  }

  // ignition: the network lights up outward from the middle of the view
  float r = length(gl_FragCoord.xy - u_igC);
  float lit = smoothstep(u_igR, u_igR - u_igBand, r);
  float flash = exp(-pow((r - u_igR + u_igBand * 0.35) / (u_igBand * 0.45), 2.0)) * u_igFlash;
  col = col * lit + v_color * (core + halo * 0.8) * flash;
  a *= max(lit, flash * 0.6);

  fragColor = vec4(col, a) * u_opacity;
}
`;
