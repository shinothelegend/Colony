// Glass controls over the forest. The forest canvas is uploaded as a texture each frame and drawn
// full screen; inside each control's capsule the lens shader bends it through a bevelled lip with
// chromatic separation, frosts or smokes the flat face, and (when it rains) runs water over it.
// The button labels stay in the DOM above this canvas, sharp and focusable.

import lens from "./lens.glsl?raw";
import water from "./water.glsl?raw";

const VERT = `
attribute vec2 pos;
varying vec2 vUv;
void main() { vUv = pos * 0.5 + 0.5; gl_Position = vec4(pos, 0.0, 1.0); }
`;

const FRAG = `
#extension GL_OES_standard_derivatives : enable
precision highp float;
varying vec2 vUv;
uniform sampler2D sceneTex;
uniform float clock;
uniform vec4 seasonMix;
uniform vec4 glassAlpha;
${lens}
${water}
vec3 sceneAt(vec2 q) { return texture2D(sceneTex, clamp(q, 0.0, 1.0)).rgb; }
void main() {
  vec2 uv = vUv;
  float face, rim;
  vec2 reflection, light;
  vec2 q = glassRay(uv, vec4(0.), 0., face, rim, reflection, light);
  vec2 d = (q - uv) * .045;
  vec3 rgb = vec3(sceneAt(q + d).r, sceneAt(q).g, sceneAt(q - d).b);
  if (abs(face) > 0.001) {
    // Frost: a small blur on the flat face, so the label in front of it reads cleanly.
    vec2 px = 1.0 / glassViewport;
    vec3 acc = vec3(0.);
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.785398;
      acc += sceneAt(q + vec2(cos(a), sin(a)) * px * 5.0);
    }
    rgb = mix(rgb, acc / 8.0, abs(face));
  }
  rgb = mix(rgb, sceneAt(reflection), rim);
  rgb = mix(rgb, vec3(0.93, 0.98, 0.90), max(face, 0.) * 0.38);
  rgb = mix(rgb, vec3(0.04, 0.16, 0.10), max(-face, 0.) * 0.62);
  rgb = rgb * (1.0 - light.y) + light.x;
  glassShower(uv * glassViewport, rgb);
  // Controls fade out as the page scrolls; blend the glass back into the plain forest.
  vec2 pp = uv * glassViewport;
  float A = 1.0;
  for (int i = 0; i < 4; i++) {
    vec4 b = glassRects[i];
    if (b.w > 0.5 && all(lessThanEqual(abs(pp - b.xy), b.zw + vec2(16.0, 90.0)))) A = glassAlpha[i];
  }
  gl_FragColor = vec4(mix(sceneAt(uv), rgb, A), 1.0);
}
`;

export type GlassRect = { x: number; y: number; w: number; h: number }; // CSS px, top-left origin

export class Glass {
  private gl: WebGLRenderingContext;
  private prog: WebGLProgram;
  private tex: WebGLTexture;
  private u: Record<string, WebGLUniformLocation | null> = {};
  contact = [0, 0, 0, 0];

  static create(canvas: HTMLCanvasElement): Glass | null {
    try {
      const gl = canvas.getContext("webgl", { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false });
      if (!gl || !gl.getExtension("OES_standard_derivatives")) return null;
      return new Glass(gl);
    } catch {
      return null;
    }
  }

  private constructor(gl: WebGLRenderingContext) {
    this.gl = gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
    this.prog = p;
    gl.useProgram(p);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, "pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    for (const n of ["glassAlpha", "sceneTex", "clock", "seasonMix", "glassRects", "glassContact", "glassViewport", "pickerRect", "pickerTiles", "pickerReveal"]) {
      this.u[n] = gl.getUniformLocation(p, n);
    }
    gl.uniform1i(this.u.sceneTex, 0);
    // The optional picker panel from the shader is not used here.
    gl.uniform4f(this.u.pickerRect, 0, 0, 0, 0);
    gl.uniform4fv(this.u.pickerTiles, new Float32Array(32));
    gl.uniform1f(this.u.pickerReveal, 1);
  }

  render(scene: HTMLCanvasElement, W: number, H: number, rects: GlassRect[], clock: number, rain: number, alpha = [1, 1, 1, 1]) {
    const gl = this.gl;
    const cw = gl.canvas.width, ch = gl.canvas.height;
    gl.viewport(0, 0, cw, ch);
    gl.useProgram(this.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, scene);
    const r = new Float32Array(16);
    rects.slice(0, 4).forEach((q, i) => {
      r.set([q.x + q.w / 2, H - (q.y + q.h / 2), q.w / 2, q.h / 2], i * 4);
    });
    gl.uniform4fv(this.u.glassRects, r);
    gl.uniform4f(this.u.glassContact, this.contact[0], this.contact[1], this.contact[2], this.contact[3]);
    gl.uniform2f(this.u.glassViewport, W, H);
    gl.uniform4f(this.u.glassAlpha, alpha[0] ?? 1, alpha[1] ?? 1, alpha[2] ?? 1, alpha[3] ?? 1);
    gl.uniform1f(this.u.clock, clock);
    gl.uniform4f(this.u.seasonMix, rain, 0, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
