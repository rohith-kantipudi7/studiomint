import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, BarChart3, Copy, FolderOpen, FolderPlus, Laptop, LogOut, Mail, Pencil, Phone, Plus, Trash2, Upload, UserPlus } from 'lucide-react';
import { api } from '../lib/api.js';
import { ROOM_TEMPLATES } from '../lib/catalog.js';
import { migrateDoc, toProjectFile } from '../lib/doc.js';
import { getLocal, listLocal } from '../studio/localProjects.js';
import { Mark } from '../site/Header.jsx';
import TeamStudio from './TeamStudio.jsx';
import '../styles/team.css';

const date = value => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(typeof value === 'number' ? new Date(value * 1000) : new Date(value));

function useSession() {
  const [session, setSession] = useState(null);
  const [error, setError] = useState('');
  const refresh = useCallback(() => api('/session').then(setSession).catch(problem => setError(problem.message)), []);
  useEffect(() => { refresh(); }, [refresh]);
  return { session, error, refresh, setSession };
}

function AuthShell({ title, lede, children }) {
  return (
    <div className="auth">
      <aside className="auth-art">
        <Link to="/" className="auth-brand"><Mark /> studio mint<span>.</span></Link>
        <p>Good things come<br />together, <em>naturally.</em></p>
      </aside>
      <main className="auth-main">
        <div className="auth-card">
          <p className="eyebrow">TEAM WORKSPACE</p>
          <h1>{title}</h1>
          {lede && <p className="auth-lede">{lede}</p>}
          {children}
        </div>
      </main>
    </div>
  );
}

function AuthForm({ fields, submit, cta, onDone }) {
  const [values, setValues] = useState({});
  const [state, setState] = useState({ busy: false, error: '' });
  return (
    <form className="auth-form" onSubmit={async event => {
      event.preventDefault();
      setState({ busy: true, error: '' });
      try { onDone(await submit(values)); } catch (problem) { setState({ busy: false, error: problem.message }); }
    }}>
      {fields.map(field => (
        <label key={field.name}>{field.label}
          <input name={field.name} type={field.type || 'text'} autoComplete={field.autoComplete} required={field.required !== false} minLength={field.minLength} maxLength={field.maxLength || 254} value={values[field.name] ?? field.value ?? ''} readOnly={field.readOnly} onChange={event => setValues(current => ({ ...current, [field.name]: event.target.value }))} />
          {field.hint && <small>{field.hint}</small>}
        </label>
      ))}
      {state.error && <p className="auth-error" role="alert">{state.error}</p>}
      <button className="btn" disabled={state.busy}>{state.busy ? 'One moment…' : cta} <ArrowUpRight /></button>
    </form>
  );
}

function Setup({ onDone }) {
  return (
    <AuthShell title="Set up your studio" lede="Create the first administrator. Everyone else joins by invitation.">
      <AuthForm cta="Create the studio" onDone={onDone} submit={values => api('/setup', { method: 'POST', body: values })} fields={[
        { name: 'name', label: 'Your name', autoComplete: 'name', maxLength: 80 },
        { name: 'email', label: 'Work email', type: 'email', autoComplete: 'email' },
        { name: 'password', label: 'Password', type: 'password', autoComplete: 'new-password', minLength: 12, maxLength: 1024, hint: 'At least 12 characters.' },
        { name: 'setupToken', label: 'Setup token (remote setup only)', type: 'password', required: false, autoComplete: 'off' },
      ]} />
    </AuthShell>
  );
}

function Login({ onDone }) {
  return (
    <AuthShell title="Welcome back" lede="Sign in to continue with your team’s projects.">
      <AuthForm cta="Sign in" onDone={onDone} submit={values => api('/login', { method: 'POST', body: values })} fields={[
        { name: 'email', label: 'Work email', type: 'email', autoComplete: 'username' },
        { name: 'password', label: 'Password', type: 'password', autoComplete: 'current-password', maxLength: 1024 },
      ]} />
    </AuthShell>
  );
}

