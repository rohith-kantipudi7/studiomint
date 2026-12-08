import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useScroll, useTransform } from 'motion/react';
import { ArrowUpRight, X } from 'lucide-react';
import { WORK } from '../content/copy.js';
import { FadeUp, LineReveal, ease } from './Reveal.jsx';
import { scrollToId, useSiteStore } from './store.js';
import { track } from '../lib/analytics.js';

function Card({ project, index, progress, onOpen }) {
  const shift = useTransform(progress, [0, 1], ['-6%', '6%']);
  return (
    <button className="work-card" onClick={() => onOpen(index)} data-cursor="View" aria-label={`${project.name} — ${project.line}`}>
      <div className="work-card-image">
        <motion.img src={project.image} alt={`${project.name} concept reference`} style={{ x: shift }} loading="lazy" />
        <span className="work-card-type">{project.type}</span>
        <span className="work-card-open"><ArrowUpRight /></span>
      </div>
      <div className="work-card-meta">
        <span className="work-card-index">{String(index + 1).padStart(2, '0')}</span>
        <div><h3>{project.name}</h3><p>{project.line}</p></div>
      </div>
    </button>
  );
}

function ProjectDialog({ index, onClose }) {
  const project = WORK.projects[index];
  const closeRef = useRef(null);
  useEffect(() => {
    const { lenis } = useSiteStore.getState();
    lenis?.stop(); closeRef.current?.focus();
    const key = event => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => { lenis?.start(); window.removeEventListener('keydown', key); };
  }, [onClose]);
  return (
    <motion.div className="project-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div className="project-dialog" role="dialog" aria-modal="true" aria-labelledby="project-title" initial={{ opacity: 0, y: 40, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20, scale: .98 }} transition={{ duration: .6, ease }} onClick={event => event.stopPropagation()}>
        <div className="project-dialog-image"><motion.img src={project.image} alt={`${project.name} concept reference`} initial={{ scale: 1.15 }} animate={{ scale: 1 }} transition={{ duration: 1.4, ease }} /></div>
        <motion.div className="project-dialog-body" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .25, duration: .8, ease }}>
          <button ref={closeRef} className="project-close" onClick={onClose} aria-label="Close design direction"><X /></button>
          <p className="eyebrow">STUDIO MINT / CONCEPT DIRECTION</p>
          <h2 id="project-title">{project.name}</h2>
          <p className="project-intent">{project.intent}</p>
          <p className="project-materials">{project.materials}</p>
          <small>{WORK.note}</small>
          <div className="project-actions">
            <button className="btn" onClick={() => { onClose(); setTimeout(() => scrollToId('contact'), 350); }}>Start a conversation <ArrowUpRight /></button>
            <Link className="btn ghost" to={`/studio?template=${project.template}`}>Try it in the design studio <ArrowUpRight /></Link>
          </div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

export default function Work() {
  const section = useRef(null), track = useRef(null);
  const [distance, setDistance] = useState(0);
  const [open, setOpen] = useState(null);
  const close = useCallback(() => setOpen(null), []);
  const { scrollYProgress } = useScroll({ target: section, offset: ['start start', 'end end'] });
  const x = useTransform(scrollYProgress, [0, 1], [0, -distance]);
  useLayoutEffect(() => {
    const measure = () => setDistance(window.innerWidth > 860 && track.current ? Math.max(0, track.current.scrollWidth - window.innerWidth + 48) : 0);
    measure();
    const observer = new ResizeObserver(measure); observer.observe(track.current);
    window.addEventListener('resize', measure);
    return () => { observer.disconnect(); window.removeEventListener('resize', measure); };
  }, []);

  return (
    <section id="work" ref={section} className="work" style={{ height: distance ? `calc(100vh + ${distance}px)` : 'auto' }} aria-labelledby="work-title">
      <div className="work-sticky">
        <motion.div className="work-track" ref={track} style={{ x }}>
          <div className="work-intro">
            <p className="eyebrow">{WORK.eyebrow}</p>
            <LineReveal lines={[WORK.title]} id="work-title" tabIndex={-1} />
            <FadeUp as="p" delay={.2}>{WORK.intro[0]}<br />{WORK.intro[1]}</FadeUp>
            <FadeUp as="small" delay={.3} className="work-note">{WORK.note}</FadeUp>
          </div>
          {WORK.projects.map((project, index) => <Card key={project.name} project={project} index={index} progress={scrollYProgress} onOpen={value => { setOpen(value); track('project_viewed', { name: project.name }); }} />)}
        </motion.div>
      </div>
      <AnimatePresence>{open !== null && <ProjectDialog index={open} onClose={close} />}</AnimatePresence>
    </section>
  );
}
