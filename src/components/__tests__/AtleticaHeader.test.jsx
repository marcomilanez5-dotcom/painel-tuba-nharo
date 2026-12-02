import React from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/extend-expect';
import AtleticaHeader from '../AtleticaHeader';

describe('AtleticaHeader', () => {
  it('renders the header title', () => {
    render(<AtleticaHeader />);
    const titleElement = screen.getByRole('heading', { name: /Atlética Tubá-Nharô/i });
    expect(titleElement).toBeInTheDocument();
  });
});