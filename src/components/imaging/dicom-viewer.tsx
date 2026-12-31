"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { DicomError, frameSamples, parseDicom, type DicomInfo } from "@/lib/imaging/dicom";
import { autoWindow, clampZoom, measureDistance, windowLevelToGrey, type Point } from "@/lib/imaging/render";

export interface ViewerInstance { id: string; url: string; downloadUrl?: string; mimeType: string; frames: number }
type Tool = "windowLevel" | "pan" | "measure";

/**
 * Diagnostic image viewer. Renders the ORIGINAL stored bytes: nothing is re-encoded or saved back. Supports scroll/stack,
 * window-level, zoom, pan, invert and calibrated distance measurement for uncompressed DICOM, and shows non-DICOM images
 * as-is. Compressed DICOM is reported honestly with a link to the original instead of a wrong picture.
 */
export function DicomViewer({ instances, patientBanner, reviewWarning }: { instances: ViewerInstance[]; patientBanner?: string; reviewWarning?: string | null }) {
  const [index, setIndex] = useState(0);
  const safeIndex = Math.min(index, Math.max(0, instances.length - 1));
  const instance = instances[safeIndex];
  if (!instance) return <p className="text-sm text-muted-foreground">This study has no images.</p>;
  // Remounting per image resets window/zoom/measurement state without synchronous setState inside effects.
  return <InstanceView key={instance.id} instance={instance} index={safeIndex} setIndex={setIndex} count={instances.length} patientBanner={patientBanner} reviewWarning={reviewWarning} />;
}