function Join({ onDone }) {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [invite, setInvite] = useState(undefined);
  useEffect(() => { api(`/invites/${encodeURIComponent(token)}`).then(setInvite).catch(() => setInvite(null)); }, [token]);
  if (invite === undefined) return <AuthShell title="Checking your invitation…" />;
  if (!invite) return <AuthShell title="This invitation has ended" lede="It expired or has already been used. Ask your studio administrator for a new link."><Link className="btn" to="/team">Go to sign in <ArrowUpRight /></Link></AuthShell>;
  return (
    <AuthShell title="Join the studio" lede={`You’ve been invited as ${invite.role === 'admin' ? 'an administrator' : 'a designer'}.`}>
      <AuthForm cta="Join the team" onDone={onDone} submit={values => api('/invites/accept', { method: 'POST', body: { ...values, token, email: invite.email || values.email } })} fields={[
        { name: 'name', label: 'Your name', autoComplete: 'name', maxLength: 80 },
        invite.email ? { name: 'email', label: 'Work email', type: 'email', value: invite.email, readOnly: true, required: false } : { name: 'email', label: 'Work email', type: 'email', autoComplete: 'email' },
        { name: 'password', label: 'Password', type: 'password', autoComplete: 'new-password', minLength: 12, maxLength: 1024, hint: 'At least 12 characters.' },
      ]} />
    </AuthShell>
  );
}

const KINDS = [['residential', 'Residential'], ['commercial', 'Commercial'], ['architecture', 'Architecture'], ['hospitality', 'Hospitality'], ['other', 'Studio']];
const kindName = id => KINDS.find(([key]) => key === id)?.[1] || 'Studio';

