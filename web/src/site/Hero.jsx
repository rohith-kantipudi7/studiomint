import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { ArrowRight, ArrowUpRight, Move3d, Sun, Moon } from 'lucide-react';
import { HERO, QUOTES } from '../content/copy.js';
import { Rich, ease } from './Reveal.jsx';
import ErrorBoundary, { supportsWebGL } from './ErrorBoundary.jsx';
import { scrollToId, useSiteStore } from './store.js';
import { assetUrl } from '../lib/assets.js';

const HeroScene = lazy(() => import('./HeroScene.jsx'));

const CHAPTERS = [
  { range: [0, .11], kind: 'intro' },
  { range: [.14, .3], quote: QUOTES[0], place: 'right' },
  { range: [.32, .48], quote: QUOTES[4], place: 'left' },
  { range: [.5, .64], quote: QUOTES[1], place: 'right' },
  { range: [.66, .82], quote: QUOTES[2], place: 'left' },
  { range: [.86, 1], kind: 'label' },
];

function ScrollLine({ progress, start, children }) {
  const y = useTransform(progress, [start, start + .045], ['108%', '0%']);
  return <span className="line-mask"><motion.span className="line-inner" style={{ y }}>{children}</motion.span></span>;
}

function Chapter({ progress, range: [a, b], place = 'left', children, first = false, last = false }) {
  const opacity = useTransform(progress, first ? [0, b - .04, b] : last ? [a, a + .03] : [a, a + .03, b - .035, b], first ? [1, 1, 0] : last ? [0, 1] : [0, 1, 1, 0]);
  const y = useTransform(progress, first ? [0, b] : [a, b], first ? ['0px', '-60px'] : last ? ['40px', '0px'] : ['40px', '-40px']);
  const visibility = useTransform(opacity, value => (value < .01 ? 'hidden' : 'visible'));
  return <motion.div className={`hero-chapter is-${place}`} style={{ opacity, y, visibility }}>{children}</motion.div>;
}

function QuoteChapter({ progress, chapter, index }) {
  return (
    <Chapter progress={progress} range={chapter.range} place={chapter.place}>
      <p className="eyebrow">{String(index).padStart(2, '0')} / 06</p>
      <p className="hero-quote" aria-label={chapter.quote.join(' ').replace(/<\/?em>/g, '')}>
        {chapter.quote.map((line, i) => <ScrollLine key={i} progress={progress} start={chapter.range[0] + i * .014}><Rich text={line} />{' '}</ScrollLine>)}
      </p>
    </Chapter>
  );
}

function Intro({ ready }) {
  const reduced = useReducedMotion();
  const enter = (delay) => ({ initial: reduced ? false : { y: '110%' }, animate: ready ? { y: '0%' } : undefined, transition: { duration: 1.3, ease, delay } });
  return (
    <div className="hero-intro">
      <motion.p className="eyebrow" initial={reduced ? false : { opacity: 0 }} animate={ready ? { opacity: 1 } : undefined} transition={{ duration: 1, delay: .1 }}>{HERO.eyebrow}</motion.p>
      <h1 id="home-title" tabIndex={-1}>
        {HERO.title.map((line, i) => <span className="line-mask" key={i}><motion.span className="line-inner" {...enter(.15 + i * .12)}><Rich text={line} /></motion.span>{' '}</span>)}
      </h1>
      <motion.div initial={reduced ? false : { opacity: 0, y: 20 }} animate={ready ? { opacity: 1, y: 0 } : undefined} transition={{ duration: 1.1, ease, delay: .55 }}>
        <p className="hero-lede">{HERO.intro[0]}<br />{HERO.intro[1]}</p>
        <div className="hero-actions">
          <button className="btn" data-cursor="Explore" onClick={() => scrollToId('work')}>{HERO.primary} <ArrowUpRight /></button>
          <button className="link-arrow" onClick={() => scrollToId('design-studio')}>{HERO.secondary} <ArrowRight /></button>
        </div>
      </motion.div>
    </div>
  );
}

