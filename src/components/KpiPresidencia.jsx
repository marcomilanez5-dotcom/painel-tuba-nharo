import React from 'react';

const KpiPresidencia = ({ faturamento, ticketMedio, produtoMaisVendido, saldoCaixa }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
    <div className="bg-white shadow rounded p-4">
      <h6 className="text-sm font-semibold text-gray-600">Faturamento Mensal</h6>
      <h4 className="text-2xl font-bold mt-2">{faturamento}</h4>
    </div>
    <div className="bg-white shadow rounded p-4">
      <h6 className="text-sm font-semibold text-gray-600">Ticket Médio</h6>
      <h4 className="text-2xl font-bold mt-2">{ticketMedio}</h4>
    </div>
    <div className="bg-white shadow rounded p-4">
      <h6 className="text-sm font-semibold text-gray-600">Produto Mais Vendido</h6>
      <h4 className="text-2xl font-bold mt-2">{produtoMaisVendido}</h4>
    </div>
    <div className="bg-white shadow rounded p-4">
      <h6 className="text-sm font-semibold text-gray-600">Saldo em Caixa</h6>
      <h4 className="text-2xl font-bold mt-2">{saldoCaixa}</h4>
    </div>
  </div>
);

export default KpiPresidencia;