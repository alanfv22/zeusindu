'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import {
  ArrowLeft,
  Download,
  Eye,
  ImagePlus,
  Move,
  RotateCw,
  Trash2,
  Type,
  Crosshair,
  X,
} from 'lucide-react'
import {
  COLORS,
  GARMENTS,
  GarmentBase,
  GarmentShading,
  isLight,
  VIEW_H,
  VIEW_W,
  type GarmentId,
  type PrintArea,
  type Side,
} from './garments'

// ============================================
// TIPOS
// ============================================

type LayerBase = {
  id: string
  x: number // centro, en unidades del lienzo
  y: number
  w: number // tamaño base (sin escala)
  h: number
  scale: number
  rotation: number // grados
}

type ImageLayer = LayerBase & { type: 'image'; src: string; name: string }
type TextLayer = LayerBase & { type: 'text'; text: string; color: string; font: FontId }
type Layer = ImageLayer | TextLayer

type FontId = 'display' | 'sans'

type Designs = Record<GarmentId, Record<Side, Layer[]>>

type DragState = {
  mode: 'move' | 'scale' | 'rotate'
  id: string
  start: { x: number; y: number }
  layer: Layer
}

const TEXT_SIZE = 56
const TEXT_COLORS = ['#ffffff', '#000000', '#ff0009', '#ffef12', '#1d4ed8', '#16a34a']
const MAX_FILE_MB = 10

const emptyDesigns = (): Designs => ({
  remera: { frente: [], espalda: [] },
  buzo: { frente: [], espalda: [] },
})

let idCounter = 0
const newId = () => `capa-${Date.now().toString(36)}-${idCounter++}`

// Las fuentes del sitio vienen de next/font: tomamos el nombre real de la
// variable CSS para poder usarlas también en el lienzo de descarga.
function fontFamily(font: FontId) {
  if (typeof window === 'undefined') return 'sans-serif'
  const v = getComputedStyle(document.documentElement)
    .getPropertyValue(font === 'display' ? '--font-bebas-neue' : '--font-dm-sans')
    .trim()
  return v || (font === 'display' ? 'Impact, sans-serif' : 'system-ui, sans-serif')
}

function measureText(text: string, font: FontId) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return { w: text.length * TEXT_SIZE * 0.5, h: TEXT_SIZE }
  ctx.font = `${font === 'display' ? 400 : 700} ${TEXT_SIZE}px ${fontFamily(font)}`
  const w = Math.max(20, ctx.measureText(text || ' ').width)
  return { w, h: TEXT_SIZE * (font === 'display' ? 1.0 : 1.15) }
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

