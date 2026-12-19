/**
 * Winter Fair: an avatar frame as a real relief on a black stage. The picture is drawn as a stack of thin slices cut by
 * a height map (public/pass/<art>-h.webp), so crowns and heads stand out and the metal shines differently as it turns.
 * The player's own photo sits in the hole (plain DOM with the same perspective — Telegram photos can't go into WebGL).
 * Draws only while something moves; a still frame costs nothing.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { LuMinus, LuPlus } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { FRAME_FIT } from '../services/pass/core.ts';
import { Avatar } from './Avatar.tsx';

const SLICES = 60;
const DEPTH = 0.1; // thickness, in frame widths
const EYE = 2.7; // camera distance, in frame widths
const MAX_ZOOM = 2.6;
const VS = `attribute vec2 p;uniform vec3 uR;uniform vec4 uV;uniform float uZ;varying vec2 v;varying float d;
void main(){v=p;vec3 q=vec3(p-.5,uZ);float a=uR.y,b=uR.x;
q=vec3(q.x*cos(a)+q.z*sin(a),q.y,-q.x*sin(a)+q.z*cos(a));q=vec3(q.x,q.y*cos(b)-q.z*sin(b),q.y*sin(b)+q.z*cos(b));
float s=${EYE.toFixed(2)}/(${EYE.toFixed(2)}-q.z);vec2 r=q.xy*s*uV.x+uV.zw;gl_Position=vec4(r.x*uV.y,-r.y*uV.y,0.,1.);}`;
const FS = `precision highp float;varying vec2 v;uniform sampler2D uC,uH;uniform float uL;uniform vec3 uR;
void main(){vec4 c=texture2D(uC,v);if(c.a<.02)discard;float h=texture2D(uH,v).r;
float st=${(1 / (SLICES - 1)).toFixed(4)};float cover=uL<=0.?1.:smoothstep(uL-st,uL,h);if(cover<.01)discard;
vec3 col=c.rgb/c.a;float face=1.-smoothstep(st,.42,h-uL);
float e=1./420.;vec2 g=vec2(texture2D(uH,v+vec2(e,0.)).r-texture2D(uH,v-vec2(e,0.)).r,texture2D(uH,v+vec2(0.,e)).r-texture2D(uH,v-vec2(0.,e)).r);
vec3 n=normalize(vec3(-g*5.5,1.));float a=uR.y,b=uR.x;
n=vec3(n.x*cos(a)+n.z*sin(a),n.y,-n.x*sin(a)+n.z*cos(a));n=vec3(n.x,n.y*cos(b)-n.z*sin(b),n.y*sin(b)+n.z*cos(b));
vec3 l=normalize(vec3(-.45,-.7,.75));float df=max(dot(n,l),0.);float sp=pow(max(dot(n,normalize(l+vec3(0.,0.,1.))),0.),26.);
float lum=dot(col,vec3(.3,.59,.11));
vec3 lit=col*(.52+.72*df)+sp*(.3+.7*lum)*mix(vec3(1.),col,.35)*.75;
vec3 wall=lit*(.3+.3*uL);
float al=c.a*cover;gl_FragColor=vec4(mix(wall,lit,face)*al,al);}`;

const load = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = no;
    im.src = src;
  });
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
type PtrEv = { clientX: number; clientY: number; pointerId: number; currentTarget: EventTarget | null };

export function FairFrame3D({ id, image, children }: { id: string; image: string; children?: ReactNode }) {
  const { t } = useI18n();
  const { me } = useAuth();
  const [tab, setTab] = useState<'3d' | 'me'>('3d');
  const name = me?.username ?? 'DAMEO';
  return (
    <div className="ff3d">
      <div className="seg" role="tablist">
        {([['3d', '3D'], ['me', t('fair.onMe')]] as Array<[typeof tab, string]>).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`seg-btn ${tab === k ? 'seg-on' : ''}`} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      {tab === '3d' ? (
        <Stage key={id} id={id} image={image} name={name} seed={me?.avatar} />
      ) : (
        <div className="ff3d-me">
          <div className="ff3d-prof">
            <Avatar name={name} seed={me?.avatar} size={148} frame={id} />
            <b>{name}</b>
            <span>{t('fair.inProfile')}</span>
          </div>
          <div className="ff3d-row">
            <Avatar name={name} seed={me?.avatar} size={52} frame={id} />
            <b>{name}</b>
            <span>{t('fair.inGame')}</span>
          </div>
          <div className="ff3d-row">
            <i>1</i>
            <Avatar name={name} seed={me?.avatar} size={42} frame={id} />
            <b>{name}</b>
            <span>{t('fair.inRating')}</span>
          </div>
        </div>
      )}
      {children}
    </div>
  );
}

function Stage({ id, image, name, seed }: { id: string; image: string; name: string; seed?: string }) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const photo = useRef<HTMLSpanElement>(null);
  const flat = useRef<HTMLImageElement>(null);
  const view = useRef({ rx: 0, ry: 0, zoom: 1, px: 0, py: 0 });
  const draw = useRef<() => void>(() => undefined);
  const intro = useRef(0);
  const [gl3d, setGl3d] = useState(true);
  const [ready, setReady] = useState(false);
  const [zoom, setZoomState] = useState(1);
  const fit = FRAME_FIT[id] ?? { x: 0.18, y: 0.2, w: 0.64, h: 0.6 };
  const base = image.replace(/\.webp$/, '');

  useEffect(() => {
    const cv = canvas.current;
    const el = box.current;
    if (!cv || !el) return;
    let dead = false;
    let queued = 0;
    let settle = 0;
    let fine = false; // full sharpness only for the resting picture, so turning stays smooth and cool
    const gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
    let render = () => undefined as void;
    const place = () => {
      // the photo (and the flat fallback) follow with the same perspective
      const W = el.clientWidth;
      const f = W * 0.86;
      const v = view.current;
      const base3 = `translate(${v.px}px, ${v.py}px) scale(${v.zoom}) perspective(${EYE * f}px) rotateX(${v.rx}deg) rotateY(${v.ry}deg)`;
      if (photo.current) photo.current.style.transform = `${base3} translateZ(${-DEPTH * 0.15 * f}px) scale(1.2)`;
      if (flat.current) flat.current.style.transform = base3;
    };
    draw.current = () => {
      if (queued) return;
      queued = requestAnimationFrame(() => {
        queued = 0;
        fine = false;
        place();
        render();
        clearTimeout(settle);
        settle = window.setTimeout(() => {
          fine = true;
          render();
        }, 140);
      });
    };
    const done = () => {
      setReady(true);
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm');
      if (still) {
        view.current.ry = -16;
        view.current.rx = 8;
        draw.current();
        return;
      }
      // a short turn to show the depth, then it rests until touched
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / 2600);
        const e = 1 - Math.pow(1 - k, 2);
        view.current.ry = -16 - 26 * Math.sin(e * Math.PI * 1.5) * (1 - k * 0.55) - 2 * k;
        view.current.rx = 8 + 6 * Math.sin(e * Math.PI * 2) * (1 - k);
        draw.current();
        intro.current = k < 1 ? requestAnimationFrame(step) : 0;
      };
      intro.current = requestAnimationFrame(step);
    };
    if (!gl) {
      setGl3d(false);
      done();
      return () => {
        dead = true;
        cancelAnimationFrame(queued);
        cancelAnimationFrame(intro.current);
      };
    }
    void Promise.all([load(`${base}-xl.webp`), load(`${base}-h.webp`)])
      .then(([color, height]) => {
        if (dead) return;
        const sh = (type: number, src: string) => {
          const s = gl.createShader(type)!;
          gl.shaderSource(s, src);
          gl.compileShader(s);
          if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
          return s;
        };
        const pr = gl.createProgram()!;
        gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS));
        gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
        gl.linkProgram(pr);
        gl.useProgram(pr);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(pr, 'p');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        [color, height].forEach((im, i) => {
          gl.activeTexture(gl.TEXTURE0 + i);
          gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, i === 0);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
          for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        });
        const u = (n: string) => gl.getUniformLocation(pr, n);
        const [uR, uV, uZ, uL] = [u('uR'), u('uV'), u('uZ'), u('uL')];
        gl.uniform1i(u('uC'), 0);
        gl.uniform1i(u('uH'), 1);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        render = () => {
          const W = el.clientWidth;
          const px = Math.round(W * Math.min(fine ? 2 : 1.3, window.devicePixelRatio || 1));
          if (cv.width !== px) cv.width = cv.height = px;
          gl.viewport(0, 0, px, px);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          const v = view.current;
          const f = W * 0.86;
          gl.uniform3f(uR, (v.rx * Math.PI) / 180, (v.ry * Math.PI) / 180, 0);
          gl.uniform4f(uV, v.zoom, (2 * f) / W, v.px / f, v.py / f);
          for (let k = 0; k < SLICES; k++) {
            const l = k / (SLICES - 1);
            gl.uniform1f(uZ, (l - 0.5) * DEPTH);
            gl.uniform1f(uL, l);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          }
        };
        done();
      })
      .catch(() => {
        if (dead) return;
        setGl3d(false);
        done();
      });
    const lost = (e: Event) => {
      e.preventDefault();
      if (!dead) setGl3d(false);
    };
    cv.addEventListener('webglcontextlost', lost);
    const onSize = () => draw.current();
    window.addEventListener('resize', onSize);
    return () => {
      dead = true;
      window.removeEventListener('resize', onSize);
      clearTimeout(settle);
      cancelAnimationFrame(queued);
      cancelAnimationFrame(intro.current);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, [base]);
  useEffect(() => draw.current(), [gl3d]);

  /* drag turns it; zoomed in, the drag also slides the picture; two fingers zoom */
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef(0);
  const limit = () => {
    const v = view.current;
    const m = ((v.zoom - 1) * (box.current?.clientWidth ?? 300)) / 2;
    v.px = clamp(v.px, -m, m);
    v.py = clamp(v.py, -m, m);
  };
  const setZoom = (z: number) => {
    const v = view.current;
    const n = clamp(z, 1, MAX_ZOOM);
    v.px *= n / v.zoom;
    v.py *= n / v.zoom;
    v.zoom = n;
    limit();
    setZoomState(n);
    draw.current();
  };
  const stopIntro = () => {
    cancelAnimationFrame(intro.current);
    intro.current = 0;
  };
  const down = (e: PtrEv) => {
    stopIntro();
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pinch.current = 0;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const move = (e: PtrEv) => {
    const f = fingers.current.get(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f.x;
    const dy = e.clientY - f.y;
    f.x = e.clientX;
    f.y = e.clientY;
    const v = view.current;
    if (fingers.current.size >= 2) {
      const [a, b] = [...fingers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current) setZoom((v.zoom * d) / pinch.current);
      pinch.current = d;
      return;
    }
    const k = 0.34 / v.zoom;
    v.ry = clamp(v.ry + dx * k, -38, 38);
    v.rx = clamp(v.rx - dy * k, -30, 30);
    if (v.zoom > 1) {
      v.px += dx;
      v.py += dy;
      limit();
    }
    draw.current();
  };
  const up = (e: PtrEv) => {
    fingers.current.delete(e.pointerId);
    pinch.current = 0;
  };
  const s = 86; // the frame takes 86% of the stage
  const hole: CSSProperties = {
    left: `${7 + fit.x * s}%`,
    top: `${7 + fit.y * s}%`,
    width: `${fit.w * s}%`,
    height: `${fit.h * s}%`,
    transformOrigin: `${((0.5 - fit.x) / fit.w) * 100}% ${((0.5 - fit.y) / fit.h) * 100}%`,
  };
  return (
    <div className={`ff3d-stage ${ready ? 'is-ready' : ''}`} ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} role="img" aria-label={t('fair.drag')}>
      <span className="ff3d-photo" ref={photo} style={hole}>
        <Avatar name={name} seed={seed} size={200} frame={null} />
      </span>
      <canvas ref={canvas} hidden={!gl3d} />
      {!gl3d && <img className="ff3d-flat" ref={flat} src={`${base}-xl.webp`} alt="" draggable={false} />}
      <span className="ff3d-hint">{t('fair.drag')}</span>
      <span className="ff3d-zoom" onPointerDown={(e: { stopPropagation: () => void }) => e.stopPropagation()}>
        <button aria-label={t('fair.zoomOut')} disabled={zoom <= 1} onClick={() => { stopIntro(); setZoom(view.current.zoom - 0.5); }}>
          <LuMinus />
        </button>
        <button aria-label={t('fair.zoomIn')} disabled={zoom >= MAX_ZOOM} onClick={() => { stopIntro(); setZoom(view.current.zoom + 0.5); }}>
          <LuPlus />
        </button>
      </span>
    </div>
  );
}
