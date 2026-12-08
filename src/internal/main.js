import '../fonts.css';
import './workspace.css';
import { ROOM_TEMPLATES } from '../catalog.js';
import { createTeamProjectRepository } from './project-repository.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const glyphs = {
  arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  folder: '<path d="M3 7V4h7l2 3h9v13H3Z"/>', cube: '<path d="m12 3 9 5v9l-9 5-9-5V8Zm-9 5 9 5 9-5m-9 5v9"/>',
  upload: '<path d="M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6"/>', team: '<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3m1-16a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v3"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4m-4 5v2"/>', search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  logout: '<path d="M9 3H3v18h6m5-16 7 7-7 7m7-7H8"/>', copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>', edit: '<path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15Z"/>', trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyphs[name] || glyphs.folder}</svg>`;
const mark = '<span class="ws-mark" aria-hidden="true"><i></i><i></i><i></i></span>';
const root = document.querySelector('#workspace-app');
let user, projects = [], studio, studioPromise, currentView = 'projects', noticeTimer, projectRequest = 0;
const publicBase = new URL(import.meta.env.VITE_PUBLIC_SITE_URL || 'http://localhost:5173/', location.origin);
const recoveryURL = new URL(publicBase); recoveryURL.searchParams.set('recover', '1');
const repository = createTeamProjectRepository({ onSessionExpired: showSessionRecovery });

function notice(message, type = 'info') {
  const element = document.querySelector('#workspace-notice');
  element.textContent = message; element.dataset.type = type; element.classList.add('visible');
  clearTimeout(noticeTimer); noticeTimer = setTimeout(() => element.classList.remove('visible'), type === 'error' ? 7000 : 4000);
}

function showSessionRecovery() {
  const banner = document.querySelector('[data-session-recovery]');
  if (banner) banner.hidden = false;
}

function readableDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Recently' : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

async function getStudio() {
  if (!studioPromise) studioPromise = import('../editor.js').then(({ setupStudio }) => {
    studio = setupStudio({ onToast: notice, projectRepository: repository });
    return studio;
  }).catch(error => { studioPromise = null; throw error; });
  return studioPromise;
}

let editorObserver;
function watchEditor() {
  const editor = document.querySelector('.studio-editor');
  if (!editor || editorObserver) return;
  editorObserver = new MutationObserver(() => {
    if (editor.hidden) {
      const url = new URL(location.href); url.searchParams.delete('project'); url.searchParams.delete('studio'); url.searchParams.delete('template');
      history.replaceState(null, '', `${url.pathname}${url.search}`);
      void refreshProjects();
    }
  });
  editorObserver.observe(editor, { attributes: true, attributeFilter: ['hidden'] });
}

async function openEditor(options = {}) {
  try {
    const workspace = await getStudio();
    const opening = workspace.open(options);
    watchEditor();
    if (options.projectId) {
      const url = new URL(location.href); url.searchParams.set('project', options.projectId); url.searchParams.delete('studio'); url.searchParams.delete('template');
      history.replaceState(null, '', `${url.pathname}${url.search}`);
    }
    await opening;
  } catch (error) { notice(error.message || 'The design workspace could not open.', 'error'); }
}

