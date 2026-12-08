/** Export-only recovery for projects saved on the former public-site origin. */
export async function showLegacyRecovery({ workspaceUrl }) {
  const { listProjects, getProject, downloadProject } = await import('./projects.js');
  document.body.className = 'public-site';
  document.querySelector('#app').innerHTML = '<main class="ps-recovery"><a class="ps-brand" href="/">studio mint.</a><p class="ps-eyebrow">PREVIOUS BROWSER PROJECTS</p><h1>Keep your<br><em>next chapter.</em></h1><p>Download projects saved in this browser, then import the editable files into your team’s workspace.</p><div data-recovery-projects aria-live="polite">Reading this browser’s saved projects…</div><a class="ps-button" data-workspace-link>Continue to team workspace ↗</a></main>';
  document.querySelector('[data-workspace-link]').href = workspaceUrl;
  const target = document.querySelector('[data-recovery-projects]');
  try {
    const projects = await listProjects(); target.replaceChildren();
    if (!projects.length) target.textContent = 'No previous Studio Mint projects were found in this browser.';
    for (const project of projects) { const button = document.createElement('button'); button.className = 'ps-recovery-project'; button.textContent = `Download ${project.name}`; button.addEventListener('click', async () => { button.disabled = true; try { downloadProject(await getProject(project.id)); } catch (error) { target.append(document.createTextNode(error.message)); } finally { button.disabled = false; } }); target.append(button); }
  } catch (error) { target.textContent = error.message; }
}
