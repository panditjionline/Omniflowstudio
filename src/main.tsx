import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {initPwaBootstrap} from './services/pwaService';

initPwaBootstrap();

createRoot(document.getElementById('root')!).render(<App />);