function renderShell() {
  root.innerHTML = `
    <a class="ws-skip" href="#team-content">Skip to projects</a>
    <aside class="ws-sidebar"><a href="/" class="ws-brand">${mark}<span>studio mint<small>TEAM WORKSPACE</small></span></a><span class="ws-private">${icon('lock')} PRIVATE STUDIO</span>
      <nav aria-label="Team workspace navigation"><button class="active" data-workspace-view="projects">${icon('folder')}Projects<span data-project-count>0</span></button>${user.role === 'admin' ? `<button data-workspace-view="team">${icon('team')}Team & access</button>` : ''}</nav>
      <div class="ws-sidebar-bottom"><a href="${esc(publicBase.href)}" target="_blank" rel="noopener">Visit the public website ${icon('arrow')}</a><div class="ws-user"><span>${esc(user.name?.slice(0, 1).toUpperCase() || 'M')}</span><div><strong>${esc(user.name)}</strong><small>${user.role === 'admin' ? 'Studio administrator' : 'Studio designer'}</small></div><button data-sign-out title="Sign out" aria-label="Sign out">${icon('logout')}</button></div></div>
    </aside>
    <div class="ws-main"><header class="ws-header"><div><span>STUDIO MINT</span><i>/</i><strong data-current-view>Projects</strong></div><div class="ws-header-right"><span class="ws-connected"><i></i>Team service connected</span><button class="ws-button ws-primary header-cta" data-open-studio>${icon('cube')}Open design studio</button></div></header>
      <main id="team-content" tabindex="-1"><section data-projects-view><div class="ws-welcome"><div><p class="ws-eyebrow">ROOM FOR YOUR NEXT IDEA</p><h1>Thoughtfully designed.<br>Uniquely <em>yours.</em></h1><p>Your team's projects, materials, models, and plans.<br>A focused place to make them come together.</p></div><div class="ws-welcome-art" aria-hidden="true"><i></i><i></i><i></i><span>M</span></div></div>
        <div class="ws-section-heading"><div><span class="ws-eyebrow">A FRESH PERSPECTIVE</span><h2>Start a space.</h2></div><button class="ws-button" data-import-project>${icon('upload')}Import a project</button></div>
        <div class="ws-templates">${ROOM_TEMPLATES.map((template, index) => `<button class="ws-template" data-start-template="${template.id}"><div>${template.id === 'empty' ? `<span class="ws-empty-plan">${icon('plus')}</span>` : `<img src="${esc(template.image)}" alt="${esc(template.shortName)} starter room inspiration">`}<span>0${index + 1}</span><i>${icon('plus')}</i></div><strong>${esc(template.shortName)}</strong><small>${template.width} × ${template.depth} m</small></button>`).join('')}</div>
        <div class="ws-section-heading ws-project-heading"><div><span class="ws-eyebrow">THE STUDIO'S SHARED WORK</span><h2>Team projects <span data-project-total>0</span></h2></div><div class="ws-project-tools"><label class="ws-search">${icon('search')}<input type="search" data-project-search aria-label="Search team projects" placeholder="Find a project"></label><button class="ws-icon-button" data-refresh-projects title="Refresh team projects" aria-label="Refresh team projects">↻</button></div></div>
        <div class="ws-project-grid" data-project-grid><p class="ws-loading">Opening team projects…</p></div>
        <div class="ws-storage-foot"><p>${icon('lock')}Saved designs and source assets are stored in this private team workspace.</p><a href="${esc(recoveryURL.href)}" target="_blank" rel="noopener">Recover previous browser projects ${icon('arrow')}</a></div>
      </section><section data-team-view hidden></section></main>
      <footer class="ws-footer"><span>Thoughtful spaces. A fresh perspective.</span><span>STUDIO MINT / INTERNAL DESIGN WORKSPACE</span></footer>
    </div>
    <input type="file" accept=".mint.json,.json" data-project-file hidden aria-label="Import Studio Mint project file">
    <dialog class="ws-dialog" data-workspace-dialog></dialog>
    <aside class="ws-session" data-session-recovery hidden role="alert"><div><strong>Sign in again to continue saving.</strong><p>Your open design is still here. Download an editable project backup from Export, or sign in in another tab and retry.</p></div><a class="ws-button ws-primary" href="/login" target="_blank" rel="noopener">Sign in</a><button class="ws-button" data-session-check>I've signed in</button></aside>`;
  root.querySelectorAll('button[data-workspace-view]').forEach(button => button.addEventListener('click', () => switchView(button.dataset.workspaceView)));
  root.querySelectorAll('button[data-start-template]').forEach(button => button.addEventListener('click', () => openEditor({ template: button.dataset.startTemplate })));
  root.querySelector('[data-open-studio]').addEventListener('click', () => openEditor());
  root.querySelector('[data-import-project]').addEventListener('click', () => root.querySelector('[data-project-file]').click());
  root.querySelector('[data-project-file]').addEventListener('change', event => { const file = event.target.files[0]; if (file) void openEditor({ file, tab: 'import' }); event.target.value = ''; });
  root.querySelector('[data-refresh-projects]').addEventListener('click', () => refreshProjects());
  root.querySelector('[data-project-search]').addEventListener('input', renderProjects);
  root.querySelector('[data-sign-out]').addEventListener('click', async () => {
    if (document.querySelector('.studio-editor .ed-save-dot.is-dirty')) {
      const action = await askProjectAction({ title: 'Sign out with unsaved changes?', text: 'Your current design has not been saved. Open the design studio to save it or download a project backup before signing out.', confirm: 'Sign out without saving', danger: true });
      if (!action) return;
    }
    try { await repository.request('/api/logout', { method: 'POST', body: '{}' }); location.assign('/login'); }
    catch (error) { notice(error.message, 'error'); }
  });
  root.querySelector('[data-session-check]').addEventListener('click', async () => {
    try { const session = await repository.request('/api/session'); if (!session.user) return notice('Sign in in the new tab, then try again.', 'error'); root.querySelector('[data-session-recovery]').hidden = true; notice('You are signed in. Retry saving your open design.'); }
    catch (error) { notice(error.message, 'error'); }
  });
}

