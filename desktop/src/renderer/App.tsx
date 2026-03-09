import { createElement, useEffect, useRef, useState } from 'react';

import type { DevStatus, LayoutState, ProjectListItem, ProjectRecord, VideoPack, WorkspaceSnapshot } from '@youtube-coach/shared';

const h = createElement;

function splitLines(value: string) {
 return value.split(/\r?\n/).map((entry) => entry.trim()).filter(Boolean);
}

function joinLines(values?: string[]) {
 return (values ?? []).join('\n');
}

function getDraftSignature(project: ProjectRecord) {
 return JSON.stringify({
  projectId: project.projectId,
  name: project.name,
  status: project.status,
  brief: project.brief,
  profile: project.profile,
  research: project.research,
  ideas: project.ideas,
  selectedIdeaId: project.selectedIdeaId,
  pack: project.pack,
  createdAt: project.createdAt,
 });
}

function App() {
 const [project, setProject] = useState<ProjectRecord | null>(null);
 const [projects, setProjects] = useState<ProjectListItem[]>([]);
 const [status, setStatus] = useState('loading');
 const [exportJson, setExportJson] = useState('');
 const [devStatus, setDevStatus] = useState<DevStatus | null>(null);
 const [layout, setLayout] = useState<LayoutState>({ chatPaneWidth: 620, minChatPaneWidth: 420, splitterWidth: 12 });
 const [saveState, setSaveState] = useState<'idle' | 'dirty' | 'saving' | 'saved' | 'error'>('idle');
 const [lastSavedAt, setLastSavedAt] = useState('');
 const syncedSignatureRef = useRef('');
 const autosaveTimerRef = useRef<number | undefined>(undefined);
 const isHydratingRef = useRef(true);

 function refreshProjects() {
  void window.coachDesktop.listProjects().then(setProjects);
 }

 function applySnapshot(snapshot: WorkspaceSnapshot) {
  setProject(snapshot.project);
  setStatus(String(snapshot.status));
  setExportJson(snapshot.exportJson ?? '');
  syncedSignatureRef.current = getDraftSignature(snapshot.project);
  setSaveState('saved');
  setLastSavedAt(new Date().toLocaleTimeString());
  refreshProjects();
 }

 useEffect(() => {
  let disposed = false;

  void Promise.all([
   window.coachDesktop.getSnapshot(),
   window.coachDesktop.listProjects(),
   window.coachDesktop.getDevStatus(),
   window.coachDesktop.getLayout(),
  ]).then(([snapshot, listedProjects, nextDevStatus, nextLayout]) => {
   if (disposed) return;
   applySnapshot(snapshot);
   setProjects(listedProjects);
   setDevStatus(nextDevStatus);
   setLayout(nextLayout);
   isHydratingRef.current = false;
  });

  const unsubscribeWorkspace = window.coachDesktop.onWorkspaceChanged((snapshot) => {
   if (!disposed) applySnapshot(snapshot);
  });
  const unsubscribeLayout = window.coachDesktop.onLayoutChanged((nextLayout) => {
   if (!disposed) setLayout(nextLayout);
  });

  return () => {
   disposed = true;
   if (autosaveTimerRef.current) {
    window.clearTimeout(autosaveTimerRef.current);
   }
   unsubscribeWorkspace();
   unsubscribeLayout();
  };
 }, []);

 useEffect(() => {
  if (!project || isHydratingRef.current) {
   return;
  }

  const currentSignature = getDraftSignature(project);
  if (currentSignature === syncedSignatureRef.current) {
   return;
  }

  setSaveState('dirty');
  if (autosaveTimerRef.current) {
   window.clearTimeout(autosaveTimerRef.current);
  }

  autosaveTimerRef.current = window.setTimeout(() => {
   autosaveTimerRef.current = undefined;
   setSaveState('saving');
   void window.coachDesktop
    .saveDraft(project)
    .then((snapshot) => {
     applySnapshot(snapshot);
    })
    .catch(() => {
     setSaveState('error');
    });
  }, 1200);

  return () => {
   if (autosaveTimerRef.current) {
    window.clearTimeout(autosaveTimerRef.current);
   }
  };
 }, [project]);

 async function runAction(action: string, args: Record<string, unknown>) {
  const snapshot = await window.coachDesktop.runAction({ action: action as any, args });
  applySnapshot(snapshot);
 }

 function updateProfile(field: keyof ProjectRecord['profile'], value: string) {
  setProject((current) =>
   current
    ? {
       ...current,
       profile: {
        ...current.profile,
        [field]: value,
       },
       stateVersion: current.stateVersion + 1,
      }
    : current,
  );
 }

 function updatePackList(field: keyof VideoPack, value: string) {
  setProject((current) =>
   current?.pack
    ? {
       ...current,
       pack: {
        ...current.pack,
        [field]: splitLines(value),
       },
       stateVersion: current.stateVersion + 1,
      }
    : current,
  );
 }

 function startDrag(event: React.MouseEvent<HTMLDivElement>) {
  event.preventDefault();

  function handleMove(moveEvent: MouseEvent) {
   const nextWidth = Math.max(layout.minChatPaneWidth, window.innerWidth - moveEvent.clientX);
   setLayout((current) => ({ ...current, chatPaneWidth: nextWidth }));
   void window.coachDesktop.setChatPaneWidth(nextWidth).then(setLayout);
  }

  function handleUp() {
   window.removeEventListener('mousemove', handleMove);
   window.removeEventListener('mouseup', handleUp);
  }

  window.addEventListener('mousemove', handleMove);
  window.addEventListener('mouseup', handleUp);
 }

 if (!project || !devStatus) {
  return h('main', { className: 'loading-screen' }, h('p', null, 'Booting the Linux-first workspace...'));
 }

 return h(
  'main',
  {
   className: 'desktop-shell',
   style: {
    ['--chat-width' as any]: `${layout.chatPaneWidth}px`,
    ['--splitter-width' as any]: `${layout.splitterWidth}px`,
   },
  },
  h(
   'section',
   { className: 'studio-pane' },
   h(
    'header',
    { className: 'hero' },
    h('p', { className: 'eyebrow' }, 'Linux-first creator cockpit'),
    h('h1', null, project.name),
    h(
     'p',
     { className: 'hero-copy' },
     'The left pane is your structured studio. The right pane is a real persistent ChatGPT browser session docked inside Electron.',
    ),
    h(
     'div',
     { className: 'badge-row' },
     h('span', { className: 'badge' }, `Status: ${status}`),
     h('span', { className: 'badge' }, `Project: ${project.projectId}`),
     h('span', { className: 'badge' }, `SQLite: ${devStatus.databasePath}`),
     h('span', { className: `badge badge-save badge-${saveState}` }, `Draft: ${saveState}${lastSavedAt ? ` · ${lastSavedAt}` : ''}`),
    ),
   ),
   h(
    'div',
    { className: 'toolbar' },
    h(
     'button',
     {
      onClick: () =>
       runAction('open_workspace', {
        projectName: 'New YouTube Coach Project',
        brief: 'Build a stronger YouTube concept from strategy to script.',
        profile: project.profile,
       }),
     },
     'New Project',
    ),
    h('button', { onClick: () => runAction('open_workspace', { projectId: project.projectId, projectName: project.name, brief: project.brief, profile: project.profile }) }, 'Sync'),
    h('button', { onClick: () => runAction('analyze_youtube_landscape', { projectId: project.projectId }) }, 'Analyze'),
    h('button', { onClick: () => runAction('generate_video_ideas', { projectId: project.projectId, count: 3 }) }, 'Generate Ideas'),
    h('button', { onClick: () => runAction('build_video_pack', { projectId: project.projectId, ideaId: project.selectedIdeaId }) }, 'Build Pack'),
    h('button', { onClick: () => window.coachDesktop.saveDraft(project).then(applySnapshot) }, 'Save Now'),
    h('button', { onClick: () => runAction('export_project_json', { projectId: project.projectId }) }, 'Export'),
   ),
   h(
    'div',
    { className: 'studio-grid' },
    h(
     'div',
     { className: 'column' },
     h(
      'section',
      { className: 'panel' },
      h('h2', null, 'Project brief'),
      h(
       'div',
       { className: 'stack' },
       h('input', {
        value: project.name,
        onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
         setProject((current) => current ? { ...current, name: event.target.value, stateVersion: current.stateVersion + 1 } : current),
        placeholder: 'Project name',
       }),
       h('textarea', {
        rows: 5,
        value: project.brief,
        onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) =>
         setProject((current) => current ? { ...current, brief: event.target.value, stateVersion: current.stateVersion + 1 } : current),
       }),
       h('input', { value: project.profile.niche, onChange: (event: React.ChangeEvent<HTMLInputElement>) => updateProfile('niche', event.target.value), placeholder: 'Niche' }),
       h('input', { value: project.profile.audience, onChange: (event: React.ChangeEvent<HTMLInputElement>) => updateProfile('audience', event.target.value), placeholder: 'Audience' }),
       h('input', { value: project.profile.tone, onChange: (event: React.ChangeEvent<HTMLInputElement>) => updateProfile('tone', event.target.value), placeholder: 'Tone' }),
      ),
     ),
     h(
      'section',
      { className: 'panel' },
      h('h2', null, 'Projects'),
      h(
       'div',
       { className: 'stack' },
       ...projects.map((entry) =>
        h(
         'button',
         {
          key: entry.projectId,
          className: `project-chip${entry.projectId === project.projectId ? ' active' : ''}`,
          onClick: () => runAction('load_project', { projectId: entry.projectId }),
         },
         `${entry.name} · ${entry.status}`,
        ),
       ),
      ),
     ),
     h(
      'section',
      { className: 'panel' },
      h('h2', null, 'Research'),
      project.research
       ? h(
          'div',
          { className: 'stack' },
          h('p', { className: 'muted' }, project.research.summary),
          h('p', null, `Pillars: ${project.research.contentPillars.join(', ')}`),
          h('ul', null, ...project.research.opportunities.map((item) => h('li', { key: item }, item))),
         )
       : h('p', { className: 'muted' }, 'Run research to populate this section.'),
     ),
     h(
      'section',
      { className: 'panel' },
      h('h2', null, 'Dev status'),
      h(
       'div',
       { className: 'stack' },
       h('code', { className: 'inline-box' }, devStatus.localMcpUrl),
       devStatus.publicMcpUrl
        ? h(
           'button',
           { className: 'link-button', onClick: () => void window.coachDesktop.openExternal(devStatus.publicMcpUrl) },
           `Open public MCP: ${devStatus.publicMcpUrl}`,
          )
        : h('p', { className: 'muted' }, 'Set PUBLIC_MCP_URL when your Cloudflare tunnel is up.'),
       h('p', { className: 'muted' }, `Chat dock URL: ${devStatus.chatUrl}`),
      ),
     ),
    ),
    h(
     'div',
     { className: 'column' },
     h(
      'section',
      { className: 'panel' },
      h('h2', null, 'Ideas'),
      h(
       'div',
       { className: 'stack' },
       ...project.ideas.map((idea) =>
        h(
         'article',
         { key: idea.id, className: 'idea-card' },
         h(
          'div',
          { className: 'idea-head' },
          h('strong', null, idea.title),
          h('span', { className: 'score' }, String(idea.score)),
         ),
         h('p', null, idea.angle),
         h('p', { className: 'muted' }, idea.hook),
         h(
          'div',
          { className: 'idea-actions' },
          h(
           'button',
           {
            onClick: () =>
             setProject((current) => current ? { ...current, selectedIdeaId: idea.id, stateVersion: current.stateVersion + 1 } : current),
           },
           'Select',
          ),
          h('button', { onClick: () => runAction('build_video_pack', { projectId: project.projectId, ideaId: idea.id }) }, 'Build'),
         ),
        ),
       ),
      ),
     ),
     h(
      'section',
      { className: 'panel' },
      h('h2', null, 'Pack editor'),
      project.pack
       ? h(
          'div',
          { className: 'stack' },
          h('input', {
           value: project.pack.angle,
           onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
            setProject((current) =>
             current?.pack
              ? { ...current, pack: { ...current.pack, angle: event.target.value }, stateVersion: current.stateVersion + 1 }
              : current,
            ),
          }),
          h('input', {
           value: project.pack.hook,
           onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
            setProject((current) =>
             current?.pack
              ? { ...current, pack: { ...current.pack, hook: event.target.value }, stateVersion: current.stateVersion + 1 }
              : current,
            ),
          }),
          h('textarea', { rows: 4, value: joinLines(project.pack.titles), onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => updatePackList('titles', event.target.value) }),
          h('textarea', {
           rows: 5,
           value: project.pack.description,
           onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) =>
            setProject((current) =>
             current?.pack
              ? { ...current, pack: { ...current.pack, description: event.target.value }, stateVersion: current.stateVersion + 1 }
              : current,
            ),
          }),
          h('textarea', {
           rows: 4,
           value: project.pack.thumbnailBrief,
           onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) =>
            setProject((current) =>
             current?.pack
              ? { ...current, pack: { ...current.pack, thumbnailBrief: event.target.value }, stateVersion: current.stateVersion + 1 }
              : current,
            ),
          }),
          h('textarea', { rows: 5, value: joinLines(project.pack.outline), onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => updatePackList('outline', event.target.value) }),
          h('textarea', { rows: 6, value: joinLines(project.pack.script), onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => updatePackList('script', event.target.value) }),
          h('textarea', { rows: 5, value: joinLines(project.pack.storyboard), onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => updatePackList('storyboard', event.target.value) }),
          h('textarea', {
           rows: 3,
           value: project.pack.cta,
           onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) =>
            setProject((current) =>
             current?.pack
              ? { ...current, pack: { ...current.pack, cta: event.target.value }, stateVersion: current.stateVersion + 1 }
              : current,
            ),
          }),
          h('textarea', { rows: 4, value: joinLines(project.pack.filmingChecklist), onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => updatePackList('filmingChecklist', event.target.value) }),
          h('button', { onClick: () => window.coachDesktop.saveDraft(project).then(applySnapshot) }, 'Save pack changes'),
         )
       : h('p', { className: 'muted' }, 'Build a creator pack from one selected idea.'),
     ),
     h(
      'section',
      { className: 'panel' },
      h('h2', null, 'JSON export'),
      exportJson ? h('pre', { className: 'export-box' }, exportJson) : h('p', { className: 'muted' }, 'Export will appear here after you run the export action.'),
     ),
    ),
   ),
  ),
  h('div', { className: 'splitter', onMouseDown: startDrag }),
  h(
   'aside',
   { className: 'chat-placeholder' },
   h('div', { className: 'chat-placeholder-card' }, h('p', null, 'ChatGPT is docked here through a persistent WebContentsView session.')),
  ),
 );
}

export default App;
