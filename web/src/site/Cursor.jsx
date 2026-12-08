import { useEffect, useState } from 'react';
import { motion, useMotionValue, useSpring } from 'motion/react';

/** A soft follower ring that names the action under the pointer (fine pointers only). */
export default function Cursor() {
  const [enabled] = useState(() => matchMedia('(pointer: fine)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const x = useMotionValue(-100), y = useMotionValue(-100);
  const sx = useSpring(x, { stiffness: 500, damping: 40, mass: .4 }), sy = useSpring(y, { stiffness: 500, damping: 40, mass: .4 });
  const [label, setLabel] = useState('');
  const [active, setActive] = useState(false);
  useEffect(() => {
    if (!enabled) return undefined;
    const move = event => {
      x.set(event.clientX); y.set(event.clientY);
      const target = event.target.closest?.('[data-cursor], a, button, input, textarea, label');
      setActive(Boolean(target));
      setLabel(target?.dataset?.cursor || '');
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, [enabled, x, y]);
  if (!enabled) return null;
  return (
    <motion.div className={`cursor${active ? ' is-active' : ''}${label ? ' has-label' : ''}`} style={{ x: sx, y: sy }} aria-hidden="true">
      <span>{label}</span>
    </motion.div>
  );
}
