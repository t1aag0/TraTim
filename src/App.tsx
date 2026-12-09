import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { AppProvider } from './lib/store';
import { Layout } from './components/Layout';
import Dashboard from './pages/Dashboard';
import Saisie from './pages/Saisie';
import Calendrier from './pages/Calendrier';
import Trades from './pages/Trades';
import Analyses from './pages/Analyses';
import Objectifs from './pages/Objectifs';
import Bilans from './pages/Bilans';
import Mouvements from './pages/Mouvements';
import Reglages from './pages/Reglages';

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AppProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Dashboard />} />
              <Route path="saisie" element={<Saisie />} />
              <Route path="calendrier" element={<Calendrier />} />
              <Route path="trades" element={<Trades />} />
              <Route path="analyses" element={<Analyses />} />
              <Route path="objectifs" element={<Objectifs />} />
              <Route path="bilans" element={<Bilans />} />
              <Route path="mouvements" element={<Mouvements />} />
              <Route path="reglages" element={<Reglages />} />
              <Route path="*" element={<Dashboard />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AppProvider>
    </MotionConfig>
  );
}