function clampToArea(x: number, y: number, area: PrintArea) {
  return {
    x: clamp(x, area.x, area.x + area.w),
    y: clamp(y, area.y, area.y + area.h),
  }
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new window.Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

// ============================================
// CAPA EN EL LIENZO
// ============================================

function LayerShape({ layer }: { layer: Layer }) {
  if (layer.type === 'image') {
    return (
      <image
        href={layer.src}
        x={-layer.w / 2}
        y={-layer.h / 2}
        width={layer.w}
        height={layer.h}
        preserveAspectRatio="xMidYMid meet"
      />
    )
  }
  return (
    <text
      x={0}
      y={0}
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={TEXT_SIZE}
      fontWeight={layer.font === 'display' ? 400 : 700}
      style={{ fontFamily: layer.font === 'display' ? 'var(--font-bebas-neue)' : 'var(--font-dm-sans)' }}
      fill={layer.color}
    >
      {layer.text}
    </text>
  )
}

function layerTransform(l: Layer) {
  return `translate(${l.x} ${l.y}) rotate(${l.rotation}) scale(${l.scale})`
}

// ============================================
// COMPONENTE PRINCIPAL
// ============================================

export default function Personalizador() {
  const [garment, setGarment] = useState<GarmentId>('remera')
  const [colorId, setColorId] = useState(COLORS[1].id)
  const [side, setSide] = useState<Side>('frente')
  const [designs, setDesigns] = useState<Designs>(emptyDesigns)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [textDraft, setTextDraft] = useState('')
  const [textColor, setTextColor] = useState(TEXT_COLORS[0])
  const [textFont, setTextFont] = useState<FontId>('display')
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const svgRef = useRef<SVGSVGElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const dragRef = useRef<DragState | null>(null)

  const color = COLORS.find((c) => c.id === colorId) ?? COLORS[0]
  const def = GARMENTS[garment]
  const area = def.printAreas[side]
  const layers = designs[garment][side]
  const selected = layers.find((l) => l.id === selectedId) ?? null
  const guide = isLight(color.hex) ? '0,0,0' : '255,239,18'

  // ---------- edición de capas ----------

  const setLayers = useCallback(
    (fn: (prev: Layer[]) => Layer[]) => {
      setDesigns((d) => ({ ...d, [garment]: { ...d[garment], [side]: fn(d[garment][side]) } }))
    },
    [garment, side],
  )

  const updateLayer = useCallback(
    (id: string, patch: Partial<Layer>) => {
      setLayers((prev) => prev.map((l) => (l.id === id ? ({ ...l, ...patch } as Layer) : l)))
    },
    [setLayers],
  )

  const removeLayer = (id: string) => {
    setLayers((prev) => prev.filter((l) => l.id !== id))
    setSelectedId(null)
  }

  // Si cambia la prenda o el lado, se deselecciona
  useEffect(() => {
    setSelectedId(null)
  }, [garment, side])

  // Tecla Suprimir para borrar la capa elegida
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault()
        removeLayer(selectedId)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ---------- subir logo ----------

  const onFile = async (file: File | undefined) => {
    setError(null)
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('El archivo tiene que ser una imagen (PNG, JPG, SVG o WEBP).')
      return
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setError(`La imagen pesa más de ${MAX_FILE_MB} MB.`)
      return
    }
    // La imagen queda solo en el navegador: no se sube a ningún servidor.
    const src = await new Promise<string>((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(r.result as string)
      r.onerror = reject
      r.readAsDataURL(file)
    })
    let natural = { w: 300, h: 300 }
    try {
      const img = await loadImage(src)
      natural = { w: img.naturalWidth || 300, h: img.naturalHeight || 300 }
    } catch {
      setError('No pudimos leer esa imagen. Probá con otro archivo.')
      return
    }
    // Tamaño inicial: que entre en el 60 % de la zona de impresión
    const fit = Math.min((area.w * 0.6) / natural.w, (area.h * 0.6) / natural.h)
    const layer: ImageLayer = {
      id: newId(),
      type: 'image',
      src,
      name: file.name,
      x: area.x + area.w / 2,
      y: area.y + area.h * 0.4,
      w: natural.w * fit,
      h: natural.h * fit,
      scale: 1,
      rotation: 0,
    }
    setLayers((prev) => [...prev, layer])
    setSelectedId(layer.id)
  }

  // ---------- texto ----------

  const addText = () => {
    const text = textDraft.trim()
    if (!text) return
    const { w, h } = measureText(text, textFont)
    const fit = Math.min(1, (area.w * 0.9) / w)
    const layer: TextLayer = {
      id: newId(),
      type: 'text',
      text,
      color: textColor,
      font: textFont,
      x: area.x + area.w / 2,
      y: area.y + area.h * 0.75,
      w,
      h,
      scale: fit,
      rotation: 0,
    }
    setLayers((prev) => [...prev, layer])
    setSelectedId(layer.id)
    setTextDraft('')
  }

  const editSelectedText = (patch: Partial<Pick<TextLayer, 'text' | 'color' | 'font'>>) => {
    if (!selected || selected.type !== 'text') return
    const next = { ...selected, ...patch }
    const { w, h } = measureText(next.text, next.font)
    updateLayer(selected.id, { ...patch, w, h } as Partial<Layer>)
  }

  // Al cambiar de prenda, el diseño viaja a la nueva si esa todavía no tiene
  // nada, acomodado a su zona de impresión.
  const changeGarment = (g: GarmentId) => {
    if (g === garment) return
    setDesigns((d) => {
      const target = { ...d[g] }
      for (const s of ['frente', 'espalda'] as Side[]) {
        if (target[s].length > 0 || d[garment][s].length === 0) continue
        const a = GARMENTS[garment].printAreas[s]
        const b = GARMENTS[g].printAreas[s]
        const k = Math.min(b.w / a.w, b.h / a.h)
        target[s] = d[garment][s].map((l) => ({
          ...l,
          id: newId(),
          x: b.x + ((l.x - a.x) / a.w) * b.w,
          y: b.y + ((l.y - a.y) / a.h) * b.h,
          scale: l.scale * k,
        }))
      }
      return { ...d, [g]: target }
    })
    setGarment(g)
  }

  // Mover con las flechas del teclado
  const nudge = (e: React.KeyboardEvent, l: Layer) => {
    const step = e.shiftKey ? 10 : 2
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }
    const m = moves[e.key]
    if (!m) return
    e.preventDefault()
    updateLayer(l.id, clampToArea(l.x + m[0], l.y + m[1], area))
  }

  // ---------- arrastrar, escalar y rotar ----------

  const toSvgPoint = (e: React.PointerEvent | PointerEvent) => {
    const svg = svgRef.current
    if (!svg) return { x: 0, y: 0 }
    const pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const ctm = svg.getScreenCTM()
    if (!ctm) return { x: 0, y: 0 }
    const p = pt.matrixTransform(ctm.inverse())
    return { x: p.x, y: p.y }
  }

  const startDrag = (e: React.PointerEvent, mode: DragState['mode'], layer: Layer) => {
    e.stopPropagation()
    e.preventDefault()
    setSelectedId(layer.id)
    svgRef.current?.setPointerCapture(e.pointerId)
    dragRef.current = { mode, id: layer.id, start: toSvgPoint(e), layer }
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current
    if (!drag) return
    const p = toSvgPoint(e)
    const l = drag.layer
    if (drag.mode === 'move') {
      const pos = clampToArea(l.x + (p.x - drag.start.x), l.y + (p.y - drag.start.y), area)
      updateLayer(drag.id, pos)
    } else if (drag.mode === 'scale') {
      const d0 = Math.hypot(drag.start.x - l.x, drag.start.y - l.y) || 1
      const d1 = Math.hypot(p.x - l.x, p.y - l.y)
      updateLayer(drag.id, { scale: clamp((l.scale * d1) / d0, 0.1, 5) })
    } else {
      let angle = (Math.atan2(p.y - l.y, p.x - l.x) * 180) / Math.PI + 90
      if (angle > 180) angle -= 360
      // imán a 0°, 90°, -90° y 180°
      for (const snap of [0, 90, -90, 180, -180]) {
        if (Math.abs(angle - snap) < 4) angle = snap
      }
      updateLayer(drag.id, { rotation: Math.round(angle) })
    }
  }

  const endDrag = (e: React.PointerEvent) => {
    if (dragRef.current) {
      svgRef.current?.releasePointerCapture?.(e.pointerId)
      dragRef.current = null
    }
  }

  // ---------- vista previa y descarga ----------

  const renderSide = async (s: Side): Promise<HTMLCanvasElement> => {
    const scale = 2
    const canvas = document.createElement('canvas')
    canvas.width = VIEW_W * scale
    canvas.height = VIEW_H * scale
    const ctx = canvas.getContext('2d')!
    ctx.scale(scale, scale)

    const drawSvg = async (id: string) => {
      const node = document.getElementById(id)
      if (!node) return
      const xml = new XMLSerializer().serializeToString(node)
      const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }))
      try {
        const img = await loadImage(url)
        ctx.drawImage(img, 0, 0, VIEW_W, VIEW_H)
      } finally {
        URL.revokeObjectURL(url)
      }
    }

    await drawSvg(`export-base-${s}`)

    const a = def.printAreas[s]
    ctx.save()
    ctx.beginPath()
    ctx.rect(a.x, a.y, a.w, a.h)
    ctx.clip()
    for (const l of designs[garment][s]) {
      ctx.save()
      ctx.translate(l.x, l.y)
      ctx.rotate((l.rotation * Math.PI) / 180)
      ctx.scale(l.scale, l.scale)
      if (l.type === 'image') {
        const img = await loadImage(l.src)
        ctx.drawImage(img, -l.w / 2, -l.h / 2, l.w, l.h)
      } else {
        ctx.fillStyle = l.color
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.font = `${l.font === 'display' ? 400 : 700} ${TEXT_SIZE}px ${fontFamily(l.font)}`
        ctx.fillText(l.text, 0, 0)
      }
      ctx.restore()
    }
    ctx.restore()

    await drawSvg(`export-shade-${s}`)
    return canvas
  }

  const makePreview = async () => {
    setBusy(true)
    setSelectedId(null)
    try {
      await document.fonts?.ready
      const [front, back] = await Promise.all([renderSide('frente'), renderSide('espalda')])
      const out = document.createElement('canvas')
      const pad = 40
      const head = 90
      const foot = 60
      out.width = (VIEW_W * 2 + pad * 3) * 2
      out.height = (VIEW_H + head + foot) * 2
      const ctx = out.getContext('2d')!
      ctx.scale(2, 2)
      ctx.fillStyle = '#0a0a0a'
      ctx.fillRect(0, 0, out.width, out.height)
      ctx.fillStyle = '#ff0009'
      ctx.fillRect(0, 0, VIEW_W * 2 + pad * 3, 6)
      ctx.font = `400 44px ${fontFamily('display')}`
      ctx.fillStyle = '#ffffff'
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      ctx.fillText(`${def.name.toUpperCase()} · ${color.name.toUpperCase()}`, pad, 50)
      ctx.textAlign = 'right'
      ctx.fillStyle = '#ff0009'
      ctx.fillText('ZEUS INDU', VIEW_W * 2 + pad * 2, 50)
      ctx.fillStyle = '#2f2f35'
      ctx.fillRect(pad, head, VIEW_W, VIEW_H)
      ctx.fillRect(pad * 2 + VIEW_W, head, VIEW_W, VIEW_H)
      ctx.drawImage(front, pad, head, VIEW_W, VIEW_H)
      ctx.drawImage(back, pad * 2 + VIEW_W, head, VIEW_W, VIEW_H)
      ctx.font = `500 18px ${fontFamily('sans')}`
      ctx.fillStyle = '#a1a1aa'
      ctx.textAlign = 'center'
      ctx.fillText('FRENTE', pad + VIEW_W / 2, head + VIEW_H + 24)
      ctx.fillText('ESPALDA', pad * 2 + VIEW_W * 1.5, head + VIEW_H + 24)
      setPreview(out.toDataURL('image/png'))
    } catch {
      setError('No pudimos armar la vista previa. Probá de nuevo.')
    } finally {
      setBusy(false)
    }
  }

  const download = () => {
    if (!preview) return
    const a = document.createElement('a')
    a.href = preview
    a.download = `zeus-indu-${garment}-${color.id}.png`
    a.click()
  }

  const counts = useMemo(
    () => ({ frente: designs[garment].frente.length, espalda: designs[garment].espalda.length }),
    [designs, garment],
  )

  const cmPerUnit = def.printCm[side].w / area.w

  // ============================================
  // RENDER
  // ============================================

  return (
    <div className="min-h-screen bg-zeus-dark dot-grid-bg text-white">
      {/* Barra superior */}
      <header className="sticky top-0 z-40 bg-black/95 backdrop-blur-md border-b border-zinc-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <a href="/" className="flex items-center gap-3 text-zinc-400 hover:text-white transition-colors">
            <ArrowLeft size={18} />
            <Image src="/logo.jpeg" alt="Zeus Indu" width={36} height={36} className="h-9 w-auto" />
          </a>
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-xs uppercase tracking-widest text-zinc-500">Personalizador</span>
            <span className="bg-zeus-yellow text-black font-display text-sm px-3 py-1">DEMO</span>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-8">
        <div className="mb-6 flex flex-col md:flex-row md:items-end md:justify-between gap-2">
          <h1 className="font-display text-5xl md:text-6xl leading-none tracking-tight">
            DISEÑÁ TU <span className="text-zeus-red">PRENDA</span>
          </h1>
          <p className="text-zinc-400 text-sm md:text-right max-w-md">
            Elegí la prenda y el color, subí tu logo y acomodalo como quieras, adelante y atrás.
          </p>
        </div>

        <div className="grid lg:grid-cols-[minmax(0,1fr)_380px] gap-6 lg:gap-8 items-start">
          {/* ---------- LIENZO ---------- */}
          <section className="bg-black/60 border border-zinc-800 p-3 sm:p-4 lg:sticky lg:top-20">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div className="inline-flex border border-zinc-700">
                {(['frente', 'espalda'] as Side[]).map((s) => (
                  <button
                    key={s}
                    onClick={() => setSide(s)}
                    className={`px-4 sm:px-6 py-2 font-display text-lg tracking-wide transition-colors ${
                      side === s ? 'bg-zeus-red text-black' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {s.toUpperCase()}
                    {counts[s] > 0 && (
                      <span className={`ml-2 text-xs font-sans ${side === s ? 'text-black/70' : 'text-zeus-yellow'}`}>
                        {counts[s]}
                      </span>
                    )}
                  </button>
                ))}
              </div>
              <p className="text-xs text-zinc-500 text-right">
                Zona de impresión: {def.printCm[side].w} × {def.printCm[side].h} cm
              </p>
            </div>

            <div className="relative bg-gradient-to-b from-zinc-700 to-zinc-800">
              <svg
                ref={svgRef}
                viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
                className="w-full h-auto max-h-[calc(100vh-15rem)] min-h-[320px] mx-auto block select-none"
                style={{ touchAction: 'none' }}
                onPointerMove={onPointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                onPointerDown={() => setSelectedId(null)}
                role="group"
                aria-label={`${def.name} ${color.name}, ${side}`}
              >
                <defs>
                  <clipPath id="print-clip">
                    <rect x={area.x} y={area.y} width={area.w} height={area.h} />
                  </clipPath>
                </defs>

                <GarmentBase garment={garment} side={side} color={color.hex} />

                {/* zona de impresión */}
                <rect
                  x={area.x}
                  y={area.y}
                  width={area.w}
                  height={area.h}
                  fill="none"
                  stroke={`rgba(${guide},${layers.length ? 0.35 : 0.7})`}
                  strokeDasharray="6 6"
                  strokeWidth={1.5}
                  pointerEvents="none"
                />
                {layers.length === 0 && (
                  <text
                    x={area.x + area.w / 2}
                    y={area.y + area.h / 2}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={15}
                    fill={`rgba(${guide},0.75)`}
                    style={{ fontFamily: 'var(--font-dm-sans)' }}
                    pointerEvents="none"
                  >
                    Tu diseño va acá
                  </text>
                )}

                {/* capas del diseño, recortadas a la zona de impresión */}
                <g clipPath="url(#print-clip)">
                  {layers.map((l) => (
                    <g
                      key={l.id}
                      transform={layerTransform(l)}
                      onPointerDown={(e) => startDrag(e, 'move', l)}
                      onKeyDown={(e) => nudge(e, l)}
                      onFocus={() => setSelectedId(l.id)}
                      tabIndex={0}
                      role="button"
                      aria-label={l.type === 'image' ? `Logo ${l.name}. Flechas para mover` : `Texto ${l.text}. Flechas para mover`}
                      style={{ cursor: 'move', outline: 'none' }}
                    >
                      <LayerShape layer={l} />
                      {/* área de toque invisible para textos e imágenes con transparencia */}
                      <rect x={-l.w / 2} y={-l.h / 2} width={l.w} height={l.h} fill="transparent" />
                    </g>
                  ))}
                </g>

                <GarmentShading garment={garment} side={side} idPrefix="screen" />

                {/* controles de la capa elegida */}
                {selected && (
                  <g transform={layerTransform(selected)}>
                    <rect
                      x={-selected.w / 2}
                      y={-selected.h / 2}
                      width={selected.w}
                      height={selected.h}
                      fill="none"
                      stroke="#ff0009"
                      strokeWidth={1.5}
                      strokeDasharray="5 4"
                      vectorEffect="non-scaling-stroke"
                      pointerEvents="none"
                    />
                    <line
                      x1={0}
                      y1={-selected.h / 2}
                      x2={0}
                      y2={-selected.h / 2 - 32 / selected.scale}
                      stroke="#ff0009"
                      strokeWidth={1.5}
                      vectorEffect="non-scaling-stroke"
                      pointerEvents="none"
                    />
                    {/* rotar */}
                    <circle
                      cx={0}
                      cy={-selected.h / 2 - 32 / selected.scale}
                      r={11 / selected.scale}
                      fill="#ffef12"
                      stroke="#000"
                      strokeWidth={1.5}
                      vectorEffect="non-scaling-stroke"
                      style={{ cursor: 'grab' }}
                      role="button"
                      aria-label="Girar"
                      onPointerDown={(e) => startDrag(e, 'rotate', selected)}
                    />
                    {/* escalar */}
                    <rect
                      x={selected.w / 2 - 10 / selected.scale}
                      y={selected.h / 2 - 10 / selected.scale}
                      width={20 / selected.scale}
                      height={20 / selected.scale}
                      fill="#ff0009"
                      stroke="#000"
                      strokeWidth={1.5}
                      vectorEffect="non-scaling-stroke"
                      style={{ cursor: 'nwse-resize' }}
                      role="button"
                      aria-label="Cambiar tamaño"
                      onPointerDown={(e) => startDrag(e, 'scale', selected)}
                    />
                  </g>
                )}
              </svg>
            </div>

            <p className="mt-3 text-xs text-zinc-500 flex flex-wrap gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1"><Move size={12} /> Arrastrá para mover</span>
              <span className="inline-flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 bg-zeus-red" /> Esquina para agrandar</span>
              <span className="inline-flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-full bg-zeus-yellow" /> Punto amarillo para girar</span>
            </p>
          </section>

          {/* ---------- PANEL ---------- */}
          <aside className="space-y-5">
            {/* Prenda */}
            <Panel title="1. Prenda">
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(GARMENTS) as GarmentId[]).map((g) => (
                  <button
                    key={g}
                    onClick={() => changeGarment(g)}
                    className={`text-left p-3 border transition-colors ${
                      garment === g ? 'border-zeus-red bg-zeus-red/10' : 'border-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="w-full h-20 mb-2 bg-zinc-800" aria-hidden>
                      <GarmentBase garment={g} side="frente" color={color.hex} />
                    </svg>
                    <span className="block font-display text-xl leading-none">{GARMENTS[g].name.toUpperCase()}</span>
                    <span className="block text-xs text-zinc-500 mt-1">{GARMENTS[g].description}</span>
                  </button>
                ))}
              </div>
            </Panel>

            {/* Color */}
            <Panel title="2. Color">
              <div className="flex flex-wrap gap-2">
                {COLORS.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setColorId(c.id)}
                    title={c.name}
                    aria-label={c.name}
                    className={`w-10 h-10 rounded-full border-2 transition-transform ${
                      colorId === c.id ? 'border-zeus-red scale-110' : 'border-zinc-700 hover:scale-105'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>
              <p className="text-sm text-zinc-400 mt-2">{color.name}</p>
            </Panel>

            {/* Diseño */}
            <Panel title={`3. Diseño (${side})`}>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/svg+xml,image/webp"
                className="hidden"
                onChange={(e) => {
                  onFile(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
              <button
                onClick={() => fileRef.current?.click()}
                className="shimmer-btn w-full flex items-center justify-center gap-2 bg-zeus-red text-black font-display text-xl py-3 hover:bg-red-600 transition-colors"
              >
                <ImagePlus size={20} /> SUBIR LOGO
              </button>
              <p className="text-xs text-zinc-500 mt-2">
                PNG con fondo transparente queda mejor. La imagen no sale de tu navegador.
              </p>

              <div className="mt-4 pt-4 border-t border-zinc-800">
                <label className="text-xs uppercase tracking-widest text-zinc-500 flex items-center gap-1 mb-2">
                  <Type size={12} /> Agregar texto
                </label>
                <div className="flex gap-2">
                  <input
                    value={textDraft}
                    onChange={(e) => setTextDraft(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addText()}
                    maxLength={40}
                    placeholder="Ej: ZEUS FC"
                    className="flex-1 min-w-0 bg-black border border-zinc-700 px-3 py-2 text-sm focus:outline-none focus:border-zeus-red"
                  />
                  <button
                    onClick={addText}
                    disabled={!textDraft.trim()}
                    className="px-4 border border-zinc-700 font-display text-lg hover:border-zeus-red disabled:opacity-40 disabled:hover:border-zinc-700"
                  >
                    SUMAR
                  </button>
                </div>
                <div className="flex items-center justify-between mt-2 gap-2">
                  <ColorDots value={textColor} onChange={setTextColor} />
                  <FontToggle value={textFont} onChange={setTextFont} />
                </div>
              </div>

              {error && <p className="text-sm text-zeus-red mt-3">{error}</p>}
            </Panel>

            {/* Capa elegida */}
            {selected && (
              <Panel title={selected.type === 'image' ? 'Logo elegido' : 'Texto elegido'}>
                {selected.type === 'text' && (
                  <div className="mb-4 space-y-2">
                    <input
                      value={selected.text}
                      onChange={(e) => editSelectedText({ text: e.target.value })}
                      maxLength={40}
                      className="w-full bg-black border border-zinc-700 px-3 py-2 text-sm focus:outline-none focus:border-zeus-red"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <ColorDots value={selected.color} onChange={(c) => editSelectedText({ color: c })} />
                      <FontToggle value={selected.font} onChange={(f) => editSelectedText({ font: f })} />
                    </div>
                  </div>
                )}
                <RangeRow
                  label="Tamaño"
                  value={Math.round(selected.scale * 100)}
                  min={10}
                  max={400}
                  suffix={`% · ${Math.round(selected.w * selected.scale * cmPerUnit)} cm de ancho`}
                  onChange={(v) => updateLayer(selected.id, { scale: v / 100 })}
                />
                <RangeRow
                  label="Giro"
                  value={selected.rotation}
                  min={-180}
                  max={180}
                  suffix="°"
                  icon={<RotateCw size={12} />}
                  onChange={(v) => updateLayer(selected.id, { rotation: v })}
                />
                <div className="grid grid-cols-2 gap-2 mt-4">
                  <button
                    onClick={() => updateLayer(selected.id, { x: area.x + area.w / 2, rotation: 0 })}
                    className="flex items-center justify-center gap-2 border border-zinc-700 py-2 text-sm hover:border-white"
                  >
                    <Crosshair size={14} /> Centrar
                  </button>
                  <button
                    onClick={() => removeLayer(selected.id)}
                    className="flex items-center justify-center gap-2 border border-zinc-700 py-2 text-sm text-zeus-red hover:border-zeus-red"
                  >
                    <Trash2 size={14} /> Quitar
                  </button>
                </div>
              </Panel>
            )}

            {/* Vista previa */}
            <button
              onClick={makePreview}
              disabled={busy}
              className="w-full flex items-center justify-center gap-2 bg-white text-black font-display text-2xl py-4 hover:bg-zeus-yellow transition-colors disabled:opacity-60"
            >
              <Eye size={22} /> {busy ? 'ARMANDO…' : 'VER VISTA PREVIA'}
            </button>
          </aside>
        </div>
      </main>

      {/* SVG ocultos para armar la imagen de descarga */}
      <div aria-hidden className="absolute w-0 h-0 overflow-hidden">
        {(['frente', 'espalda'] as Side[]).map((s) => (
          <div key={s}>
            <svg id={`export-base-${s}`} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} width={VIEW_W} height={VIEW_H}>
              <GarmentBase garment={garment} side={s} color={color.hex} />
            </svg>
            <svg id={`export-shade-${s}`} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} width={VIEW_W} height={VIEW_H}>
              <GarmentShading garment={garment} side={s} idPrefix={`export-${s}`} />
            </svg>
          </div>
        ))}
      </div>

      {/* Modal de vista previa */}
      {preview && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreview(null)}
        >
          <div className="relative max-w-5xl w-full bg-zeus-dark border border-zinc-800 p-4" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setPreview(null)}
              className="absolute -top-3 -right-3 bg-zeus-red text-black p-1.5"
              aria-label="Cerrar vista previa"
            >
              <X size={18} />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Vista previa del diseño, frente y espalda" className="w-full h-auto" />
            <div className="flex flex-col sm:flex-row gap-3 mt-4">
              <button
                onClick={download}
                className="flex-1 flex items-center justify-center gap-2 bg-zeus-red text-black font-display text-xl py-3 hover:bg-red-600"
              >
                <Download size={20} /> DESCARGAR IMAGEN
              </button>
              <button
                onClick={() => setPreview(null)}
                className="flex-1 border border-zinc-700 font-display text-xl py-3 hover:border-white"
              >
                SEGUIR EDITANDO
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ============================================
// PIEZAS CHICAS DEL PANEL
// ============================================

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-black/60 border border-zinc-800 p-4">
      <h2 className="font-display text-2xl tracking-wide mb-3">{title.toUpperCase()}</h2>
      {children}
    </div>
  )
}

function ColorDots({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex gap-1.5">
      {TEXT_COLORS.map((c) => (
        <button
          key={c}
          onClick={() => onChange(c)}
          aria-label={`Color de texto ${c}`}
          className={`w-6 h-6 rounded-full border-2 ${value === c ? 'border-zeus-red' : 'border-zinc-700'}`}
          style={{ backgroundColor: c }}
        />
      ))}
    </div>
  )
}

function FontToggle({ value, onChange }: { value: FontId; onChange: (f: FontId) => void }) {
  return (
    <div className="inline-flex border border-zinc-700 text-xs">
      <button
        onClick={() => onChange('display')}
        className={`px-2 py-1 font-display text-sm ${value === 'display' ? 'bg-white text-black' : 'text-zinc-400'}`}
      >
        IMPACTO
      </button>
      <button
        onClick={() => onChange('sans')}
        className={`px-2 py-1 font-bold ${value === 'sans' ? 'bg-white text-black' : 'text-zinc-400'}`}
      >
        Clásica
      </button>
    </div>
  )
}

function RangeRow({
  label,
  value,
  min,
  max,
  suffix,
  icon,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  suffix?: string
  icon?: React.ReactNode
  onChange: (v: number) => void
}) {
  return (
    <label className="block mb-3">
      <span className="flex items-center justify-between text-xs text-zinc-400 mb-1">
        <span className="uppercase tracking-widest flex items-center gap-1">
          {icon}
          {label}
        </span>
        <span className="text-zinc-300">
          {value}
          {suffix}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[#ff0009]"
      />
    </label>
  )
}