function renderProjects() {
  const query = (root.querySelector('[data-project-search]')?.value || '').trim().toLowerCase();
  const visible = projects.filter(project => project.name.toLowerCase().includes(query));
  root.querySelector('[data-project-count]').textContent = String(projects.length);
  root.querySelector('[data-project-total]').textContent = String(projects.length).padStart(2, '0');
  const grid = root.querySelector('[data-project-grid]');
  grid.innerHTML = visible.length ? visible.map(project => `<article class="ws-project-card"><button class="ws-project-preview" data-open-project="${esc(project.id)}" aria-label="Open ${esc(project.name)}">${typeof project.thumbnail === 'string' && /^data:image\/(?:png|jpeg|webp);base64,/i.test(project.thumbnail) ? `<img src="${esc(project.thumbnail)}" alt="Preview of ${esc(project.name)}" loading="lazy">` : `<span>${icon('cube')}</span>`}<i>${icon('arrow')}</i><span class="ws-revision">REV ${String(project.revision || 1).padStart(2, '0')}</span></button><div class="ws-project-meta"><button data-open-project="${esc(project.id)}">${esc(project.name)}</button><p>Updated ${readableDate(project.updatedAt)}${project.updatedBy?.name ? ` · ${esc(project.updatedBy.name)}` : ''}</p><div><span>${esc(project.meta?.template || 'CUSTOM SPACE')}</span><div class="ws-project-actions"><button data-rename-project="${esc(project.id)}" aria-label="Rename ${esc(project.name)}" title="Rename project">${icon('edit')}</button><button data-duplicate-project="${esc(project.id)}" aria-label="Duplicate ${esc(project.name)}" title="Duplicate project">${icon('copy')}</button><button data-delete-project="${esc(project.id)}" aria-label="Delete ${esc(project.name)}" title="Delete project">${icon('trash')}</button></div></div></div></article>`).join('') : `<div class="ws-project-empty">${icon('folder')}<h3>${query ? 'A little more room to search.' : 'A little room for your first idea.'}</h3><p>${query ? 'Try another project name.' : 'Choose a starter space or import a project. Save your design to make it available to the team.'}</p>${query ? '' : `<button class="ws-button ws-primary" data-empty-start>${icon('plus')}Create a project</button>`}</div>`;
  grid.querySelectorAll('button[data-open-project]').forEach(button => button.addEventListener('click', () => openEditor({ projectId: button.dataset.openProject })));
  grid.querySelectorAll('button[data-rename-project]').forEach(button => button.addEventListener('click', () => renameProject(button.dataset.renameProject)));
  grid.querySelectorAll('button[data-duplicate-project]').forEach(button => button.addEventListener('click', async () => { try { await repository.duplicateProject(button.dataset.duplicateProject); await refreshProjects(); notice('A copy is ready for the team.'); } catch (error) { notice(error.message, 'error'); } }));
  grid.querySelectorAll('button[data-delete-project]').forEach(button => button.addEventListener('click', () => deleteProject(button.dataset.deleteProject)));
  grid.querySelector('[data-empty-start]')?.addEventListener('click', () => openEditor({ template: 'empty' }));
}

