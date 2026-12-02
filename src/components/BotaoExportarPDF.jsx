import React from 'react';
import { DocumentTextIcon } from '@heroicons/react/solid';

const BotaoExportarPDF = ({ onClick, disabled }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    className='flex items-center space-x-2 px-4 py-2 bg-[#0033a0] text-white rounded-md shadow-md hover:bg-[#002a80] transition-colors duration-200 disabled:opacity-50'
  >
    <DocumentTextIcon className='h-5 w-5' />
    <span>Exportar PDF</span>
  </button>
);

export default BotaoExportarPDF;