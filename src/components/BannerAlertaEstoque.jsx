import React, { useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export default function BannerAlertaEstoque({ itensCriticos = [] }) {
  const [visivel, setVisivel] = useState(true);

  // Se o usuário fechou no X ou não tem nenhum produto crítico, não mostra nada
  if (!visivel || itensCriticos.length === 0) {
    return null;
  }

  return (
    <div className="relative mb-5 flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-950/20 px-4 py-3 text-amber-200 shadow-lg backdrop-blur-md">
      <div className="flex items-center gap-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/20 text-amber-400">
          <AlertTriangle size={18} />
        </div>
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-amber-400">
            Atenção: Estoque Baixo Detectado
          </h4>
          <p className="text-xs text-amber-200/80">
            Existem {itensCriticos.length} produto(s) com menos de 5 unidades em estoque.
          </p>
        </div>
      </div>

      <button
        onClick={() => setVisivel(false)}
        className="rounded-lg p-1 text-amber-400/70 hover:bg-amber-500/20 hover:text-amber-300 transition-colors"
        title="Fechar aviso"
      >
        <X size={16} />
      </button>
    </div>
  );
}