async function refreshProjects() {
  const request = ++projectRequest;
  try { const next = await repository.listProjects(); if (request !== projectRequest) return; projects = next.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))); renderProjects(); }
  catch (error) { notice(error.message, 'error'); if (!projects.length) root.querySelector('[data-project-grid]').innerHTML = `<div class="ws-project-empty"><h3>Projects could not be loaded.</h3><p>${esc(error.message)}</p><button class="ws-button" data-retry-projects>Try again</button></div>`; root.querySelector('[data-retry-projects]')?.addEventListener('click', refreshProjects); }
}

function askProjectAction({ title, text, name, confirm = 'Save', danger = false }) {
  const dialog = root.querySelector('[data-workspace-dialog]');
  dialog.returnValue = '';
  dialog.innerHTML = `<form method="dialog"><button class="ws-dialog-close" value="cancel" formnovalidate aria-label="Close dialog">${icon('close')}</button><p class="ws-eyebrow">TEAM PROJECT</p><h2>${esc(title)}</h2><p>${esc(text)}</p>${name !== undefined ? `<label>Project name<input name="projectName" value="${esc(name)}" required maxlength="80" autofocus></label>` : ''}<div class="ws-dialog-actions"><button class="ws-button" value="cancel" formnovalidate>Cancel</button><button class="ws-button ${danger ? 'ws-danger' : 'ws-primary'}" value="confirm">${esc(confirm)}</button></div></form>`;
  return new Promise(resolve => { dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm' ? { confirmed: true, name: dialog.querySelector('[name="projectName"]')?.value.trim() } : null), { once: true }); dialog.showModal(); });
}

async function renameProject(id) {
  const summary = projects.find(project => project.id === id);
  const action = await askProjectAction({ title: 'A name for your space.', text: 'The name updates for everyone in the studio.', name: summary.name });
  if (!action?.name) return;
  try { const project = await repository.getProject(id); await repository.saveProject({ ...project, revision: summary.revision, name: action.name }); await refreshProjects(); notice('Project renamed.'); }
  catch (error) { notice(error.message, 'error'); }
}

async function deleteProject(id) {
  const project = projects.find(item => item.id === id);
  const action = await askProjectAction({ title: 'Remove this team project?', text: `“${project.name}” will be removed from the shared workspace. Keep a downloaded project backup if it is still needed.`, confirm: 'Delete project', danger: true });
  if (!action) return;
  try { await repository.deleteProject(id); await refreshProjects(); notice('Project removed from the workspace.'); }
  catch (error) { notice(error.message, 'error'); }
}

async function switchView(view) {
  currentView = view === 'team' && user.role === 'admin' ? 'team' : 'projects';
  root.querySelector('[data-projects-view]').hidden = currentView !== 'projects';
  root.querySelector('[data-team-view]').hidden = currentView !== 'team';
  root.querySelector('[data-current-view]').textContent = currentView === 'team' ? 'Team & access' : 'Projects';
  root.querySelectorAll('button[data-workspace-view]').forEach(button => { button.classList.toggle('active', button.dataset.workspaceView === currentView); button.setAttribute('aria-current', button.dataset.workspaceView === currentView ? 'page' : 'false'); });
  if (currentView === 'team') await renderTeam();
}

async function renderTeam() {
  const panel = root.querySelector('[data-team-view]');
  panel.innerHTML = '<p class="ws-loading">Opening team access…</p>';
  try {
    const data = await repository.request('/api/team');
    const members = Array.isArray(data) ? data : data.users || [];
    panel.innerHTML = `<div class="ws-page-heading"><p class="ws-eyebrow">OUR PEOPLE. OUR CREATIVE SPACE.</p><h1>Make room for<br><em>what's next.</em></h1><p>Invite the people who design with you. Team members can open and save shared studio projects.</p></div><div class="ws-team-layout"><section class="ws-panel"><div class="ws-section-heading"><h2>Studio team</h2><span>${members.length} members</span></div><div class="ws-member-list">${members.map(member => `<article><span class="ws-avatar">${esc(member.name?.slice(0, 1).toUpperCase() || 'M')}</span><div><strong>${esc(member.name)}</strong><p>${esc(member.email)}</p></div><span class="ws-role">${esc(member.role)}${member.disabled ? ' · disabled' : ''}</span></article>`).join('')}</div></section><section class="ws-panel ws-invite-panel"><p class="ws-eyebrow">INVITE A COLLEAGUE</p><h2>A fresh perspective.</h2><form data-invite-form><label>Email address<input type="email" name="email" placeholder="designer@yourstudio.com" autocomplete="off"></label><label>Workspace role<select name="role"><option value="designer">Designer</option><option value="admin">Administrator</option></select></label><p>Designers use shared projects. Administrators can also invite and manage the team.</p><button class="ws-button ws-primary" type="submit">${icon('plus')}Create invitation link</button></form><div class="ws-invite-result" data-invite-result hidden><strong>Invitation ready</strong><p data-invite-expiry></p><label>Share this link with your colleague<input data-invite-url readonly></label><button class="ws-button" data-copy-invite>${icon('copy')}Copy invitation</button><small>The link is single use. Share it directly with the intended colleague.</small></div></section></div>`;
    panel.querySelector('[data-invite-form]').addEventListener('submit', async event => {
      event.preventDefault(); const form = event.currentTarget, submit = form.querySelector('[type="submit"]'); submit.disabled = true;
      try { const values = new FormData(form), invite = await repository.request('/api/invites', { method: 'POST', body: JSON.stringify({ email: values.get('email') || undefined, role: values.get('role') }) }); panel.querySelector('[data-invite-url]').value = new URL(invite.url, location.origin).href; panel.querySelector('[data-invite-expiry]').textContent = `Expires ${readableDate(invite.expiresAt)}. No message has been sent automatically.`; panel.querySelector('[data-invite-result]').hidden = false; }
      catch (error) { notice(error.message, 'error'); } finally { submit.disabled = false; }
    });
    panel.querySelector('[data-copy-invite]').addEventListener('click', async () => { const field = panel.querySelector('[data-invite-url]'); try { await navigator.clipboard.writeText(field.value); notice('Invitation link copied.'); } catch { field.focus(); field.select(); notice('Select and copy the invitation link.'); } });
  } catch (error) { panel.innerHTML = `<div class="ws-panel"><h2>Team access could not be loaded.</h2><p>${esc(error.message)}</p></div>`; }
}

async function boot() {
  try {
    const session = await repository.request('/api/session');
    if (!session.user) { location.replace(`/login?next=${encodeURIComponent(location.pathname + location.search)}`); return; }
    user = session.user; renderShell(); void refreshProjects();
    const query = new URLSearchParams(location.search);
    if (query.has('project')) void openEditor({ projectId: query.get('project') });
    else if (query.has('studio')) {
      const template = query.get('template');
      void openEditor(ROOM_TEMPLATES.some(item => item.id === template) ? { template } : {});
    }
  } catch (error) { root.innerHTML = `<main class="ws-boot-error"><p class="ws-eyebrow">STUDIO MINT / TEAM WORKSPACE</p><h1>A little more room<br>for <em>connection.</em></h1><p>${esc(error.message)}</p><a class="ws-button ws-primary" href="/">Try again ${icon('arrow')}</a><a href="/login">Return to sign in</a></main>`; }
}

void boot();
