import { createElement, useEffect, useRef, useState } from 'react';

type ChannelProfile = {
 channelName: string;
 niche: string;
 audience: string;
 language: string;
 tone: string;
 primaryFormat: string;
 goals: string[];
 channelUrl?: string;
 competitorUrls: string[];
 differentiators: string[];
 postingCadence?: string;
};

type ResearchSnapshot = {
 apiStatus: string;
 analyzedAt: string;
 summary: string;
 opportunities: string[];
 contentPillars: string[];
 riskNotes: string[];
 trendingTopics: string[];
 competitorSignals: Array<{ title: string; url: string; note: string; source: string }>;
};

type VideoIdea = {
 id: string;
 title: string;
 angle: string;
 hook: string;
 whyNow: string;
 targetAudience: string;
 differentiator: string;
 score: number;
 keyPoints: string[];
 packaging: { workingTitles: string[]; thumbnailConcept: string; promise: string };
};

type VideoPack = {
 ideaId: string;
 angle: string;
 hook: string;
 titles: string[];
 description: string;
 thumbnailBrief: string;
 outline: string[];
 script: string[];
 storyboard: string[];
 cta: string;
 filmingChecklist: string[];
};

type ProjectRecord = {
 projectId: string;
 name: string;
 status: string;
 brief: string;
 profile: ChannelProfile;
 research?: ResearchSnapshot;
 ideas: VideoIdea[];
 selectedIdeaId?: string;
 pack?: VideoPack;
 createdAt: string;
 updatedAt: string;
 stateVersion: number;
};

const h = createElement;

function nowIso() {
 return new Date().toISOString();
}

function splitLines(value: string) {
 return value.split(/\r?\n/).map((entry) => entry.trim()).filter(Boolean);
}

function joinLines(values?: string[]) {
 return (values ?? []).join('\n');
}

function makeProject(): ProjectRecord {
 const timestamp = nowIso();
 return {
 projectId: 'standalone-demo',
 name: 'YouTube Coach Demo',
 status: 'draft',
 brief: 'Help a creator go from rough angle to publishable long-form YouTube pack.',
 profile: {
 channelName: 'My YouTube Channel',
 niche: 'YouTube growth',
 audience: 'ambitious creators',
 language: 'fr',
 tone: 'clear, tactical, energizing',
 primaryFormat: 'long-form',
 goals: ['Build a consistent YouTube system'],
 competitorUrls: [],
 differentiators: ['Practical coaching', 'Fast execution'],
 },
 ideas: [],
 createdAt: timestamp,
 updatedAt: timestamp,
 stateVersion: 1,
 };
}

function buildClientIdeas(project: ProjectRecord) {
 return [
 { id: 'idea-1', title: 'The creator system behind small-channel growth', angle: 'Turn vague effort into a repeatable publishing loop.', hook: 'Most creators do more work than they need because they never build a system.', whyNow: 'This topic is practical, searchable, and easy to extend into a series.', targetAudience: project.profile.audience, differentiator: 'Actionable coaching', score: 91, keyPoints: ['Show the hidden bottleneck.', 'Give a three-step system.', 'End with one filming assignment.'], packaging: { workingTitles: ['The growth system I wish I had sooner', 'Why your YouTube workflow is slower than it should be', 'A better creator operating system'], thumbnailConcept: 'One bold promise plus a process diagram.', promise: 'A clear publishing system.' } },
 { id: 'idea-2', title: 'How to package a video so people actually click', angle: 'Use packaging as strategy, not decoration.', hook: 'The title and thumbnail are part of the idea, not the last step.', whyNow: 'Packaging is one of the fastest wins for a new channel.', targetAudience: project.profile.audience, differentiator: 'Practical coaching', score: 87, keyPoints: ['Clarify the promise.', 'Match title and thumbnail.', 'Stress-test the first impression.'], packaging: { workingTitles: ['The packaging framework for better YouTube clicks', 'Why good videos still die on YouTube', 'The thumbnail-title system I use now'], thumbnailConcept: 'Split screen of weak vs strong promise.', promise: 'Better clicks with the same effort.' } },
 ];
}

