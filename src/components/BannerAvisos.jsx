import React from 'react';

const BannerAvisos = ({ avisos, titulo = 'Avisos Importantes', corFundo = '#fffae6', corTexto = '#333' }) => {
  if (!avisos || avisos.length === 0) return null;
  return (
    <div className="p-4 rounded-md shadow-md" style={{ backgroundColor: corFundo, color: corTexto }}>
      <h3 className="text-lg font-semibold mb-2">{titulo}</h3>
      <ul className="list-disc pl-5 space-y-1">
        {avisos.map((aviso, idx) => (
          <li key={idx}>{aviso}</li>
        ))}
      </ul>
    </div>
  );
};

export default BannerAvisos;