function WorkspaceForm({ initial, onSave, onCancel }) {
  const [values, setValues] = useState(initial || { name: '', client: '', kind: 'residential', description: '' });
  const [error, setError] = useState('');
  const set = key => event => setValues(current => ({ ...current, [key]: event.target.value }));
  return (
    <form className="ws-form" onSubmit={async event => { event.preventDefault(); setError(''); try { await onSave(values); } catch (problem) { setError(problem.message); } }}>
      <input autoFocus required maxLength={80} placeholder="Workspace name — e.g. Reddy villa" value={values.name} onChange={set('name')} aria-label="Workspace name" />
      <input maxLength={80} placeholder="Client (optional)" value={values.client} onChange={set('client')} aria-label="Client" />
      <select value={values.kind} onChange={set('kind')} aria-label="Kind of work">{KINDS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
      <textarea maxLength={400} rows={2} placeholder="Brief, address or scope (optional)" value={values.description} onChange={set('description')} aria-label="Description" />
      {error && <p className="auth-error" role="alert">{error}</p>}
      <div className="ws-form-actions"><button className="btn small">Save workspace</button><button type="button" className="btn ghost small" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

function BrowserImports({ workspace, onDone }) {
  const [rooms, setRooms] = useState(null);
  const [busy, setBusy] = useState('');
  useEffect(() => { listLocal().then(setRooms).catch(() => setRooms([])); }, []);
  if (!rooms?.length) return null;
  return (
    <details className="ws-imports">
      <summary><Laptop aria-hidden="true" /> {rooms.length} design{rooms.length > 1 ? 's' : ''} saved in this browser — bring them into {workspace.name}</summary>
      <ul>
        {rooms.map(room => (
          <li key={room.id}>
            {room.thumbnail ? <img src={room.thumbnail} alt="" /> : <span className="start-thumb" />}
            <span><b>{room.name}</b><small>Edited {date(room.updatedAt)}</small></span>
            <button className="btn ghost small" disabled={busy === room.id} onClick={async () => {
              setBusy(room.id);
              try {
                const record = await getLocal(room.id);
                await api('/projects', { method: 'POST', body: { ...toProjectFile(migrateDoc(record.doc), record.thumbnail || ''), workspaceId: workspace.id } });
                onDone();
              } catch (problem) { alert(problem.message); } finally { setBusy(''); }
            }}><Upload /> {busy === room.id ? 'Saving…' : 'Save to workspace'}</button>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Workspaces() {
  const [params, setParams] = useSearchParams();
  const [workspaces, setWorkspaces] = useState(null);
  const [projects, setProjects] = useState(null);
  const [mode, setMode] = useState(null); // 'new' | 'edit'
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const activeId = params.get('workspace') || localStorage.getItem('mint.workspace') || 'studio';
  const active = workspaces?.find(entry => entry.id === activeId) || workspaces?.[0];
  const loadWorkspaces = useCallback(() => api('/workspaces').then(setWorkspaces).catch(problem => setError(problem.message)), []);
  const loadProjects = useCallback(() => { if (active) api(`/projects?workspace=${encodeURIComponent(active.id)}`).then(setProjects).catch(problem => setError(problem.message)); }, [active?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadWorkspaces(); }, [loadWorkspaces]);
  useEffect(() => { setProjects(null); loadProjects(); }, [loadProjects]);
  const open = id => { localStorage.setItem('mint.workspace', id); setParams({ workspace: id }); setMode(null); };
  const refresh = () => { loadWorkspaces(); loadProjects(); };

  return (
    <div className="ws">
      <aside className="ws-side" aria-label="Workspaces">
        <div className="ws-side-head"><h2>Workspaces</h2><button className="icon-btn" onClick={() => setMode('new')} aria-label="New workspace" title="New workspace"><FolderPlus /></button></div>
        {mode === 'new' && <WorkspaceForm onCancel={() => setMode(null)} onSave={async values => { const created = await api('/workspaces', { method: 'POST', body: values }); await loadWorkspaces(); open(created.id); }} />}
        <ul>
          {workspaces?.map(entry => (
            <li key={entry.id}>
              <button className={entry.id === active?.id ? 'is-on' : ''} onClick={() => open(entry.id)}>
                {entry.cover ? <img src={entry.cover} alt="" /> : <span className={`ws-swatch is-${entry.kind}`} />}
                <span><b>{entry.name}</b><small>{entry.client || kindName(entry.kind)} · {entry.projects} design{entry.projects === 1 ? '' : 's'}</small></span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <section className="ws-main">
        {error && <p className="auth-error" role="alert">{error}</p>}
        {active && (mode === 'edit' ? (
          <WorkspaceForm initial={active} onCancel={() => setMode(null)} onSave={async values => { await api(`/workspaces/${active.id}`, { method: 'PUT', body: values }); setMode(null); loadWorkspaces(); }} />
        ) : (
          <header className="ws-head">
            <div>
              <span className="pill">{kindName(active.kind)}</span>
              <h1>{active.name}</h1>
              <p>{[active.client, active.description].filter(Boolean).join(' — ') || 'Every design in this workspace is saved for the whole team, with revision history.'}</p>
            </div>
            <div className="ws-head-actions">
              <button className="btn ghost small" onClick={() => setMode('edit')}><Pencil /> Edit</button>
              {active.id !== 'studio' && <button className="btn ghost small" onClick={async () => {
                if (!confirm(`Delete the workspace “${active.name}”?`)) return;
                try { await api(`/workspaces/${active.id}`, { method: 'DELETE' }); localStorage.removeItem('mint.workspace'); setParams({}); loadWorkspaces(); } catch (problem) { alert(problem.message); }
              }}><Trash2 /> Delete</button>}
            </div>
          </header>
        ))}
        {active && (
          <>
            <h3 className="panel-title">Start a new design</h3>
            <div className="ws-templates">
              {ROOM_TEMPLATES.map(entry => (
                <button key={entry.id} onClick={() => navigate(`/team/studio/new?template=${entry.id}&workspace=${encodeURIComponent(active.id)}`)}>
                  <img src={entry.image} alt="" loading="lazy" />
                  <span><b>{entry.shortName}</b><small>{entry.width} × {entry.depth} m</small></span>
                  <Plus aria-hidden="true" />
                </button>
              ))}
            </div>
            <BrowserImports workspace={active} onDone={refresh} />
            <h3 className="panel-title">Designs <small>{projects?.length ?? ''}</small></h3>
            {projects && !projects.length && <p className="panel-empty">Nothing here yet. Start a design above — it saves to this workspace for the whole team.</p>}
            <ul className="project-grid">
              {projects?.map(project => (
                <li key={project.id}>
                  <Link to={`/team/studio/${project.id}`}>
                    {project.thumbnail ? <img src={project.thumbnail} alt="" /> : <span className="start-thumb" />}
                    <b>{project.name}</b>
                    <small>{project.meta?.rooms ? `${project.meta.rooms} rooms · ${project.meta.area} m² · ` : ''}Revision {project.revision} · {project.updatedBy?.name} · {date(project.updatedAt)}</small>
                  </Link>
                  <div className="project-tools">
                    <select aria-label={`Move ${project.name} to another workspace`} value={project.workspaceId} onChange={async event => {
                      try { await api(`/projects/${project.id}/workspace`, { method: 'PUT', body: { workspaceId: event.target.value } }); refresh(); } catch (problem) { alert(problem.message); }
                    }}>{workspaces?.map(entry => <option key={entry.id} value={entry.id}>{entry.id === project.workspaceId ? 'Move to…' : entry.name}</option>)}</select>
                    <button className="icon-btn" aria-label={`Delete ${project.name}`} onClick={async () => {
                      if (!confirm(`Delete “${project.name}” for the whole team?`)) return;
                      try { await api(`/projects/${project.id}`, { method: 'DELETE', headers: { 'If-Match': `"${project.revision}"` } }); refresh(); } catch (problem) { alert(problem.message); }
                    }}><Trash2 /></button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

function Enquiries() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/enquiries').then(setItems).catch(problem => setError(problem.message)); }, []);
  const update = async (id, status) => {
    try { await api(`/enquiries/${id}`, { method: 'PUT', body: { status } }); setItems(list => list.map(item => (item.id === id ? { ...item, status } : item))); } catch (problem) { alert(problem.message); }
  };
  return (
    <section>
      <div className="dash-head"><h2>Enquiries</h2><span className="dash-count">{items?.filter(item => item.status === 'new').length ?? 0} new</span></div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {items && !items.length && <p className="panel-empty">Notes from the website will appear here.</p>}
      <ul className="enquiries">
        {items?.map(item => (
          <li key={item.id} className={`is-${item.status}`}>
            <div className="enquiry-head">
              <b>{item.name}</b>
              <a href={`mailto:${encodeURIComponent(item.email)}`}><Mail /> {item.email}</a>
              {item.phone && <a href={`tel:${item.phone.replace(/[^\d+]/g, '')}`}><Phone /> {item.phone}</a>}
              {item.service && <span className="pill">{item.service}</span>}
              <small>{date(item.createdAt)}</small>
              <select value={item.status} onChange={event => update(item.id, event.target.value)} aria-label="Status">
                <option value="new">New</option><option value="replied">Replied</option><option value="archived">Archived</option>
              </select>
            </div>
            <p>{item.vision}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

const EVENT_LABELS = {
  pageview: 'Page views', section_view: 'Sections reached', project_viewed: 'Projects opened', studio_open: 'Studio opened',
  design_created: 'Designs started', design_discarded: 'Designs discarded', plan_imported: 'Plans imported', walls_traced: 'Plans traced',
  enquiry_sent: 'Enquiries sent', brief_downloaded: 'Briefs downloaded', call_clicked: 'Call taps', whatsapp_clicked: 'WhatsApp taps',
};

function Breakdown({ title, rows, labels = {} }) {
  const max = Math.max(1, ...rows.map(row => row.count));
  return (
    <div className="stat-list">
      <h3>{title}</h3>
      {rows.length ? (
        <ul>{rows.map(row => (
          <li key={row.label ?? 'none'}>
            <span>{labels[row.label] ?? row.label ?? '—'}</span><b>{row.count}</b>
            <i style={{ width: `${(row.count / max) * 100}%` }} />
          </li>
        ))}</ul>
      ) : <p className="panel-empty">Nothing yet.</p>}
    </div>
  );
}

function Analytics() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { setError(''); api(`/analytics?days=${days}`).then(setData).catch(problem => setError(problem.message)); }, [days]);
  const totals = data?.totals;
  const peak = Math.max(1, ...(data?.series.map(day => day.pageviews) ?? [0]));
  const cards = totals ? [
    ['Visitors', totals.visitors], ['Page views', totals.pageviews], ['Enquiries', totals.enquiries], ['Conversion', `${totals.conversion}%`],
    ['Studio opens', totals.studioOpens], ['Designs started', totals.designs], ['Call & WhatsApp taps', totals.calls], ['Briefs prepared', totals.briefs],
  ] : [];
  return (
    <section>
      <div className="dash-head">
        <h2>Analytics</h2>
        <div className="range" role="group" aria-label="Date range">
          {[7, 30, 90].map(value => <button key={value} className={days === value ? 'is-on' : ''} onClick={() => setDays(value)}>{value} days</button>)}
        </div>
      </div>
      <p className="fine">Cookie-free and anonymous: no IP addresses or personal details are stored, visitors are counted once per day, and Do Not Track is respected. Contact details only come from enquiries people choose to send.</p>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {data && (
        <>
          <div className="stat-cards">{cards.map(([label, value]) => <div key={label} className="stat-card"><span>{label}</span><b>{value}</b></div>)}</div>
          <div className="stat-chart" role="img" aria-label={`Daily page views from ${data.from} to ${data.to}`}>
            {data.series.map(day => (
              <span key={day.day} title={`${day.day}: ${day.visitors} visitors, ${day.pageviews} page views`}>
                <i style={{ height: `${(day.pageviews / peak) * 100}%` }} />
              </span>
            ))}
          </div>
          <div className="stat-axis"><small>{data.from}</small><small>{data.to}</small></div>
          <div className="stat-grid">
            <Breakdown title="Pages" rows={data.pages} />
            <Breakdown title="Where visitors came from" rows={data.referrers} />
            <Breakdown title="Sections reached" rows={data.sections} />
            <Breakdown title="Studio templates started" rows={data.templates} labels={Object.fromEntries(ROOM_TEMPLATES.map(template => [template.id, template.shortName]))} />
            <Breakdown title="Devices" rows={data.devices} />
            <Breakdown title="All actions" rows={data.events} labels={EVENT_LABELS} />
          </div>
        </>
      )}
    </section>
  );
}

function Team({ me }) {
  const [team, setTeam] = useState(null);
  const [invite, setInvite] = useState({ email: '', role: 'designer' });
  const [link, setLink] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api('/team').then(setTeam).catch(problem => setError(problem.message)), []);
  useEffect(() => { load(); }, [load]);
  return (
    <section>
      <div className="dash-head"><h2>Team</h2></div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <form className="invite-form" onSubmit={async event => {
        event.preventDefault(); setError('');
        try { setLink(await api('/invites', { method: 'POST', body: invite })); setInvite({ email: '', role: 'designer' }); load(); } catch (problem) { setError(problem.message); }
      }}>
        <input type="email" placeholder="Email (optional)" value={invite.email} onChange={event => setInvite({ ...invite, email: event.target.value })} aria-label="Invitation email" />
        <select value={invite.role} onChange={event => setInvite({ ...invite, role: event.target.value })} aria-label="Role"><option value="designer">Designer</option><option value="admin">Administrator</option></select>
        <button className="btn small"><UserPlus /> Create invitation</button>
      </form>
      {link && (
        <div className="invite-link">
          <p>Share this private link. It works once and expires {date(link.expiresAt)}.</p>
          <code>{link.url}</code>
          <button className="btn ghost small" onClick={() => navigator.clipboard?.writeText(link.url)}><Copy /> Copy link</button>
        </div>
      )}
      <table className="members">
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th></tr></thead>
        <tbody>
          {team?.users.map(user => (
            <tr key={user.id}>
              <td>{user.name}</td><td>{user.email}</td><td>{user.role}</td>
              <td>{user.id === me.id ? 'You' : (
                <button className={`member-toggle${user.disabled ? '' : ' is-on'}`} onClick={async () => { try { await api(`/team/${user.id}`, { method: 'PUT', body: { disabled: !user.disabled } }); load(); } catch (problem) { setError(problem.message); } }}>{user.disabled ? 'Disabled' : 'Active'}</button>
              )}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!!team?.invites.length && <p className="fine">{team.invites.length} invitation{team.invites.length > 1 ? 's' : ''} waiting to be accepted.</p>}
    </section>
  );
}

function Dashboard({ user, onSignOut }) {
  const [tab, setTab] = useState('workspaces');
  useEffect(() => { document.title = 'Team workspace — Studio Mint'; }, []);
  return (
    <div className="dash">
      <header className="dash-top">
        <Link to="/" className="auth-brand"><Mark /> studio mint<span>.</span></Link>
        <nav className="dash-tabs" aria-label="Workspace">
          {[['workspaces', 'Workspaces', FolderOpen], ['enquiries', 'Enquiries', Mail], ['analytics', 'Analytics', BarChart3], ...(user.role === 'admin' ? [['team', 'Team', UserPlus]] : [])].map(([id, label, Icon]) => (
            <button key={id} className={tab === id ? 'is-on' : ''} onClick={() => setTab(id)}><Icon aria-hidden="true" /> {label}</button>
          ))}
        </nav>
        <span className="dash-user">{user.name} · {user.role}</span>
        <button className="icon-btn" onClick={onSignOut} aria-label="Sign out" title="Sign out"><LogOut /></button>
      </header>
      <main className={`dash-main${tab === 'workspaces' ? ' is-flush' : ''}`}>
        {tab === 'workspaces' && <Workspaces />}
        {tab === 'enquiries' && <Enquiries />}
        {tab === 'analytics' && <Analytics />}
        {tab === 'team' && <Team me={user} />}
      </main>
    </div>
  );
}

function Gate({ children }) {
  const { session, error, setSession } = useSession();
  const signedIn = result => setSession({ user: result.user, needsSetup: false });
  if (error) return <AuthShell title="The workspace is unavailable" lede={`${error} Start the Python service and reload.`}><Link className="link-arrow" to="/"><ArrowLeft /> Back to Studio Mint</Link></AuthShell>;
  if (!session) return <div className="route-loading" role="status"><span className="brand-mark" aria-hidden="true" /> Opening the workspace…</div>;
  if (session.needsSetup) return <Setup onDone={signedIn} />;
  if (!session.user) return <Login onDone={signedIn} />;
  return children(session.user, async () => { try { await api('/logout', { method: 'POST' }); } finally { setSession({ user: null, needsSetup: false }); } });
}

function StudioPage() {
  const { id } = useParams();
  return <Gate>{() => <TeamStudio id={id} />}</Gate>;
}

export default function TeamApp() {
  return (
    <Routes>
      <Route index element={<Gate>{(user, signOut) => <Dashboard user={user} onSignOut={signOut} />}</Gate>} />
      <Route path="join" element={<JoinRoute />} />
      <Route path="studio/:id" element={<StudioPage />} />
      <Route path="*" element={<Navigate to="/team" replace />} />
    </Routes>
  );
}

function JoinRoute() {
  const navigate = useNavigate();
  return <Join onDone={() => navigate('/team', { replace: true })} />;
}
