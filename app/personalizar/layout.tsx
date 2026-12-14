import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Personalizador | Zeus Indu',
  description: 'Diseñá tu remera o buzo: elegí color, subí tu logo y mirá cómo queda adelante y atrás.',
  // Demo: que no aparezca en buscadores
  robots: { index: false, follow: false },
}

export default function PersonalizarLayout({ children }: { children: React.ReactNode }) {
  return children
}
