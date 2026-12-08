import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useSiteStore } from './store.js';
import { Mark } from './Header.jsx';

export default function Preloader() {
  const status = useSiteStore(state => state.status);
  const reduced = useReducedMotion();
  const [count, setCount] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  const done = status !== 'loading' || timedOut;
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timer = setInterval(() => setCount(value => (done ? Math.min(100, value + 9) : Math.min(92, value + Math.max(1, (92 - value) * .06)))), 45);
    return () => clearInterval(timer);
  }, [done]);
  useEffect(() => { const timer = setTimeout(() => setTimedOut(true), 9000); return () => clearTimeout(timer); }, []);
  useEffect(() => { if (done && count >= 100) { const t = setTimeout(() => setVisible(false), 250); return () => clearTimeout(t); } return undefined; }, [done, count]);
  useEffect(() => {
    document.documentElement.classList.toggle('is-preloading', visible);
    const { lenis } = useSiteStore.getState();
    if (visible) lenis?.stop(); else lenis?.start();
  }, [visible]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          className="preloader"
          role="status"
          aria-label="Preparing the room"
          exit={reduced ? { opacity: 0 } : { clipPath: 'inset(0 0 100% 0)' }}
          initial={{ clipPath: 'inset(0 0 0% 0)' }}
          transition={{ duration: 1.1, ease: [.76, 0, .24, 1] }}
        >
          <div className="preloader-mark"><Mark /></div>
          <p className="preloader-word">studio mint<span>.</span></p>
          <p className="preloader-note">{done ? 'Make yourself at home.' : 'Preparing the room'}</p>
          <span className="preloader-count">{String(Math.round(count)).padStart(3, '0')}</span>
          <span className="preloader-bar" style={{ transform: `scaleX(${count / 100})` }} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
