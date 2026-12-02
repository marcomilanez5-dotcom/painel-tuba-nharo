import { CheckCircle, XCircle } from 'lucide-react';

const CardAtleta = ({ foto, nome, modalidade, status }) => (
  <div className='bg-white rounded-lg shadow-md p-4 flex items-center'>
    <img src={foto} alt={nome} className='w-16 h-16 rounded-full object-cover mr-4' />
    <div className='flex-1'>
      <h3 className='text-lg font-semibold'>{nome}</h3>
      <p className='text-sm text-gray-500'>{modalidade}</p>
    </div>
    <div className='text-right'>
      {status === 'ativo' ? (
        <CheckCircle className='text-green-500' />
      ) : (
        <XCircle className='text-red-500' />
      )}
      <p className='text-sm text-gray-600 capitalize'>{status}</p>
    </div>
  </div>
);

export default CardAtleta;