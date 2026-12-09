// Fond animé « aurore » en WebGL, avec repli CSS.
// - rendu à basse résolution (au plus ~0,5 pixel par pixel d'écran, plafonné) pour viser 60 i/s
// - pause quand l'onglet est masqué
// - légère réaction à la souris, lissée
// - « prefers-reduced-motion » : une seule image fixe
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import type { Preferences } from '../../shared/types';

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `
precision mediump float;
uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;
uniform float u_intensity;
uniform vec3 u_bg;
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0.0; float a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}
void main(){
  vec2 uv = gl_FragCoord.xy / u_res;
  vec2 p = uv; p.x *= u_res.x / u_res.y;
  float t = u_time * 0.035;
  vec2 m = (u_mouse - 0.5) * 0.18;
  vec2 q = vec2(fbm(p * 1.3 + vec2(t, -t * 0.6) + m), fbm(p * 1.3 + vec2(5.2, 1.3) - t * 0.8));
  vec2 r = vec2(fbm(p * 1.7 + q * 1.8 + vec2(1.7, 9.2) + t * 1.2 - m), fbm(p * 1.7 + q * 1.8 + vec2(8.3, 2.8) - t));
  float f = fbm(p * 1.1 + r * 1.6);
  vec3 col = u_bg;
  col = mix(col, u_c1, smoothstep(0.25, 0.85, f));
  col = mix(col, u_c2, smoothstep(0.45, 0.95, r.x) * 0.85);
  col = mix(col, u_c3, smoothstep(0.55, 0.95, q.y * 0.6 + r.y * 0.6) * 0.75);
  // voiles verticaux façon aurore
  float veil = smoothstep(0.0, 1.0, uv.y + 0.15 * sin(p.x * 2.0 + t * 3.0 + q.x * 3.0));
  col = mix(u_bg, col, u_intensity * (0.55 + 0.45 * veil));
  float vig = 1.0 - 0.28 * length(uv - vec2(0.5, 0.55));
  gl_FragColor = vec4(mix(u_bg, col, vig), 1.0);
}`;

const PALETTES = {
  sombre: { bg: [7, 11, 26], c1: [30, 42, 120], c2: [109, 40, 217], c3: [20, 184, 166] },
  clair: { bg: [236, 240, 252], c1: [190, 202, 252], c2: [214, 200, 253], c3: [160, 236, 222] },
};
const norm = (c: number[]) => c.map((x) => x / 255) as [number, number, number];

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
  return s;
}

export function Aurora({ theme, level }: { theme: Preferences['theme']; level: Preferences['background'] }) {
  const reduce = useReducedMotion() ?? false;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    if (level === 'desactivee' || fallback) return;
    const cv = canvas.current;
    if (!cv) return;
    let gl: WebGLRenderingContext | null = null;
    try {
      gl = cv.getContext('webgl', { antialias: false, alpha: false, depth: false, powerPreference: 'low-power' }) as WebGLRenderingContext | null;
    } catch {
      gl = null;
    }
    if (!gl) {
      setFallback(true);
      return;
    }
    let prog: WebGLProgram;
    try {
      prog = gl.createProgram()!;
      gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
    } catch {
      setFallback(true);
      return;
    }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl!.getUniformLocation(prog, n);
    const uRes = u('u_res'), uTime = u('u_time'), uMouse = u('u_mouse'), uInt = u('u_intensity');
    const pal = PALETTES[theme];
    gl.uniform3fv(u('u_bg'), norm(pal.bg));
    gl.uniform3fv(u('u_c1'), norm(pal.c1));
    gl.uniform3fv(u('u_c2'), norm(pal.c2));
    gl.uniform3fv(u('u_c3'), norm(pal.c3));
    const intensity = level === 'discrete' ? 0.45 : theme === 'clair' ? 0.8 : 0.95;
    const speed = level === 'discrete' ? 0.5 : 1;
    gl.uniform1f(uInt, intensity);

    const resize = () => {
      // résolution limitée : 0,5 × la taille CSS, plafonnée à ~960 px de large
      const scale = Math.min(0.5, 960 / Math.max(1, window.innerWidth));
      const w = Math.max(64, Math.floor(window.innerWidth * scale));
      const h = Math.max(64, Math.floor(window.innerHeight * scale));
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
        gl!.viewport(0, 0, w, h);
      }
      gl!.uniform2f(uRes, w, h);
    };
    resize();

    const mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
    const onMove = (e: PointerEvent) => {
      mouse.tx = e.clientX / window.innerWidth;
      mouse.ty = 1 - e.clientY / window.innerHeight;
    };
    const start = performance.now() - 20000; // démarre sur un motif déjà développé
    let raf = 0;
    let running = false;
    const frame = (now: number) => {
      mouse.x += (mouse.tx - mouse.x) * 0.03;
      mouse.y += (mouse.ty - mouse.y) * 0.03;
      gl!.uniform1f(uTime, ((now - start) / 1000) * speed);
      gl!.uniform2f(uMouse, mouse.x, mouse.y);
      gl!.drawArrays(gl!.TRIANGLES, 0, 3);
      if (running) raf = requestAnimationFrame(frame);
    };
    const play = () => {
      if (running || reduce) return;
      running = true;
      raf = requestAnimationFrame(frame);
    };
    const pause = () => {
      running = false;
      cancelAnimationFrame(raf);
    };
    const onVis = () => (document.hidden ? pause() : play());
    const onResize = () => {
      resize();
      if (!running) frame(performance.now());
    };

    if (reduce) frame(start + 20000);
    else {
      window.addEventListener('pointermove', onMove, { passive: true });
      play();
    }
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('resize', onResize);
    const onLost = (e: Event) => {
      e.preventDefault();
      pause();
      setFallback(true);
    };
    cv.addEventListener('webglcontextlost', onLost);
    return () => {
      pause();
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('resize', onResize);
      cv.removeEventListener('webglcontextlost', onLost);
      gl!.deleteProgram(prog);
      gl!.deleteBuffer(buf);
    };
  }, [theme, level, reduce, fallback]);

  const base = theme === 'clair' ? 'rgb(236 240 252)' : 'rgb(7 11 26)';
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" style={{ background: base }}>
      {level !== 'desactivee' && !fallback && (
        <canvas ref={canvas} className="h-full w-full" style={{ imageRendering: 'auto', filter: 'blur(0.5px)' }} />
      )}
      {level !== 'desactivee' && fallback && (
        <div className="aurore-css" style={{ ['--a' as string]: level === 'discrete' ? 0.35 : 0.7 }} />
      )}
      {/* voile qui garantit le contraste du contenu */}
      <div className="absolute inset-0" style={{ background: theme === 'clair' ? 'rgb(255 255 255 / 0.25)' : 'rgb(5 8 20 / 0.25)' }} />
    </div>
  );
}