function InstanceView({ instance, index, setIndex, count, patientBanner, reviewWarning }: { instance: ViewerInstance; index: number; setIndex: (fn: number | ((i: number) => number)) => void; count: number; patientBanner?: string; reviewWarning?: string | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [frame, setFrame] = useState(0);
  const [file, setFile] = useState<{ info: DicomInfo; bytes: Uint8Array } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(instance.mimeType === "application/dicom");
  const [win, setWin] = useState<{ center: number; width: number } | null>(null);
  const [invert, setInvert] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [tool, setTool] = useState<Tool>("windowLevel");
  const [measure, setMeasure] = useState<{ a: Point; b: Point | null } | null>(null);
  const drag = useRef<{ x: number; y: number; win: { center: number; width: number } | null; pan: Point } | null>(null);

  const isDicom = instance.mimeType === "application/dicom";

  useEffect(() => {
    if (!isDicom) return;
    const controller = new AbortController();
    fetch(instance.url, { signal: controller.signal })
      .then((r) => { if (!r.ok) throw new Error(`Could not load image (${r.status})`); return r.arrayBuffer(); })
      .then((buf) => {
        const bytes = new Uint8Array(buf);
        const info = parseDicom(bytes);
        setFile({ info, bytes });
        if (info.decodable && info.samplesPerPixel !== 1) setError("Colour DICOM is not supported in the built-in viewer. Download the original.");
        else if (info.decodable) {
          const samples = frameSamples(info, bytes, 0);
          setWin(info.windowCenter != null && info.windowWidth != null ? { center: info.windowCenter, width: info.windowWidth } : autoWindow(samples, info));
        }
      })
      .catch((e) => { if (e.name !== "AbortError") setError(e instanceof DicomError ? e.message : e.message || "Could not read this image"); })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [instance.url, isDicom]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !file || !file.info.decodable || !win || error) return;
    const { info, bytes } = file;
    if (info.samplesPerPixel !== 1) return;
    const samples = frameSamples(info, bytes, frame);
    const grey = windowLevelToGrey(samples, info, win.center, win.width, invert);
    canvas.width = info.columns; canvas.height = info.rows;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const image = ctx.createImageData(info.columns, info.rows);
    for (let i = 0; i < grey.length; i++) { image.data[i * 4] = image.data[i * 4 + 1] = image.data[i * 4 + 2] = grey[i]; image.data[i * 4 + 3] = 255; }
    ctx.putImageData(image, 0, 0);
    if (measure) {
      ctx.strokeStyle = "#facc15"; ctx.fillStyle = "#facc15"; ctx.lineWidth = Math.max(1, info.columns / 400);
      ctx.beginPath(); ctx.arc(measure.a.x, measure.a.y, ctx.lineWidth * 2, 0, 7); ctx.fill();
      if (measure.b) {
        ctx.beginPath(); ctx.moveTo(measure.a.x, measure.a.y); ctx.lineTo(measure.b.x, measure.b.y); ctx.stroke();
        const m = measureDistance(measure.a, measure.b, info.pixelSpacing);
        ctx.font = `${Math.max(12, info.columns / 30)}px sans-serif`;
        ctx.fillText(`${m.value.toFixed(1)} ${m.unit}`, (measure.a.x + measure.b.x) / 2 + 6, (measure.a.y + measure.b.y) / 2 - 6);
      }
    }
  }, [file, win, invert, frame, measure, error]);
  // Drawing only paints the canvas (an external system); it sets no React state.
  useEffect(() => { draw(); }, [draw]);

  const toImagePoint = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * e.currentTarget.width, y: ((e.clientY - rect.top) / rect.height) * e.currentTarget.height };
  };
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    if (tool === "measure") { const p = toImagePoint(e); setMeasure((m) => (!m || m.b ? { a: p, b: null } : { ...m, b: p })); return; }
    drag.current = { x: e.clientX, y: e.clientY, win, pan };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (tool === "pan") setPan({ x: d.pan.x + dx, y: d.pan.y + dy });
    else if (tool === "windowLevel" && d.win) setWin({ width: Math.max(1, d.win.width + dx * 2), center: d.win.center + dy * 2 });
  };
  const onWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey) setZoom((z) => clampZoom(z * (e.deltaY < 0 ? 1.1 : 0.9)));
    else if (file && file.info.frames > 1) setFrame((f) => Math.min(file.info.frames - 1, Math.max(0, f + (e.deltaY > 0 ? 1 : -1))));
    else setIndex((i) => Math.min(count - 1, Math.max(0, i + (e.deltaY > 0 ? 1 : -1))));
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") setIndex((i) => Math.min(count - 1, i + 1));
    if (e.key === "ArrowLeft" || e.key === "ArrowUp") setIndex((i) => Math.max(0, i - 1));
    if (e.key === "+") setZoom((z) => clampZoom(z * 1.2));
    if (e.key === "-") setZoom((z) => clampZoom(z / 1.2));
    if (e.key.toLowerCase() === "i") setInvert((v) => !v);
  };
  const reset = () => { setZoom(1); setPan({ x: 0, y: 0 }); setInvert(false); setMeasure(null); if (file?.info.decodable) { const s = frameSamples(file.info, file.bytes, frame); setWin(file.info.windowCenter != null && file.info.windowWidth != null ? { center: file.info.windowCenter, width: file.info.windowWidth } : autoWindow(s, file.info)); } };
  const label = useMemo(() => (file ? `${file.info.modality} · ${file.info.columns}×${file.info.rows}${file.info.frames > 1 ? ` · frame ${frame + 1}/${file.info.frames}` : ""}` : ""), [file, frame]);

  return (
    <div className="space-y-2" data-testid="dicom-viewer" onKeyDown={onKey} tabIndex={0} aria-label="Image viewer. Arrow keys change image, plus and minus zoom, I inverts.">
      {patientBanner && <p className="text-xs font-medium" data-testid="viewer-patient-banner">{patientBanner}</p>}
      {reviewWarning && <p role="alert" className="rounded-md border border-warning/50 bg-warning/10 p-2 text-xs">{reviewWarning}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {(["windowLevel", "pan", "measure"] as Tool[]).map((t) => (
          <Button key={t} type="button" size="touch" variant={tool === t ? "default" : "outline"} onClick={() => setTool(t)} aria-pressed={tool === t}>
            {t === "windowLevel" ? "Window/Level" : t === "pan" ? "Pan" : "Measure"}
          </Button>
        ))}
        <Button type="button" size="touch" variant="outline" onClick={() => setZoom((z) => clampZoom(z * 1.25))}>Zoom +</Button>
        <Button type="button" size="touch" variant="outline" onClick={() => setZoom((z) => clampZoom(z / 1.25))}>Zoom −</Button>
        <Button type="button" size="touch" variant="outline" onClick={() => setInvert((v) => !v)} aria-pressed={invert}>Invert</Button>
        <Button type="button" size="touch" variant="ghost" onClick={reset}>Reset</Button>
        {instance.downloadUrl && <a className="text-xs underline" href={instance.downloadUrl}>Download original</a>}
        <span className="ml-auto text-xs text-muted-foreground">{count > 1 ? `Image ${index + 1}/${count} · ` : ""}{label}{win ? ` · W ${Math.round(win.width)} L ${Math.round(win.center)}` : ""}</span>
      </div>
      <div className="relative flex h-[60vh] items-center justify-center overflow-hidden rounded-lg border border-border bg-black" onWheel={onWheel}>
        {loading && <p className="text-sm text-white/70">Loading…</p>}
        {error && <p role="alert" className="max-w-md p-4 text-center text-sm text-white">{error}</p>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {!isDicom && !error && <img src={instance.url} alt="Diagnostic image" className="max-h-full max-w-full object-contain" style={{ transform: `translate(${pan.x}px,${pan.y}px) scale(${zoom})` }} />}
        {file && !file.info.decodable && !error && <p role="alert" className="max-w-md p-4 text-center text-sm text-white">This image uses a compressed format ({file.info.transferSyntax}) the built-in viewer cannot display. {instance.downloadUrl ? "Use “Download original” to open it in your PACS viewer." : "Ask the facility for the original file."}</p>}
        {file?.info.decodable && !error && (
          <canvas ref={canvasRef} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => { drag.current = null; }}
            className="max-h-full max-w-full touch-none" style={{ transform: `translate(${pan.x}px,${pan.y}px) scale(${zoom})`, imageRendering: zoom > 2 ? "pixelated" : "auto", cursor: tool === "measure" ? "crosshair" : tool === "pan" ? "grab" : "ns-resize" }} />
        )}
      </div>
      {count > 1 && (
        <input type="range" min={0} max={count - 1} value={index} onChange={(e) => setIndex(Number(e.target.value))} className="w-full" aria-label="Scroll through images" />
      )}
      <p className="text-xs text-muted-foreground">Display only. Window/level, zoom and measurements are not saved to the image; the original file is unchanged. Measurements are calibrated only when the image carries pixel spacing.</p>
    </div>
  );
}
