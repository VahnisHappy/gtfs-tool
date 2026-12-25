import { createContext } from 'react';

/** The panel a `contained` Modal covers (RightPanel provides its element); without one it covers the page */
export const ModalHost = createContext<HTMLElement | null>(null);
