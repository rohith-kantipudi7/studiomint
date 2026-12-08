import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, Download, Check, Phone, MessageCircle } from 'lucide-react';
import { CONTACT, QUOTES, STUDIO } from '../content/copy.js';
import { FadeUp, LineReveal, Rich } from './Reveal.jsx';
import { api, download } from '../lib/api.js';
import { track } from '../lib/analytics.js';
import { STATIC_HOST } from '../lib/hosting.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^[+\d\s().-]{7,25}$/;
const TEL = CONTACT.phone.replace(/[^\d+]/g, '');
const WHATSAPP = CONTACT.whatsapp.replace(/\D/g, '');

function brief({ name, email, phone, service, vision }) {
  const date = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
  return ['STUDIO MINT — MY PROJECT BRIEF', date, '', `Name: ${name}`, `Email: ${email}`, phone ? `Phone: ${phone}` : null, service ? `Looking for: ${service}` : null, '', 'MY VISION', vision, '', 'Thoughtful spaces. A fresh perspective.', 'Prepared privately in your browser. Nothing has been sent.'].filter(line => line !== null).join('\n');
}

export default function Contact() {
  const [form, setForm] = useState({ name: '', email: '', phone: '', service: '', vision: '', company: '' });
  const [state, setState] = useState({ kind: 'idle', message: '' });
  const update = key => event => setForm(value => ({ ...value, [key]: event.target.value }));
  const validate = () => {
    if (!form.name.trim() || !EMAIL.test(form.email.trim()) || !form.vision.trim()) {
      setState({ kind: 'error', message: 'Add your name, a valid email and a few words about your space.' });
      return false;
    }
    if (form.phone.trim() && !PHONE.test(form.phone.trim())) {
      setState({ kind: 'error', message: 'Check the phone number — or leave it blank.' });
      return false;
    }
    return true;
  };
  const send = async event => {
    event.preventDefault();
    if (!validate()) return;
    setState({ kind: 'sending', message: '' });
    try {
      await api('/enquiries', { method: 'POST', body: { ...form, phone: form.phone.trim() } });
      track('enquiry_sent', { service: form.service || 'unspecified' });
      setState({ kind: 'sent', message: 'Thank you. Your note is with the studio — we’ll be in touch soon.' });
    } catch (error) {
      setState({ kind: 'error', message: `${error.message} You can still prepare your brief below.` });
    }
  };
  const prepare = () => {
    if (!validate()) return;
    download('studio-mint-project-brief.txt', brief({ ...form, name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim(), vision: form.vision.trim() }), 'text/plain;charset=utf-8');
    track('brief_downloaded');
    setState({ kind: 'prepared', message: 'Your brief is ready to keep and share.' });
  };

  return (
    <section id="contact" className="contact" aria-labelledby="contact-title">
      <div className="contact-copy">
        <p className="eyebrow">{CONTACT.eyebrow}</p>
        <LineReveal lines={CONTACT.title} id="contact-title" tabIndex={-1} />
        <FadeUp as="p" delay={.15}>{CONTACT.intro[0]}<br />{CONTACT.intro[1]}</FadeUp>
        <FadeUp as="p" delay={.25} className="contact-quote"><Rich text={QUOTES[5][0]} /></FadeUp>
        <FadeUp className="contact-call" delay={.3}>
          <p className="eyebrow">Prefer to talk?</p>
          <a className="call-link" href={`tel:${TEL}`} onClick={() => track('call_clicked')}><span className="call-icon"><Phone aria-hidden="true" /></span><span>Call us on<b>{CONTACT.phone}</b></span></a>
          {WHATSAPP && <a className="call-link" href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noopener noreferrer" onClick={() => track('whatsapp_clicked')}><span className="call-icon"><MessageCircle aria-hidden="true" /></span><span>Message us on<b>WhatsApp</b></span></a>}
        </FadeUp>
      </div>
      <FadeUp as="form" className="contact-form" onSubmit={STATIC_HOST ? event => { event.preventDefault(); prepare(); } : send} noValidate delay={.1}>
        <label>Your name<input name="name" autoComplete="name" required maxLength={80} placeholder="Your name" value={form.name} onChange={update('name')} /></label>
        <label>Email address<input type="email" name="email" autoComplete="email" required maxLength={120} placeholder="you@example.com" value={form.email} onChange={update('email')} /></label>
        <label><span>Phone <small>(optional — if you’d like a call back)</small></span><input type="tel" name="phone" autoComplete="tel" maxLength={25} placeholder="+91 …" value={form.phone} onChange={update('phone')} /></label>
        <fieldset className="contact-services">
          <legend>I’m thinking about</legend>
          {STUDIO.services.map(service => (
            <label key={service.name} className={form.service === service.name ? 'is-on' : ''}>
              <input type="radio" name="service" value={service.name} checked={form.service === service.name} onChange={update('service')} />
              {service.name}
            </label>
          ))}
        </fieldset>
        <label>Your vision<textarea name="vision" required maxLength={2000} rows={4} placeholder="A little about your space…" value={form.vision} onChange={update('vision')} /></label>
        <label className="contact-trap" aria-hidden="true">Company<input name="company" tabIndex={-1} autoComplete="off" value={form.company} onChange={update('company')} /></label>
        <div className="contact-actions">
          {!STATIC_HOST && <button className="btn clay" type="submit" disabled={state.kind === 'sending'}>{state.kind === 'sending' ? 'Sending…' : 'Send to the studio'} <ArrowUpRight /></button>}
          <button className={`btn ${STATIC_HOST ? 'clay' : 'ghost'}`} type={STATIC_HOST ? 'submit' : 'button'} onClick={STATIC_HOST ? undefined : prepare}>{CONTACT.download} <Download /></button>
        </div>
        <p className="contact-note">{STATIC_HOST ? 'Download your brief, then call or message the studio to share it.' : CONTACT.note}</p>
        <AnimatePresence mode="wait">
          {state.message && (
            <motion.p key={state.message} className={`contact-status is-${state.kind}`} role={state.kind === 'error' ? 'alert' : 'status'} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              {state.kind === 'sent' || state.kind === 'prepared' ? <Check aria-hidden="true" /> : null}{state.message}
            </motion.p>
          )}
        </AnimatePresence>
      </FadeUp>
    </section>
  );
}
