import { motion, useReducedMotion } from 'motion/react';

const EASE = [.16, 1, .3, 1];

/** Renders trusted copy containing only <em> accents as React nodes. */
export function Rich({ text }) {
  return text.split(/(<em>.*?<\/em>)/g).filter(Boolean).map((part, index) => (
    part.startsWith('<em>') ? <em key={index}>{part.slice(4, -5)}</em> : <span key={index}>{part}</span>
  ));
}

/** Masked line-by-line reveal when the block scrolls into view (observed on the block, not the clipped lines). */
export function LineReveal({ lines, as = 'h2', className, delay = 0, id, tabIndex }) {
  const reduced = useReducedMotion();
  const Tag = motion[as];
  return (
    <Tag className={className} id={id} tabIndex={tabIndex} initial={reduced ? false : 'hidden'} whileInView="show" viewport={{ once: true, margin: '0px 0px -10% 0px' }}>
      {lines.map((line, index) => (
        <span className="line-mask" key={index}>
          <motion.span
            className="line-inner"
            variants={{ hidden: { y: '110%', rotate: 2 }, show: { y: '0%', rotate: 0, transition: { duration: 1.1, ease: EASE, delay: delay + index * .09 } } }}
          >
            <Rich text={line} />
          </motion.span>
          {' '}
        </span>
      ))}
    </Tag>
  );
}

export function FadeUp({ children, delay = 0, className, as = 'div', ...rest }) {
  const reduced = useReducedMotion();
  const Component = motion[as];
  return (
    <Component
      className={className}
      initial={reduced ? false : { opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -10% 0px' }}
      transition={{ duration: 1, ease: EASE, delay }}
      {...rest}
    >
      {children}
    </Component>
  );
}

export const ease = EASE;
