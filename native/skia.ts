import type { Surface } from '../map/overview';

/** The parts of React Native Skia in use. The host passes its own Skia, so this package brings no native code. */
export type SkiaApi = any;
/** Typeface for a weight such as 400 or 700, or undefined for the system font. */
export type FontSource = (weight: number) => unknown;

const FILL = 0, STROKE = 1, EVEN_ODD = 1, INTERSECT = 1, CLAMP = 0, NORMAL = 0;
/** Letters outside these ranges may be missing in the system typeface. The paragraph engine then finds a font that has them. */
const PLAIN = /^[\u0000-\u052f\u1e00-\u1fff\u2000-\u206f\u20a0-\u20bf\u2116\u2122\u2190-\u2193\u2212]*$/;
type Gradient = { stops: [number, string][]; addColorStop(at: number, color: string): void; shader(): unknown };

/**
 * Canvas commands on Skia, so that phones show the same map as the browser.
 * Only the commands that NewMap uses exist here. It is not a general canvas.
 */
export function skiaContext(Skia: SkiaApi, fontOf: FontSource = () => undefined) {
  const colors = new Map<string, unknown>(), fonts = new Map<string, { font: any; weight: number; size: number; middle: number }>(), widths = new Map<string, number>();
  const blurs = new Map<number, unknown>(), glyphs = new Map<string, unknown>(), dashes = new Map<string, unknown>();
  const color = (value: string) => { let c = colors.get(value); if (!c) colors.set(value, c = Skia.Color(css(value))); return c; };
  const fill = Skia.Paint(), stroke = Skia.Paint();
  for (const paint of [fill, stroke]) paint.setAntiAlias(true);
  fill.setStyle(FILL); stroke.setStyle(STROKE);
  const maker = Skia.PathBuilder ?? Skia.Path;
  const done = (p: any) => p.build ? p.build() : p;
  const ruled = (path: any, rule?: string) => {
    if (rule !== 'evenodd') return path;
    const p = Skia.PathBuilder ? Skia.PathBuilder.Make().addPath(path) : path.copy();
    p.setFillType(EVEN_ODD);
    return done(p);
  };
  let canvas: any, builder: any, built: any;
  const start = {
    fillStyle: '#000' as any, strokeStyle: '#000' as any, lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', globalAlpha: 1,
    font: '400 12px system-ui', textAlign: 'left', textBaseline: 'alphabetic', shadowColor: 'transparent', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, dash: [] as number[],
  };
  const stack: (typeof start)[] = [];

  function use(paint: any, style: any, alpha: number) {
    if (typeof style === 'string') { paint.setShader(null); paint.setColor(color(style)); if (alpha < 1) paint.setAlphaf(paint.getAlphaf() * alpha); }
    else { paint.setColor(color('#000')); paint.setAlphaf(alpha); paint.setShader(style.shader()); }
    return paint;
  }
  const pen = () => {
    const p = use(stroke, ctx.strokeStyle, ctx.globalAlpha);
    p.setStrokeWidth(ctx.lineWidth); p.setStrokeCap(ctx.lineCap === 'round' ? 1 : 0); p.setStrokeJoin(ctx.lineJoin === 'round' ? 1 : 0);
    let effect: unknown = null;
    if (ctx.dash.length) { const key = ctx.dash.join(); effect = dashes.get(key); if (!effect) dashes.set(key, effect = Skia.PathEffect.MakeDash(ctx.dash, 0)); }
    p.setPathEffect(effect);
    return p;
  };
  function face() {
    let f = fonts.get(ctx.font);
    if (!f) {
      const [, weight, size] = /(\d+)\s+([\d.]+)px/.exec(ctx.font) ?? [], w = Number(weight) || 400, px = Number(size) || 12;
      const font = Skia.Font(fontOf(w) ?? Skia.FontMgr.System().matchFamilyStyle('sans-serif', { weight: w, width: 5, slant: 0 }) ?? undefined, px);
      font.setSubpixel?.(true); font.setLinearMetrics?.(true); font.setHinting?.(0);
      const m = font.getMetrics();
      fonts.set(ctx.font, f = { font, weight: w, size: px, middle: -(m.ascent + m.descent) / 2 });
    }
    return f;
  }
  function paragraph(text: string, paint?: any) {
    const { size, weight } = face(), style = { color: Skia.Color('#000'), fontSize: size, fontFamilies: ['sans-serif'], fontStyle: { weight } };
    const p = Skia.ParagraphBuilder.Make({ maxLines: 1 }).pushStyle(style, paint).addText(text).build();
    p.layout(4000);
    return p;
  }
  function write(text: string, x: number, y: number, paint: any) {
    const f = face(), width = ctx.textAlign === 'left' ? 0 : ctx.measureText(text).width;
    const left = x - (ctx.textAlign === 'center' ? width / 2 : ctx.textAlign === 'right' ? width : 0);
    if (PLAIN.test(text)) canvas.drawText(text, left, y + (ctx.textBaseline === 'middle' ? f.middle : 0), paint, f.font);
    else { const p = paragraph(text, paint); p.paint(canvas, left, y - (ctx.textBaseline === 'middle' ? p.getHeight() / 2 : p.getHeight())); }
  }
  const gradient = (shader: (colors: unknown[], at: number[]) => unknown): Gradient => {
    const stops: [number, string][] = [];
    let made: unknown;
    return { stops, addColorStop(at, value) { stops.push([at, value]); }, shader: () => made ??= shader(stops.map(s => color(s[1])), stops.map(s => s[0])) };
  };

  const ctx = {
    ...start,
    /** Direct following commands to this Skia canvas. */
    target(next: unknown) { canvas = next; Object.assign(ctx, start); stack.length = 0; },
    save() { canvas.save(); const kept = {} as typeof start; for (const key in start) (kept as any)[key] = (ctx as any)[key]; stack.push(kept); },
    restore() { canvas.restore(); Object.assign(ctx, stack.pop()); },
    translate(x: number, y: number) { canvas.translate(x, y); },
    scale(x: number, y: number) { canvas.scale(x, y); },
    rotate(angle: number) { canvas.rotate(angle * 180 / Math.PI, 0, 0); },
    setLineDash(list: number[]) { ctx.dash = list; },
    beginPath() { builder = maker.Make(); built = undefined; },
    moveTo(x: number, y: number) { builder.moveTo(x, y); },
    lineTo(x: number, y: number) { builder.lineTo(x, y); },
    closePath() { builder.close(); },
    /** Whole circles, and the arcs that the map projection draws along its edge. */
    arc(x: number, y: number, r: number, from: number, to: number) {
      if (Math.abs(to - from) >= 6.28) builder.addCircle(x, y, r);
      else builder.arcToOval(Skia.XYWHRect(x - r, y - r, 2 * r, 2 * r), from * 180 / Math.PI, (to - from) * 180 / Math.PI, false);
    },
    roundRect(x: number, y: number, w: number, h: number, r: number) { builder.addRRect(Skia.RRectXY(Skia.XYWHRect(x, y, w, h), r, r)); },
    rect(x: number, y: number, w: number, h: number) { builder.addRect(Skia.XYWHRect(x, y, w, h)); },
    clip() { canvas.clipPath(built ??= done(builder), INTERSECT, true); },
    fill(a?: any, b?: string) {
      const path = ruled(a && typeof a !== 'string' ? a : built ??= done(builder), typeof a === 'string' ? a : b);
      if (ctx.shadowBlur && ctx.shadowColor !== 'transparent') {
        const sigma = ctx.shadowBlur / 2;
        let blur = blurs.get(sigma); if (!blur) blurs.set(sigma, blur = Skia.MaskFilter.MakeBlur(NORMAL, sigma, false));
        const shade = use(fill, ctx.shadowColor, ctx.globalAlpha);
        shade.setMaskFilter(blur); canvas.save(); canvas.translate(ctx.shadowOffsetX, ctx.shadowOffsetY); canvas.drawPath(path, shade); canvas.restore(); shade.setMaskFilter(null);
      }
      canvas.drawPath(path, use(fill, ctx.fillStyle, ctx.globalAlpha));
    },
    stroke() { canvas.drawPath(built ??= done(builder), pen()); },
    clearRect() { /* Every picture starts empty. */ },
    fillRect(x: number, y: number, w: number, h: number) { canvas.drawRect(Skia.XYWHRect(x, y, w, h), use(fill, ctx.fillStyle, ctx.globalAlpha)); },
    measureText(text: string) {
      const key = ctx.font + text;
      let width = widths.get(key);
      if (width === undefined) {
        if (widths.size > 6000) widths.clear();
        const f = face().font;
        widths.set(key, width = PLAIN.test(text) ? f.getTextWidth ? f.getTextWidth(text) : f.measureText(text).width : paragraph(text).getMaxIntrinsicWidth() as number);
      }
      return { width: width! };
    },
    fillText(text: string, x: number, y: number) { write(text, x, y, use(fill, ctx.fillStyle, ctx.globalAlpha)); },
    strokeText(text: string, x: number, y: number) { const p = pen(); p.setPathEffect(null); write(text, x, y, p); },
    createLinearGradient: (x0: number, y0: number, x1: number, y1: number) => gradient((c, at) => Skia.Shader.MakeLinearGradient(Skia.Point(x0, y0), Skia.Point(x1, y1), c, at, CLAMP)),
    createRadialGradient: (x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) =>
      gradient((c, at) => Skia.Shader.MakeTwoPointConicalGradient(Skia.Point(x0, y0), r0, Skia.Point(x1, y1), r1, c, at, CLAMP)),
    drawImage(picture: { image: any }, x: number, y: number, w: number, h: number) {
      const { image } = picture;
      canvas.drawImageRect(image, Skia.XYWHRect(0, 0, image.width(), image.height()), Skia.XYWHRect(x, y, w, h), use(fill, '#000', ctx.globalAlpha));
    },
  };

  let ramp: any;
  const surface: Surface = {
    lean: true,
    glyph(data) { let path = glyphs.get(data); if (!path) glyphs.set(data, path = Skia.Path.MakeFromSVGString(data)); return path as Path2D; },
    heat(_, spots, radius, width, height, list) {
      // Collect the blurred spots, then colour the sum of their opacity in one pass on the GPU.
      ramp ??= Skia.RuntimeEffect.Make(`uniform shader field; uniform half4 c[6];
half4 main(float2 at) { half a = field.eval(at).a; if (a < .004) return half4(0); half t = clamp(a, 0, 1) * 5; half4 q = c[0];
for (int i = 0; i < 5; i++) q = mix(q, c[i + 1], clamp(t - half(i), 0, 1)); return half4(q.rgb, 1) * min(.843, a * 2.2); }`);
      const recorder = Skia.PictureRecorder(), area = Skia.XYWHRect(0, 0, width, height), on = recorder.beginRecording(area), paint = Skia.Paint();
      for (const { x, y, strength } of spots) {
        paint.setShader(Skia.Shader.MakeRadialGradient(Skia.Point(x, y), radius, [Float32Array.of(0, 0, 0, strength), Float32Array.of(0, 0, 0, 0)], null, CLAMP));
        on.drawCircle(x, y, radius, paint);
      }
      const field = recorder.finishRecordingAsPicture().makeShader(3, 3, 1, undefined, area);
      const six = Array.from({ length: 6 }, (_, i) => list[Math.round(i * (list.length - 1) / 5)]).flatMap(c => [...color(c) as Float32Array]);
      const glow = Skia.Paint(); glow.setShader(ramp.makeShaderWithChildren(six, [field]));
      canvas.drawRect(area, glow);
    },
  };
  /** Record one frame as a Skia picture. */
  function picture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
    const recorder = Skia.PictureRecorder();
    ctx.target(recorder.beginRecording(Skia.XYWHRect(0, 0, width, height)));
    draw(ctx as unknown as CanvasRenderingContext2D);
    return recorder.finishRecordingAsPicture();
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, surface, picture };
}
/** #rrggbbaa and rgba() with a bare .35 are valid CSS but not understood everywhere. */
function css(value: string) {
  const hex = /^#([0-9a-f]{6})([0-9a-f]{2})$/i.exec(value);
  if (hex) { const n = parseInt(hex[1], 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${(parseInt(hex[2], 16) / 255).toFixed(3)})`; }
  return value.replace(/([(,\s])\.(\d)/g, '$10.$2');
}
