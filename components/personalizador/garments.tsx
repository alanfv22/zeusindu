// Ilustraciones propias de las prendas para la demo del personalizador.
// Todo se dibuja en un lienzo de 600 x 700 unidades.

export const VIEW_W = 600
export const VIEW_H = 700

export type GarmentId = 'remera' | 'buzo'
export type Side = 'frente' | 'espalda'

export type PrintArea = { x: number; y: number; w: number; h: number }

export type GarmentColor = { id: string; name: string; hex: string }

export const COLORS: GarmentColor[] = [
  { id: 'blanco', name: 'Blanco', hex: '#f2f2ef' },
  { id: 'negro', name: 'Negro', hex: '#161616' },
  { id: 'gris', name: 'Gris melange', hex: '#9b9b9b' },
  { id: 'marino', name: 'Azul marino', hex: '#1d2645' },
  { id: 'rojo', name: 'Rojo', hex: '#c4141f' },
  { id: 'verde', name: 'Verde militar', hex: '#4a5226' },
]

type GarmentDef = {
  id: GarmentId
  name: string
  description: string
  printAreas: Record<Side, PrintArea>
  // Medida real aproximada de la zona de impresión, en cm (ancho x alto)
  printCm: Record<Side, { w: number; h: number }>
}

export const GARMENTS: Record<GarmentId, GarmentDef> = {
  remera: {
    id: 'remera',
    name: 'Remera',
    description: 'Algodón peinado, cuello redondo',
    printAreas: {
      frente: { x: 205, y: 150, w: 190, h: 260 },
      espalda: { x: 200, y: 130, w: 200, h: 300 },
    },
    printCm: { frente: { w: 28, h: 38 }, espalda: { w: 30, h: 44 } },
  },
  buzo: {
    id: 'buzo',
    name: 'Buzo con capucha',
    description: 'Frisa, bolsillo canguro',
    printAreas: {
      frente: { x: 215, y: 240, w: 170, h: 205 },
      espalda: { x: 200, y: 250, w: 200, h: 280 },
    },
    printCm: { frente: { w: 25, h: 30 }, espalda: { w: 30, h: 42 } },
  },
}

// ---------- utilidades de color ----------

function hexToRgb(hex: string) {
  const h = hex.replace('#', '')
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  }
}

function rgbToHex(r: number, g: number, b: number) {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
  return `#${c(r)}${c(g)}${c(b)}`
}

/** Aclara (amount > 0) u oscurece (amount < 0) un color. */
export function shade(hex: string, amount: number) {
  const { r, g, b } = hexToRgb(hex)
  if (amount >= 0) {
    return rgbToHex(r + (255 - r) * amount, g + (255 - g) * amount, b + (255 - b) * amount)
  }
  const k = 1 + amount
  return rgbToHex(r * k, g * k, b * k)
}

export function isLight(hex: string) {
  const { r, g, b } = hexToRgb(hex)
  return (r * 299 + g * 587 + b * 114) / 1000 > 150
}

// ---------- formas ----------

const SHAPES: Record<GarmentId, Record<Side, { body: string }>> = {
  remera: {
    frente: {
      body:
        'M228 78 Q300 132 372 78 L472 108 Q512 150 548 228 L470 272 L448 226 Q446 430 452 640 Q300 660 148 640 Q154 430 152 226 L130 272 L52 228 Q88 150 128 108 Z',
    },
    espalda: {
      body:
        'M228 78 Q300 98 372 78 L472 108 Q512 150 548 228 L470 272 L448 226 Q446 430 452 640 Q300 660 148 640 Q154 430 152 226 L130 272 L52 228 Q88 150 128 108 Z',
    },
  },
  buzo: {
    frente: {
      body:
        'M232 92 L148 120 Q100 136 86 196 L40 566 L100 584 L150 318 Q150 480 154 626 Q300 646 446 626 Q450 480 450 318 L500 584 L560 566 L514 196 Q500 136 452 120 L368 92 Z',
    },
    espalda: {
      body:
        'M232 92 L148 120 Q100 136 86 196 L40 566 L100 584 L150 318 Q150 480 154 626 Q300 646 446 626 Q450 480 450 318 L500 584 L560 566 L514 196 Q500 136 452 120 L368 92 Z',
    },
  },
}

/**
 * Prenda base: silueta con el color elegido y sus detalles (costuras, cuello,
 * capucha, bolsillo). Se dibuja debajo del diseño.
 */
