import React from 'react';
import { Link } from 'react-router-dom';

const Navbar = () => {
  return (
    <> 
      <div className="banner" style={{backgroundColor: '#ffeb3b', color: '#000', fontSize: '0.9rem', textAlign: 'center', padding: '4px 0'}}>
        RECEITA TESTE DOS AGENTES: 1x Xicara de IA + 2x Colheres de Groq. Deploy realizado com sucesso!
      </div>
      <nav className="navbar">
        <ul>
          <li><Link to="/">Home</Link></li>
          <li><Link to="/about">About</Link></li>
          <li><Link to="/contact">Contact</Link></li>
        </ul>
      </nav>
    </>
  );
};

export default Navbar;