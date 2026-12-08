import { useRef, useState } from 'react';
import { motion, useScroll, useTransform } from 'motion/react';
import { ChevronsLeftRight } from 'lucide-react';
import { TRANSFORMATION } from '../content/copy.js';
import { FadeUp, LineReveal } from './Reveal.jsx';
import { useSiteStore } from './store.js';

export default function Transformation() {
  const captures = useSiteStore(state => state.captures);
  const status = useSiteStore(state => state.status);
  const [split, setSplit] = useState(50);
  const frame = useRef(null), dragging = useRef(false);
  const section = useRef(null);
  const { scrollYProgress } = useScroll({ target: section, offset: ['start end', 'end start'] });
  const clip = useTransform(scrollYProgress, [0, .35], ['inset(12% 10% 12% 10% round 28px)', 'inset(0% 0% 0% 0% round 18px)']);

  const moveTo = clientX => {
    const box = frame.current.getBoundingClientRect();
    setSplit(Math.round(Math.min(100, Math.max(0, ((clientX - box.left) / box.width) * 100))));
  };
  const ready = Boolean(captures);
  return (
    <section className="transformation" ref={section} aria-labelledby="transformation-title">
      <div className="transformation-copy">
        <p className="eyebrow">{TRANSFORMATION.eyebrow}</p>
        <LineReveal lines={TRANSFORMATION.title} id="transformation-title" />
        <FadeUp as="p" delay={.2} className="transformation-note">{TRANSFORMATION.note}</FadeUp>
      </div>
      <motion.div
        className="compare"
        ref={frame}
        style={{ clipPath: clip, '--split': `${split}%` }}
        data-ready={ready}
        data-cursor={ready ? 'Drag' : undefined}
        onPointerDown={event => { if (!ready) return; dragging.current = true; event.currentTarget.setPointerCapture(event.pointerId); moveTo(event.clientX); }}
        onPointerMove={event => { if (dragging.current) moveTo(event.clientX); }}
        onPointerUp={() => { dragging.current = false; }}
      >
        {ready ? (
          <>
            <img className="compare-before" src={captures.before} alt="The empty 3D concept room before its design" draggable="false" />
            <div className="compare-after"><img src={captures.after} alt="The same 3D room with Studio Mint's furniture and finishes" draggable="false" /></div>
            <span className="compare-label is-before">BEFORE</span>
            <span className="compare-label is-after">AFTER</span>
            <div className="compare-handle" aria-hidden="true"><span><ChevronsLeftRight /></span></div>
            <input className="compare-range" type="range" min="0" max="100" value={split} onChange={event => setSplit(Number(event.target.value))} aria-label="Compare the empty room and designed room" />
          </>
        ) : (
          <div className="compare-placeholder">
            <p>{status === 'fallback' ? 'Live 3D is unavailable on this device. Explore the concept directions alongside it.' : 'Preparing the same room, before and after.'}</p>
          </div>
        )}
      </motion.div>
    </section>
  );
}