function Rail({ progress }) {
  const height = useTransform(progress, [0, 1], ['0%', '100%']);
  const [active, setActive] = useState(0);
  useMotionValueEvent(progress, 'change', value => setActive(CHAPTERS.reduce((found, chapter, i) => (value >= chapter.range[0] - .02 ? i : found), 0)));
  return (
    <div className="hero-rail" aria-hidden="true">
      <div className="hero-rail-track"><motion.div className="hero-rail-fill" style={{ height }} /></div>
      <ol>{CHAPTERS.map((_, i) => <li key={i} className={i === active ? 'is-active' : ''}>{String(i + 1).padStart(2, '0')}</li>)}</ol>
    </div>
  );
}

function Tools({ progress }) {
  const { status, exploring, lighting, lenis, set } = useSiteStore();
  const [storyEvening, setStoryEvening] = useState(false);
  useMotionValueEvent(progress, 'change', value => setStoryEvening(value > .7));
  const evening = lighting ? lighting === 'evening' : storyEvening;
  const toggleExplore = () => {
    const next = !exploring;
    set({ exploring: next });
    if (next) lenis?.stop(); else lenis?.start();
  };
  useEffect(() => () => useSiteStore.getState().lenis?.start(), []);
  return (
    <div className="hero-tools" role="group" aria-label="Explore the live room">
      <span className="hero-status" data-status={status}>{status === 'loading' ? 'PREPARING THE ROOM' : status === 'live' ? 'LIVE 3D STUDY' : 'DESIGN INSPIRATION'}</span>
      {status === 'live' && (
        <>
          <button aria-pressed={exploring} onClick={toggleExplore}><Move3d aria-hidden="true" /> {exploring ? 'Done looking' : 'Look around'}</button>
          <button aria-pressed={evening} onClick={() => set({ lighting: evening ? 'day' : 'evening' })}>{evening ? <Moon aria-hidden="true" /> : <Sun aria-hidden="true" />} {evening ? 'Evening' : 'Daylight'}</button>
        </>
      )}
    </div>
  );
}

export default function Hero() {
  const section = useRef(null);
  const progressRef = useRef(0);
  const [webgl] = useState(supportsWebGL);
  const { status, exploring, set } = useSiteStore();
  const { scrollYProgress } = useScroll({ target: section, offset: ['start start', 'end end'] });
  useMotionValueEvent(scrollYProgress, 'change', value => { progressRef.current = value; });
  const cue = useTransform(scrollYProgress, [0, .03], [1, 0]);
  const veil = useTransform(scrollYProgress, [0, .12], [1, 0]);
  const photoScale = useTransform(scrollYProgress, [0, 1], [1.08, 1.32]);
  useEffect(() => { if (!webgl) set({ status: 'fallback' }); }, [webgl, set]);
  const fallback = status === 'fallback';

  return (
    <section id="home" ref={section} className="hero" data-exploring={exploring} aria-labelledby="home-title">
      <div className="hero-stage">
        <div className="hero-canvas">
          {fallback && <motion.img className="hero-photo" src={assetUrl('images/hero.jpg')} alt="" style={{ scale: photoScale }} />}
          {webgl && !fallback && (
            <ErrorBoundary onError={() => set({ status: 'fallback' })}>
              <Suspense fallback={null}><HeroScene progressRef={progressRef} eventSource={section} /></Suspense>
            </ErrorBoundary>
          )}
        </div>
        <motion.div className="hero-veil" style={{ opacity: veil }} aria-hidden="true" />
        <div className="hero-chapters">
          <Chapter progress={scrollYProgress} range={CHAPTERS[0].range} first><Intro ready={status !== 'loading'} /></Chapter>
          {CHAPTERS.slice(1, 5).map((chapter, i) => <QuoteChapter key={i} progress={scrollYProgress} chapter={chapter} index={i + 2} />)}
          <Chapter progress={scrollYProgress} range={CHAPTERS[5].range} place="right" last>
            <p className="eyebrow">{HERO.labelEyebrow}</p>
            <p className="hero-quote">{HERO.label.map((line, i) => <ScrollLine key={i} progress={scrollYProgress} start={.86 + i * .014}>{line}{' '}</ScrollLine>)}</p>
          </Chapter>
        </div>
        <Rail progress={scrollYProgress} />
        <Tools progress={scrollYProgress} />
        <motion.div className="hero-cue" style={{ opacity: cue }} aria-hidden="true"><span>Scroll to step inside</span><i /></motion.div>
      </div>
    </section>
  );
}