function buildClientPack(idea: VideoIdea): VideoPack {
 return {
 ideaId: idea.id,
 angle: idea.angle,
 hook: idea.hook,
 titles: [...idea.packaging.workingTitles],
 description: 'This video shows creators how to move from theory to a repeatable YouTube workflow.',
 thumbnailBrief: idea.packaging.thumbnailConcept,
 outline: ['Hook', 'Context', 'Framework', 'Example', 'CTA'],
 script: ['Open with the pain.', 'Name the mistake.', 'Teach the system.', 'Close with one action.'],
 storyboard: ['Talking head', 'On-screen framework', 'Examples', 'Direct CTA'],
 cta: 'Comment with the video you are shipping next.',
 filmingChecklist: ['Lock the title first.', 'Record three hook variations.', 'Capture visual proof.'],
 };
}

function App() {
 const [project, setProject] = useState<ProjectRecord>(makeProject());
 const [status, setStatus] = useState('standalone');
 const [exportJson, setExportJson] = useState('');
 const [hostMode, setHostMode] = useState<'standalone' | 'chatgpt'>('standalone');
 const requestIdRef = useRef(0);
 const pendingRef = useRef(new Map<number, (value: any) => void>());

 function applyStructuredContent(payload: any) {
 if (!payload) return;
 if (payload.project) setProject(payload.project as ProjectRecord);
 if (payload.status) setStatus(String(payload.status));
 if (payload.exportJson) setExportJson(String(payload.exportJson));
 }

 useEffect(() => {
 const openai = (window as any).openai;
 if (openai?.toolOutput) {
 applyStructuredContent(openai.toolOutput);
 setHostMode('chatgpt');
 }
 function handleMessage(event: MessageEvent) {
 if (event.source !== window.parent) return;
 const message = event.data;
 if (!message || message.jsonrpc !== '2.0') return;
 if (typeof message.id === 'number') {
 const pending = pendingRef.current.get(message.id);
 if (!pending) return;
 pendingRef.current.delete(message.id);
 pending(message.result);
 return;
 }
 if (message.method === 'ui/notifications/tool-result') {
 applyStructuredContent(message.params?.structuredContent);
 }
 }
 window.addEventListener('message', handleMessage);
 return () => window.removeEventListener('message', handleMessage);
 }, []);

 async function rpcRequest(method: string, params: any) {
 const id = requestIdRef.current + 1;
 requestIdRef.current = id;
 const promise = new Promise<any>((resolve) => pendingRef.current.set(id, resolve));
 window.parent.postMessage({ jsonrpc: '2.0', id, method, params }, '*');
 return promise;
 }

 async function callTool(name: string, args: any) {
 const openai = (window as any).openai;
 if (openai?.callTool) {
 setHostMode('chatgpt');
 const result = await openai.callTool(name, args);
 applyStructuredContent(result?.structuredContent ?? result);
 return;
 }
 if (window.parent !== window) {
 setHostMode('chatgpt');
 await rpcRequest('ui/initialize', { appInfo: { name: 'youtube-coach-widget', version: '0.1.0' }, appCapabilities: {}, protocolVersion: '2026-01-26' });
 window.parent.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/initialized', params: {} }, '*');
 const result = await rpcRequest('tools/call', { name, arguments: args });
 applyStructuredContent(result?.structuredContent ?? result);
 return;
 }
 if (name === 'analyze_youtube_landscape') {
 setProject((current) => ({ ...current, status: 'researched', research: { apiStatus: 'fallback', analyzedAt: nowIso(), summary: 'Standalone mode: using local demo research.', opportunities: ['Create one sharp promise.', 'Tie packaging to the idea.', 'Turn strategy into a filming system.'], contentPillars: ['Creator systems', 'Packaging', 'Publishing workflow'], riskNotes: ['Avoid generic tutorials.'], trendingTopics: ['creator systems', 'packaging'], competitorSignals: [] }, stateVersion: current.stateVersion + 1 }));
 setStatus('research-ready');
 return;
 }
 if (name === 'generate_video_ideas') {
 setProject((current) => ({ ...current, ideas: buildClientIdeas(current), stateVersion: current.stateVersion + 1 }));
 setStatus('ideas-ready');
 return;
 }
 if (name === 'build_video_pack') {
 setProject((current) => { const idea = current.ideas.find((item) => item.id === current.selectedIdeaId) ?? current.ideas[0]; return idea ? { ...current, pack: buildClientPack(idea), selectedIdeaId: idea.id, status: 'pack-built', stateVersion: current.stateVersion + 1 } : current; });
 setStatus('pack-ready');
 return;
 }
 if (name === 'save_project') {
 setProject((current) => ({ ...current, updatedAt: nowIso(), stateVersion: current.stateVersion + 1 }));
 setStatus('saved');
 return;
 }
 if (name === 'export_project_json') {
 setExportJson(JSON.stringify(project, null, 2));
 setStatus('export-ready');
 }
 }

 function updateProfile(field: keyof ChannelProfile, value: string) {
 setProject((current) => ({ ...current, profile: { ...current.profile, [field]: value }, stateVersion: current.stateVersion + 1 }));
 }

 function updatePackList(field: keyof VideoPack, value: string) {
 setProject((current) => current.pack ? ({ ...current, pack: { ...current.pack, [field]: splitLines(value) }, stateVersion: current.stateVersion + 1 }) : current);
 }

 function section(title: string, body: any) {
 return h('section', { className: 'panel' }, h('h2', null, title), body);
 }

 return h('div', { className: 'app-shell' },
 h('header', { className: 'hero' },
 h('p', { className: 'eyebrow' }, 'YouTube Coach'),
 h('h1', null, project.name),
 h('p', { className: 'hero-copy' }, 'Use the chat for strategy and this workspace for structured editing, saving, and export.'),
 h('div', { className: 'badge-row' }, h('span', { className: 'badge' }, 'Mode: ' + hostMode), h('span', { className: 'badge' }, 'Status: ' + status), h('span', { className: 'badge' }, 'Project: ' + project.projectId))
 ),
 h('div', { className: 'toolbar' },
 h('button', { onClick: () => callTool('open_workspace', { projectId: project.projectId, projectName: project.name, brief: project.brief, profile: project.profile }) }, 'Open / Sync'),
 h('button', { onClick: () => callTool('analyze_youtube_landscape', { projectId: project.projectId }) }, 'Analyze'),
 h('button', { onClick: () => callTool('generate_video_ideas', { projectId: project.projectId, count: 3 }) }, 'Ideas'),
 h('button', { onClick: () => callTool('build_video_pack', { projectId: project.projectId, ideaId: project.selectedIdeaId }) }, 'Build Pack'),
 h('button', { onClick: () => callTool('save_project', { project }) }, 'Save'),
 h('button', { onClick: () => callTool('load_project', { projectId: project.projectId }) }, 'Load'),
 h('button', { onClick: () => callTool('export_project_json', { projectId: project.projectId }) }, 'Export')
 ),
 h('div', { className: 'workspace-grid' },
 h('div', { className: 'column' },
 section('Project Brief', h('div', { className: 'stack' },
 h('input', { value: project.name, onChange: (event: any) => setProject((current) => ({ ...current, name: event.target.value, stateVersion: current.stateVersion + 1 })), placeholder: 'Project name' }),
 h('textarea', { rows: 5, value: project.brief, onChange: (event: any) => setProject((current) => ({ ...current, brief: event.target.value, stateVersion: current.stateVersion + 1 })) }),
 h('input', { value: project.profile.niche, onChange: (event: any) => updateProfile('niche', event.target.value), placeholder: 'Niche' }),
 h('input', { value: project.profile.audience, onChange: (event: any) => updateProfile('audience', event.target.value), placeholder: 'Audience' }),
 h('input', { value: project.profile.tone, onChange: (event: any) => updateProfile('tone', event.target.value), placeholder: 'Tone' })
 )),
 section('Research', project.research ? h('div', { className: 'stack' }, h('p', { className: 'muted' }, project.research.summary), h('p', null, 'Pillars: ' + project.research.contentPillars.join(', ')), h('ul', null, ...project.research.opportunities.map((item) => h('li', { key: item }, item)))) : h('p', { className: 'muted' }, 'Run research to populate this section.')),
 section('Ideas', h('div', { className: 'stack' }, ...project.ideas.map((idea) => h('article', { key: idea.id, className: 'idea-card' }, h('div', { className: 'idea-head' }, h('strong', null, idea.title), h('span', { className: 'score' }, String(idea.score))), h('p', null, idea.angle), h('p', { className: 'muted' }, idea.hook), h('div', { className: 'idea-actions' }, h('button', { onClick: () => setProject((current) => ({ ...current, selectedIdeaId: idea.id })) }, 'Select'), h('button', { onClick: () => callTool('build_video_pack', { projectId: project.projectId, ideaId: idea.id }) }, 'Build')) ))))
 ),
 h('div', { className: 'column' },
 section('Pack Editor', project.pack ? h('div', { className: 'stack' },
 h('input', { value: project.pack.angle, onChange: (event: any) => setProject((current) => current.pack ? ({ ...current, pack: { ...current.pack, angle: event.target.value }, stateVersion: current.stateVersion + 1 }) : current), placeholder: 'Angle' }),
 h('input', { value: project.pack.hook, onChange: (event: any) => setProject((current) => current.pack ? ({ ...current, pack: { ...current.pack, hook: event.target.value }, stateVersion: current.stateVersion + 1 }) : current), placeholder: 'Hook' }),
 h('textarea', { rows: 4, value: joinLines(project.pack.titles), onChange: (event: any) => updatePackList('titles', event.target.value) }),
 h('textarea', { rows: 5, value: project.pack.description, onChange: (event: any) => setProject((current) => current.pack ? ({ ...current, pack: { ...current.pack, description: event.target.value }, stateVersion: current.stateVersion + 1 }) : current) }),
 h('textarea', { rows: 4, value: project.pack.thumbnailBrief, onChange: (event: any) => setProject((current) => current.pack ? ({ ...current, pack: { ...current.pack, thumbnailBrief: event.target.value }, stateVersion: current.stateVersion + 1 }) : current) }),
 h('textarea', { rows: 5, value: joinLines(project.pack.outline), onChange: (event: any) => updatePackList('outline', event.target.value) }),
 h('textarea', { rows: 6, value: joinLines(project.pack.script), onChange: (event: any) => updatePackList('script', event.target.value) }),
 h('textarea', { rows: 5, value: joinLines(project.pack.storyboard), onChange: (event: any) => updatePackList('storyboard', event.target.value) }),
 h('textarea', { rows: 3, value: project.pack.cta, onChange: (event: any) => setProject((current) => current.pack ? ({ ...current, pack: { ...current.pack, cta: event.target.value }, stateVersion: current.stateVersion + 1 }) : current) }),
 h('textarea', { rows: 4, value: joinLines(project.pack.filmingChecklist), onChange: (event: any) => updatePackList('filmingChecklist', event.target.value) }),
 h('button', { onClick: () => callTool('save_project', { project }) }, 'Save Pack Changes')
 ) : h('p', { className: 'muted' }, 'Build a creator pack from one selected idea.')),
 section('JSON Export', exportJson ? h('pre', { className: 'export-box' }, exportJson) : h('p', { className: 'muted' }, 'Export will appear here after you run the export action.'))
 )
 )
 );
}

export default App;

