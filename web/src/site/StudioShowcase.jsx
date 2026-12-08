import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useInView } from 'motion/react';
import { ArrowUpRight, Box, BrickWall, FileUp, Lamp, Footprints, CookingPot } from 'lucide-react';
import { QUOTES } from '../content/copy.js';
import { FURNITURE_CATALOG, ROOM_TEMPLATES } from '../lib/catalog.js';
import { FadeUp, LineReveal } from './Reveal.jsx';
import ErrorBoundary, { supportsWebGL } from './ErrorBoundary.jsx';
import { assetUrl } from '../lib/assets.js';

const ShowcaseScene = lazy(() => import('./ShowcaseScene.jsx'));
const FEATURES = [
  { icon: BrickWall, label: 'Walls, rooms, doors & ceilings' },
  { icon: FileUp, label: 'Import your floor plan' },
  { icon: CookingPot, label: 'Kitchens, wardrobes & baths' },
  { icon: Box, label: 'Every piece placed with care' },
  { icon: Lamp, label: 'Finishes, fabrics & light' },
  { icon: Footprints, label: 'Plan, 3D & walk-through' },
];
const CATALOG = Object.fromEntries(FURNITURE_CATALOG.map(item => [item.type, item]));

export default function StudioShowcase() {
  const frame = useRef(null);
  const inView = useInView(frame, { margin: '200px 0px' });
  const [mounted, setMounted] = useState(false);
  const [step, setStep] = useState(null);
  const [webgl] = useState(supportsWebGL);
  useEffect(() => { if (inView) setMounted(true); }, [inView]);
  const listed = ['sofa', 'bed', 'diningTable', 'chair', 'diningChair', 'rug', 'lamp', 'plant', 'stool'];

  return (
    <section id="design-studio" className="showcase" aria-labelledby="showcase-title">
      <div className="showcase-head">
        <div>
          <p className="eyebrow">THE STUDIO MINT DESIGN STUDIO</p>
          <LineReveal lines={QUOTES[3]} id="showcase-title" />
        </div>
        <FadeUp className="showcase-lede" delay={.15}>
          <p>Draw your home or import its plan — then furnish every room, from kitchens and wardrobes to ceilings and light, in 3D, right in your browser. No account needed.</p>
          <Link className="btn clay" to="/studio" data-cursor="Open">Open the design studio <ArrowUpRight /></Link>
        </FadeUp>
      </div>

      <FadeUp className="showcase-app" delay={.1}>
        <div className="app-chrome" aria-hidden="true">
          <span className="app-dots"><i /><i /><i /></span>
          <span className="app-title">A two-bedroom home · 11 × 8 m</span>
          <span className="app-tabs"><b>3D</b><span>Plan</span><span>Walk</span></span>
        </div>
        <div className="app-body">
          <aside className="app-catalog" aria-hidden="true">
            <p>Furnish</p>
            {listed.map(type => (
              <div key={type} className={`app-item${step?.type === type ? ' is-active' : ''}`}>
                <img src={assetUrl(`catalog/${type}.png`)} alt="" loading="lazy" />
                <span>{CATALOG[type].name}</span>
              </div>
            ))}
          </aside>
          <div className="app-viewport" ref={frame}>
            {webgl && mounted ? (
              <ErrorBoundary fallback={<img className="app-fallback" src={assetUrl('images/residence.jpg')} alt="" />}>
                <Suspense fallback={null}><ShowcaseScene active={inView} onStep={setStep} /></Suspense>
              </ErrorBoundary>
            ) : <img className="app-fallback" src={assetUrl('images/residence.jpg')} alt="" />}
            {step && (
              <motion.div key={step.id} className="app-toast" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} aria-hidden="true">
                <b>{CATALOG[step.type].name}</b>
                <span>{CATALOG[step.type].width.toFixed(2)} × {CATALOG[step.type].depth.toFixed(2)} m · placed with clearance</span>
              </motion.div>
            )}
          </div>
        </div>
      </FadeUp>

      <ul className="showcase-features">
        {FEATURES.map(({ icon: Icon, label }, index) => (
          <FadeUp as="li" key={label} delay={index * .05}><Icon aria-hidden="true" /> {label}</FadeUp>
        ))}
      </ul>

      <div className="showcase-templates">
        {ROOM_TEMPLATES.map((template, index) => (
          <FadeUp key={template.id} delay={index * .06}>
            <Link className="template-card" to={`/studio?template=${template.id}`} data-cursor="Start">
              <img src={template.image} alt="" loading="lazy" />
              <span className="template-name">{template.shortName}</span>
              <span className="template-desc">{template.description}</span>
            </Link>
          </FadeUp>
        ))}
      </div>
    </section>
  );
}