export function GarmentBase({
  garment,
  side,
  color,
}: {
  garment: GarmentId
  side: Side
  color: string
}) {
  const body = SHAPES[garment][side].body
  const dark = shade(color, isLight(color) ? -0.14 : -0.35)
  const darker = shade(color, isLight(color) ? -0.25 : -0.55)
  const line = isLight(color) ? shade(color, -0.3) : shade(color, 0.18)
  const seam = { fill: 'none', stroke: line, strokeWidth: 1.6, strokeDasharray: '5 4', opacity: 0.7 }

  if (garment === 'remera') {
    return (
      <g>
        <path d={body} fill={color} stroke={dark} strokeWidth={2} strokeLinejoin="round" />
        {/* costuras de mangas */}
        <path d="M128 108 Q150 170 152 226" {...seam} />
        <path d="M472 108 Q450 170 448 226" {...seam} />
        <path d="M58 218 L136 262" {...seam} />
        <path d="M542 218 L464 262" {...seam} />
        {/* ruedo */}
        <path d="M150 622 Q300 642 450 622" {...seam} />
        {/* cuello */}
        {side === 'frente' ? (
          <>
            <path d="M222 76 Q300 146 378 76" fill="none" stroke={dark} strokeWidth={14} strokeLinecap="round" />
            <path d="M230 80 Q300 138 370 80" fill="none" stroke={line} strokeWidth={1.4} opacity={0.6} />
          </>
        ) : (
          <>
            <path d="M222 76 Q300 106 378 76" fill="none" stroke={dark} strokeWidth={12} strokeLinecap="round" />
            <path d="M228 80 Q300 104 372 80" fill="none" stroke={line} strokeWidth={1.4} opacity={0.6} />
          </>
        )}
      </g>
    )
  }

  // buzo
  return (
    <g>
      {side === 'frente' && (
        // capucha vista desde adelante, detrás del cuerpo
        <path d="M214 120 Q196 30 300 18 Q404 30 386 120 Z" fill={dark} stroke={darker} strokeWidth={2} />
      )}
      <path d={body} fill={color} stroke={dark} strokeWidth={2} strokeLinejoin="round" />
      {/* costuras de mangas */}
      <path d="M148 120 Q156 220 150 318" {...seam} />
      <path d="M452 120 Q444 220 450 318" {...seam} />
      {/* puños */}
      <path d="M44 540 L104 558 L100 584 L40 566 Z" fill={dark} />
      <path d="M556 540 L496 558 L500 584 L560 566 Z" fill={dark} />
      {/* ruedo de friza */}
      <path d="M155 600 Q300 618 445 600 L446 626 Q300 646 154 626 Z" fill={dark} />
      {side === 'frente' ? (
        <>
          {/* abertura de la capucha */}
          <path d="M232 92 Q300 190 368 92 Q300 120 232 92 Z" fill={darker} />
          <path d="M226 94 Q300 205 374 94" fill="none" stroke={dark} strokeWidth={10} strokeLinecap="round" />
          {/* cordones */}
          <path d="M284 140 Q280 190 279 232" fill="none" stroke={line} strokeWidth={5} strokeLinecap="round" />
          <path d="M316 140 Q320 190 321 232" fill="none" stroke={line} strokeWidth={5} strokeLinecap="round" />
          {/* bolsillo canguro */}
          <path d="M198 470 L402 470 L432 590 L168 590 Z" fill={shade(color, isLight(color) ? -0.04 : 0.04)} stroke={dark} strokeWidth={2} />
          <path d="M206 476 L394 476" {...seam} />
          <path d="M198 470 L172 585" {...seam} />
          <path d="M402 470 L428 585" {...seam} />
        </>
      ) : (
        <>
          {/* capucha caída sobre la espalda */}
          <path d="M214 94 Q300 76 386 94 Q398 196 300 232 Q202 196 214 94 Z" fill={shade(color, isLight(color) ? -0.06 : 0.05)} stroke={dark} strokeWidth={2} />
          <path d="M300 90 L300 228" {...seam} />
        </>
      )}
    </g>
  )
}

/**
 * Luz y sombra suaves por encima del diseño, para que el estampado parezca
 * parte de la tela. No recibe clics.
 */
export function GarmentShading({
  garment,
  side,
  idPrefix,
}: {
  garment: GarmentId
  side: Side
  idPrefix: string
}) {
  const body = SHAPES[garment][side].body
  const gid = `${idPrefix}-light`
  return (
    <g pointerEvents="none">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity={0.22} />
          <stop offset="0.25" stopColor="#000" stopOpacity={0.02} />
          <stop offset="0.5" stopColor="#fff" stopOpacity={0.06} />
          <stop offset="0.75" stopColor="#000" stopOpacity={0.02} />
          <stop offset="1" stopColor="#000" stopOpacity={0.22} />
        </linearGradient>
      </defs>
      <path d={body} fill={`url(#${gid})`} />
      {/* pliegues */}
      <path d="M190 520 Q215 560 205 610" fill="none" stroke="#000" strokeOpacity={0.05} strokeWidth={6} strokeLinecap="round" />
      <path d="M410 500 Q392 548 400 606" fill="none" stroke="#000" strokeOpacity={0.045} strokeWidth={6} strokeLinecap="round" />
    </g>
  )
}
