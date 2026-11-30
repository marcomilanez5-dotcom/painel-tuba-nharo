import { Coffee, Tags, Shirt, Layers, Dumbbell, Sparkles, Package } from 'lucide-react'

export const ICONE_CATEGORIA = {
  Canecas: Coffee,
  Tirantes: Tags,
  Camisetas: Shirt,
  Moletons: Layers,
  Regatas: Dumbbell,
  Tatuagens: Sparkles,
}

export const iconeCategoria = (categoria) => ICONE_CATEGORIA[categoria] ?? Package
