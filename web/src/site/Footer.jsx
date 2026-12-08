import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowUpRight } from 'lucide-react';
import { FOOTER_LINE, NAV } from '../content/copy.js';
import { scrollToId } from './store.js';
import { ease } from './Reveal.jsx';

const WORD = 'studio mint.';

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="marquee" aria-hidden="true">
        <div className="marquee-track">{Array.from({ length: 6 }, (_, i) => <span key={i}>{FOOTER_LINE} <em>✦</em></span>)}</div>
      </div>
      <div className="footer-grid">
        <p className="footer-line">{FOOTER_LINE}</p>
        <nav aria-label="Footer">
          {NAV.map(item => <a key={item.id} href={`#${item.id}`} onClick={event => { event.preventDefault(); scrollToId(item.id); }}>{item.label}</a>)}
        </nav>
        <div className="footer-meta">
          <span>ARCHITECTURE & INTERIORS</span>
          <span>© {new Date().getFullYear()} Studio Mint</span>
          <Link className="team-link" to="/studio">Open the design studio <ArrowUpRight /></Link>
        </div>
      </div>
      <motion.p className="footer-word" aria-label="Studio Mint" initial="hidden" whileInView="show" viewport={{ once: true }}>
        {WORD.split('').map((char, i) => (
          <motion.span key={i} aria-hidden="true" variants={{ hidden: { y: '100%' }, show: { y: '0%', transition: { duration: 1.1, ease, delay: i * .035 } } }} className={char === '.' ? 'dot' : undefined}>{char === ' ' ? '\u00a0' : char}</motion.span>
        ))}
      </motion.p>
    </footer>
  );
}
