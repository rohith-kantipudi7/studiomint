import { useEffect } from 'react';
import Preloader from './Preloader.jsx';
import Header from './Header.jsx';
import Hero from './Hero.jsx';
import Work from './Work.jsx';
import Transformation from './Transformation.jsx';
import StudioShowcase from './StudioShowcase.jsx';
import Contact from './Contact.jsx';
import Footer from './Footer.jsx';
import Cursor from './Cursor.jsx';
import { useSmoothScroll } from './useSmoothScroll.js';
import { scrollToId } from './store.js';
import { track } from '../lib/analytics.js';
import '../styles/site.css';

export default function Site() {
  useSmoothScroll();
  useEffect(() => {
    document.title = 'Studio Mint — Spaces with soul.';
    const id = location.hash.slice(1);
    if (id) setTimeout(() => scrollToId(id), 400);
  }, []);
  useEffect(() => {
    // Which parts of the page people actually reach, once per section per visit.
    const seen = new Set();
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      const id = entry.target.id;
      if (entry.isIntersecting && id && !seen.has(id)) { seen.add(id); track('section_view', { section: id }); }
    }), { threshold: .35 });
    const timer = setTimeout(() => document.querySelectorAll('main > section[id]').forEach(section => observer.observe(section)), 800);
    return () => { clearTimeout(timer); observer.disconnect(); };
  }, []);
  return (
    <div className="site">
      <a className="skip-link" href="#work">Skip to our work</a>
      <Preloader />
      <Cursor />
      <Header />
      <main>
        <Hero />
        <Work />
        <Transformation />
        <StudioShowcase />
        <Contact />
      </main>
      <Footer />
    </div>
  );
}
