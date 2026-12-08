import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useMotionValueEvent, useScroll } from 'motion/react';
import { ArrowUpRight } from 'lucide-react';
import { NAV } from '../content/copy.js';
import { scrollToId } from './store.js';

export function Mark() {
  return (
    <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <path d="M3 16.5 18 8l15 8.5L18 25 3 16.5ZM3 22l15 8.5L33 22M3 11l15 8.5L33 11 18 2.5 3 11Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function Header() {
  const { scrollY } = useScroll();
  const [hidden, setHidden] = useState(false);
  const [solid, setSolid] = useState(false);
  useMotionValueEvent(scrollY, 'change', value => {
    const previous = scrollY.getPrevious() ?? 0;
    setHidden(value > previous && value > 400);
    setSolid(value > 40);
  });
  return (
    <motion.header className={`site-header${solid ? ' is-solid' : ''}`} animate={{ y: hidden ? '-130%' : '0%' }} transition={{ duration: .6, ease: [.16, 1, .3, 1] }}>
      <a className="brand" href="#home" onClick={event => { event.preventDefault(); scrollToId('home'); }} aria-label="Studio Mint home">
        <Mark /><span>studio mint<span className="dot">.</span></span>
      </a>
      <nav aria-label="Main navigation">
        {NAV.map(item => (
          <a key={item.id} href={`#${item.id}`} onClick={event => { event.preventDefault(); scrollToId(item.id); }}>{item.label}</a>
        ))}
      </nav>
      <Link className="btn header-cta" to="/studio" data-cursor="Open">Open the studio <ArrowUpRight /></Link>
    </motion.header>
  );
}
