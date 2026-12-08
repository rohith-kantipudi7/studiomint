import { assetUrl } from '../lib/assets.js';

// Studio Mint's published wording. Quotes and headlines are kept verbatim; <em> marks the serif accent.
export const HERO = {
  eyebrow: 'GOOD SPACES. GREAT POSSIBILITIES.',
  title: ['Thoughtfully designed.', 'Uniquely <em>yours.</em>'],
  intro: ['Spaces that feel like you.', 'Architecture, interiors, and a fresh perspective.'],
  primary: 'Explore our work',
  secondary: 'Meet the studio',
  labelEyebrow: 'A STUDIO MINT DESIGN DIRECTION',
  label: ['A little calm.', 'A lot of character.'],
};

export const QUOTES = [
  ['The big picture.', 'The <em>smallest details.</em>'],
  ["Don't just imagine.", '<em>Step inside.</em>'],
  ['A small shift.', 'An entirely <em>new mood.</em>'],
  ['Every possibility needs', 'a <em>starting point.</em>'],
  ['Good things come', 'together, <em>naturally.</em>'],
  ['Make yourself <em>at home.</em>'],
];

export const WORK = {
  eyebrow: 'THE CONCEPT COLLECTION',
  title: 'Considered. Crafted. <em>Lived in.</em>',
  intro: ['Four design directions.', 'A starting point for something entirely your own.'],
  note: 'Reference photography and concept direction, presented for inspiration.',
  projects: [
    { name: 'The Mint Residence', type: 'RESIDENTIAL INTERIORS', image: '/images/residence.jpg', line: 'A slower rhythm, a warmer home.', intent: 'Warm, inviting, and quietly personal.', materials: 'Oak · Linen · Warm white', template: 'living' },
    { name: 'The Courtyard House', type: 'ARCHITECTURE', image: '/images/kitchen.jpg', line: 'Where the indoors meet the outside.', intent: 'Connected to nature. Designed around life.', materials: 'Timber · Stone · Greenery', template: 'dining' },
    { name: 'A Still Space', type: 'RESIDENTIAL INTERIORS', image: '/images/bedroom.jpg', line: 'A softer take on everyday living.', intent: 'Less clutter. More room to breathe.', materials: 'Ivory · Natural oak · Soft clay', template: 'bedroom' },
    { name: 'Room to Gather', type: 'INTERIORS & DETAILS', image: '/images/detail.jpg', line: 'Every detail, a reason to stay.', intent: 'Made for conversations that linger.', materials: 'Oak · Stone · Charcoal', template: 'dining' },
  ].map(project => ({ ...project, image: assetUrl(project.image) })),
};

export const TRANSFORMATION = {
  eyebrow: 'THE SAME SPACE. A FRESH PERSPECTIVE.',
  title: ['From a space.', 'To <em>your place.</em>'],
  note: 'Same-camera 3D concept study · Drag to compare',
};

export const STUDIO = {
  eyebrow: 'THE STUDIO',
  title: ['We believe a space should', 'feel as good as it <em>looks.</em>'],
  intro: "We're Studio Mint. We craft considered spaces around real lives—bringing architecture, interiors, and a fresh perspective together.",
  quoteEyebrow: 'CONSIDERED FROM EVERY ANGLE',
  services: [
    { name: 'Architecture', headline: 'Architecture with a point of view.', details: 'Site & spatial planning · Concept development · Elevations & visualizations' },
    { name: 'Interiors', headline: 'A space that feels like you.', details: 'Space planning · Bespoke joinery concepts · Materials & lighting' },
    { name: 'Consultation', headline: 'A fresh perspective on your plans.', details: 'Design brief review · Layout possibilities · Priorities & next steps' },
  ],
};

export const CONTACT = {
  eyebrow: 'EVERY GOOD SPACE STARTS WITH A CONVERSATION',
  title: ['Have a space in mind?', "Let's give it <em>some soul.</em>"],
  intro: ['A new home, a fresh start, or just a little what if.', "We'd love to hear what you're imagining."],
  download: 'Prepare my project brief',
  note: 'A brief to keep and share. Prepared privately in your browser.',
  // Set VITE_STUDIO_PHONE (and optionally VITE_STUDIO_WHATSAPP) in web/.env to the studio's real numbers.
  phone: import.meta.env.VITE_STUDIO_PHONE || '+91 00000 00000',
  whatsapp: import.meta.env.VITE_STUDIO_WHATSAPP || import.meta.env.VITE_STUDIO_PHONE || '',
};

export const FOOTER_LINE = 'Thoughtful spaces. A fresh perspective.';
export const NAV = [
  { id: 'work', label: 'Our work' },
  { id: 'design-studio', label: 'Design studio' },
  { id: 'contact', label: 'Let’s talk' },
];
