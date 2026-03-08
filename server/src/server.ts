import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { RESOURCE_MIME_TYPE, registerAppResource, registerAppTool } from '@modelcontextprotocol/ext-apps/server';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ROOT = path.resolve(__dirname, '..');
const APP_ROOT = path.resolve(SERVER_ROOT, '..');
const STORE_DIR = path.join(SERVER_ROOT, 'data', 'projects');
const WEB_DIST_DIR = path.join(APP_ROOT, 'web', 'dist');
const FALLBACK_WIDGET_PATH = path.join(SERVER_ROOT, 'public', 'widget.html');
const WIDGET_URI = 'ui://youtube-coach/workspace-v1.html';
const PORT = Number(process.env.PORT ?? '8787');
const MCP_PATH = '/mcp';
const WIDGET_DOMAIN = (process.env.WIDGET_DOMAIN ?? '').trim();
const WIDGET_BASE_URL = WIDGET_DOMAIN || 'http://localhost:' + PORT;

interface ChannelProfile {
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
}

interface ResearchSignal {
 title: string;
 url: string;
 note: string;
 source: string;
}

interface ResearchSnapshot {
 apiStatus: 'connected' | 'fallback';
 analyzedAt: string;
 summary: string;
 opportunities: string[];
 contentPillars: string[];
 riskNotes: string[];
 trendingTopics: string[];
 competitorSignals: ResearchSignal[];
}

interface VideoIdea {
 id: string;
 title: string;
 angle: string;
 hook: string;
 whyNow: string;
 targetAudience: string;
 differentiator: string;
 score: number;
 scoreBreakdown: { novelty: number; searchFit: number; authorityFit: number; productionEase: number };
 keyPoints: string[];
 packaging: { workingTitles: string[]; thumbnailConcept: string; promise: string };
}

interface VideoPack {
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
}

interface ProjectRecord {
 projectId: string;
 name: string;
 status: 'draft' | 'researched' | 'idea-selected' | 'pack-built';
 brief: string;
 profile: ChannelProfile;
 research?: ResearchSnapshot;
 ideas: VideoIdea[];
 selectedIdeaId?: string;
 pack?: VideoPack;
 createdAt: string;
 updatedAt: string;
 stateVersion: number;
}

const channelProfileInputSchema = z.object({
 channelName: z.string().optional(),
 niche: z.string().optional(),
 audience: z.string().optional(),
 language: z.string().optional(),
 tone: z.string().optional(),
 primaryFormat: z.string().optional(),
 goals: z.array(z.string()).optional(),
 channelUrl: z.string().optional(),
 competitorUrls: z.array(z.string()).optional(),
 differentiators: z.array(z.string()).optional(),
 postingCadence: z.string().optional(),
});

function ensureStoreDir() {
 mkdirSync(STORE_DIR, { recursive: true });
}

function nowIso() {
 return new Date().toISOString();
}

function createId(prefix: string) {
 return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

function compactLines(values: string[]) {
 const result: string[] = [];
 for (const value of values) {
 const trimmed = value.trim();
 if (trimmed && !result.includes(trimmed)) {
 result.push(trimmed);
 }
 }
 return result;
}

function splitLines(value: string) {
 return compactLines(value.split(/\r?\n/));
}

function summarizeSubject(project: ProjectRecord) {
 return compactLines([project.profile.niche, project.profile.audience, project.brief]).join(' / ');
}

function extractKeywords(value: string) {
 const words = value.toLowerCase().replace(/[^a-z0-9à-ÿ\s]/g, ' ').split(/\s+/);
 const result: string[] = [];
 for (const word of words) {
 if (word.length < 4) {
 continue;
 }
 if (!result.includes(word)) {
 result.push(word);
 }
 if (result.length === 8) {
 break;
 }
 }
 return result;
}

function normalizeProfile(input?: Partial<ChannelProfile>) {
 return {
 channelName: input?.channelName?.trim() || 'My YouTube Channel',
 niche: input?.niche?.trim() || 'YouTube growth',
 audience: input?.audience?.trim() || 'ambitious creators',
 language: input?.language?.trim() || 'fr',
 tone: input?.tone?.trim() || 'clear, tactical, energizing',
 primaryFormat: input?.primaryFormat?.trim() || 'long-form',
 goals: compactLines(input?.goals || ['Build a consistent YouTube system']),
 channelUrl: input?.channelUrl?.trim(),
 competitorUrls: compactLines(input?.competitorUrls || []),
 differentiators: compactLines(input?.differentiators || ['Practical coaching', 'Fast execution']),
 postingCadence: input?.postingCadence?.trim(),
 } as ChannelProfile;
}

function projectFilePath(projectId: string) {
 ensureStoreDir();
 return path.join(STORE_DIR, projectId + '.json');
}

function saveProjectRecord(project: ProjectRecord) {
 writeFileSync(projectFilePath(project.projectId), JSON.stringify(project, null, 2), 'utf8');
 return project;
}

function loadProjectRecord(projectId: string) {
 const filePath = projectFilePath(projectId);
 if (!existsSync(filePath)) {
 return undefined;
 }
 return JSON.parse(readFileSync(filePath, 'utf8')) as ProjectRecord;
}

function createProject(input: { projectId?: string; projectName?: string; brief?: string; profile?: Partial<ChannelProfile> }) {
 const timestamp = nowIso();
 const project: ProjectRecord = {
 projectId: input.projectId ?? createId('project'),
 name: input.projectName?.trim() || 'YouTube Coach Project',
 status: 'draft',
 brief: input.brief?.trim() || 'Build a stronger YouTube concept from strategy to script.',
 profile: normalizeProfile(input.profile),
 ideas: [],
 createdAt: timestamp,
 updatedAt: timestamp,
 stateVersion: 1,
 };
 return saveProjectRecord(project);
}

function touchProject(project: ProjectRecord, status?: ProjectRecord['status']) {
 project.updatedAt = nowIso();
 project.stateVersion += 1;
 if (status) {
 project.status = status;
 }
 return saveProjectRecord(project);
}

function resolveProject(input: { projectId?: string; projectName?: string; brief?: string; profile?: Partial<ChannelProfile> }) {
 if (input.projectId) {
 const existing = loadProjectRecord(input.projectId);
 if (existing) {
 if (input.projectName?.trim()) {
 existing.name = input.projectName.trim();
 }
 if (input.brief?.trim()) {
 existing.brief = input.brief.trim();
 }
 if (input.profile) {
 existing.profile = normalizeProfile({ ...existing.profile, ...input.profile });
 }
 return touchProject(existing);
 }
 }
 return createProject(input);
}

async function fetchYoutubeSignals(project: ProjectRecord) {
 const apiKey = (process.env.YOUTUBE_API_KEY ?? '').trim();
 if (!apiKey) {
 return undefined;
 }
 const queryTerms = compactLines([project.profile.niche, project.profile.channelName, project.brief]).join(' ');
 const params = new URLSearchParams({
 part: 'snippet',
 type: 'video',
 maxResults: '5',
 q: queryTerms.slice(0, 120),
 key: apiKey,
 });
 const response = await fetch('https://www.googleapis.com/youtube/v3/search?' + params.toString());
 if (!response.ok) {
 throw new Error('YouTube API request failed with ' + response.status);
 }
 const payload = (await response.json()) as any;
 const items = Array.isArray(payload.items) ? payload.items : [];
 const signals: ResearchSignal[] = [];
 for (const item of items) {
 const videoId = item?.id?.videoId;
 const snippet = item?.snippet;
 if (!videoId || !snippet?.title) {
 continue;
 }
 signals.push({
 title: snippet.title,
 url: 'https://www.youtube.com/watch?v=' + videoId,
 note: 'Strong signal around ' + snippet.title + ' for ' + project.profile.niche + '.',
 source: 'youtube-api',
 });
 }
 return signals;
}

function buildResearch(project: ProjectRecord, signals?: ResearchSignal[]) {
 const keywords = compactLines([
 ...extractKeywords(project.brief),
 ...extractKeywords(project.profile.niche),
 ...extractKeywords(project.profile.audience),
 ]);
 const contentPillars = compactLines([
 ...keywords.slice(0, 4).map((keyword) => 'Ownable angle on ' + keyword),
 'Practical creator systems',
 'Behind-the-scenes deconstruction',
 ]).slice(0, 4);
 const apiStatus: 'connected' | 'fallback' = signals ? 'connected' : 'fallback';
 return {
 apiStatus,
 analyzedAt: nowIso(),
 summary: 'Research mode: ' + apiStatus + '. Focus the channel on ' + summarizeSubject(project) + ' with a sharper point of view and quicker payoffs.',
 opportunities: [
 'Bridge beginner pain and creator strategy with one clear promise.',
 'Build repeatable formats around ' + (keywords[0] ?? 'creator systems') + '.',
 'Package each video around one transformation, not a broad topic.',
 ],
 contentPillars,
 riskNotes: [
 'Avoid generic tutorials with no point of view.',
 'Keep the first 30 seconds focused on the viewer outcome.',
 ],
 trendingTopics: compactLines([project.profile.niche, keywords[0] ?? 'audience growth', keywords[1] ?? 'video packaging']),
 competitorSignals: signals ?? [],
 };
}

async function analyzeProject(project: ProjectRecord) {
 let signals: ResearchSignal[] | undefined;
 try {
 signals = await fetchYoutubeSignals(project);
 } catch (error) {
 console.error('YouTube analysis fallback:', error);
 }
 project.research = buildResearch(project, signals);
 return touchProject(project, 'researched');
}

function buildIdeas(project: ProjectRecord, count: number) {
 const ideas: VideoIdea[] = [];
 const research = project.research ?? buildResearch(project);
 const seeds = compactLines([
 ...research.trendingTopics,
 ...research.contentPillars,
 ...extractKeywords(project.brief),
 ]);
 const total = Math.max(1, Math.min(count, 5));
 for (let index = 0; index < total; index += 1) {
 const seed = seeds[index] ?? project.profile.niche;
 const score = 88 - index * 4;
 ideas.push({
 id: createId('idea'),
 title: 'How to win with ' + seed + ' on YouTube',
 angle: 'Turn ' + seed + ' into a concrete growth system the viewer can copy this week.',
 hook: 'Most creators stay vague on ' + seed + '. This video gives them the operating system.',
 whyNow: 'The topic connects high curiosity with a repeatable format for your channel.',
 targetAudience: project.profile.audience,
 differentiator: project.profile.differentiators[0] ?? 'Actionable coaching',
 score,
 scoreBreakdown: { novelty: Math.max(70, score - 4), searchFit: score, authorityFit: score - 2, productionEase: Math.max(68, score - 6) },
 keyPoints: [
 'Clarify the real viewer pain around ' + seed + '.',
 'Show a three-step system that creates momentum fast.',
 'End with one action the viewer can do in 24 hours.',
 ],
 packaging: {
 workingTitles: [
 'The ' + seed + ' playbook for small creators',
 'I fixed my YouTube approach with ' + seed,
 'The real strategy behind ' + seed + ' videos',
 ],
 thumbnailConcept: 'Bold promise around ' + seed + ' with one visual contrast.',
 promise: 'A faster path from idea to publishable video.',
 },
 });
 }
 project.ideas = ideas;
 return touchProject(project, 'researched');
}

function buildPack(project: ProjectRecord, idea: VideoIdea) {
 project.selectedIdeaId = idea.id;
 project.pack = {
 ideaId: idea.id,
 angle: idea.angle,
 hook: idea.hook,
 titles: [...idea.packaging.workingTitles],
 description: 'This video helps ' + project.profile.audience + ' turn ' + project.profile.niche + ' into a repeatable creator system. Watch until the end for the action plan and publish checklist.',
 thumbnailBrief: idea.packaging.thumbnailConcept + ' Use one short headline and one human reaction.',
 outline: [
 'Hook: state the costly mistake and the promised shift.',
 'Context: explain why most creators stay stuck.',
 'Framework: walk through the three tactical moves.',
 'Proof: show one mini case study or personal example.',
 'CTA: ask the viewer to apply the system this week.',
 ],
 script: [
 'Open with the exact frustration your viewer feels right now.',
 'Name the myth that keeps them in analysis mode.',
 'Teach the system one clear move at a time.',
 'Close by turning the lesson into a filming assignment.',
 ],
 storyboard: [
 'Talking head intro with a punchy first sentence.',
 'Whiteboard or on-screen list for the framework.',
 'Cutaway to examples, screenshots, or planning board.',
 'Final direct-to-camera CTA shot.',
 ],
 cta: 'Comment with the video you are filming next and subscribe for the next breakdown.',
 filmingChecklist: [
 'Finalize one title before filming.',
 'Record the hook in three different deliveries.',
 'Capture B-roll for each major point.',
 'Keep one strong viewer promise visible during the edit.',
 ],
 };
 return touchProject(project, 'pack-built');
}

function updatePackSection(project: ProjectRecord, section: string, instruction: string) {
 if (!project.pack) {
 throw new Error('Build a video pack before updating a section.');
 }
 const clean = instruction.trim();
 if (!clean) {
 return touchProject(project, 'pack-built');
 }
 if (section === 'titles') project.pack.titles = splitLines(clean);
 else if (section === 'outline') project.pack.outline = splitLines(clean);
 else if (section === 'script') project.pack.script = splitLines(clean);
 else if (section === 'storyboard') project.pack.storyboard = splitLines(clean);
 else if (section === 'filmingChecklist') project.pack.filmingChecklist = splitLines(clean);
 else if (section === 'angle') project.pack.angle = clean;
 else if (section === 'hook') project.pack.hook = clean;
 else if (section === 'description') project.pack.description = clean;
 else if (section === 'thumbnailBrief') project.pack.thumbnailBrief = clean;
 else if (section === 'cta') project.pack.cta = clean;
 else throw new Error('Unknown section: ' + section);
 return touchProject(project, 'pack-built');
}

function buildFallbackWidgetHtml() {
 if (existsSync(FALLBACK_WIDGET_PATH)) {
 return readFileSync(FALLBACK_WIDGET_PATH, 'utf8');
 }
 return 'Build the React widget in web/dist to render the workspace.';
}

function buildWidgetHtml() {
 const indexPath = path.join(WEB_DIST_DIR, 'index.html');
 if (!existsSync(indexPath)) {
 return buildFallbackWidgetHtml();
 }
 let html = readFileSync(indexPath, 'utf8');
 html = html.replace(/(src|href)=['"']\//g, function (_match, attr) { return attr + '=' + String.fromCharCode(34) + WIDGET_BASE_URL + '/'; });
 return html;
}

function guessContentType(filePath: string) {
 if (filePath.endsWith('.js')) return 'text/javascript; charset=utf-8';
 if (filePath.endsWith('.css')) return 'text/css; charset=utf-8';
 if (filePath.endsWith('.svg')) return 'image/svg+xml';
 if (filePath.endsWith('.html')) return 'text/html; charset=utf-8';
 return 'application/octet-stream';
}

function toolMeta(invoking: string, invoked: string) {
 return {
 ui: { resourceUri: WIDGET_URI },
 'openai/outputTemplate': WIDGET_URI,
 'openai/widgetAccessible': true,
 'openai/toolInvocation/invoking': invoking,
 'openai/toolInvocation/invoked': invoked,
 };
}

function workspaceResult(project: ProjectRecord, status: string, narration: string, exportJson?: string) {
 const widgetText = buildWidgetHtml();
  return {
 content: [
 { type: 'text' as const, text: narration },
 {
 type: 'resource' as const,
 resource: {
 uri: WIDGET_URI,
 mimeType: RESOURCE_MIME_TYPE,
 text: widgetText,
 },
 },
 ],
  structuredContent: { kind: 'youtube_coach_workspace', status, project, exportJson, stateVersion: project.stateVersion },
  _meta: { ui: { resourceUri: WIDGET_URI }, 'openai/outputTemplate': WIDGET_URI },
  };
}

function latestSavedProjectId() {
 ensureStoreDir();
 const files = readdirSync(STORE_DIR).filter((file) => file.endsWith('.json'));
 if (!files.length) {
 return undefined;
 }
 files.sort((left, right) => statSync(path.join(STORE_DIR, right)).mtimeMs - statSync(path.join(STORE_DIR, left)).mtimeMs);
 return files[0].replace('.json', '');
}

async function mainWidgetResource() {
 const resourceDomains = WIDGET_DOMAIN ? [WIDGET_BASE_URL] : [];
 const meta: Record<string, unknown> = {
 ui: { prefersBorder: true, csp: { connectDomains: [], resourceDomains }, ...(WIDGET_DOMAIN ? { domain: WIDGET_BASE_URL } : {}) },
 'openai/widgetPrefersBorder': true,
 'openai/widgetCSP': { connectDomains: [], resourceDomains },
 ...(WIDGET_DOMAIN ? { 'openai/widgetDomain': WIDGET_BASE_URL } : {}),
 'openai/widgetDescription': 'Workspace for researching ideas, packaging videos, and editing the creator pack.',
 };
 return { contents: [{ uri: WIDGET_URI, mimeType: RESOURCE_MIME_TYPE, text: buildWidgetHtml(), _meta: meta }] };
}

async function openWorkspaceHandler(args: any) {
 console.log('[tool] open_workspace', args);
 const project = resolveProject({ projectId: args.projectId, projectName: args.projectName, brief: args.brief, profile: args.profile });
 return workspaceResult(project, 'workspace-open', 'Opened the YouTube coach workspace.');
}

async function analyzeLandscapeHandler(args: any) {
 console.log('[tool] analyze_youtube_landscape', args);
 const project = resolveProject({ projectId: args.projectId });
 const next = await analyzeProject(project);
 return workspaceResult(next, 'research-ready', 'Analyzed the YouTube landscape and updated the workspace.');
}

async function generateIdeasHandler(args: any) {
 console.log('[tool] generate_video_ideas', args);
 const project = resolveProject({ projectId: args.projectId });
 const next = buildIdeas(project, args.count ?? 3);
 return workspaceResult(next, 'ideas-ready', 'Generated ranked video ideas for the project.');
}

async function buildVideoPackHandler(args: any) {
 console.log('[tool] build_video_pack', args);
 const project = resolveProject({ projectId: args.projectId });
 const idea = project.ideas.find((item) => item.id === (args.ideaId ?? project.selectedIdeaId)) ?? project.ideas[0];
 if (!idea) {
 throw new Error('Generate ideas before building a video pack.');
 }
 const next = buildPack(project, idea);
 return workspaceResult(next, 'pack-ready', 'Built the creator pack for the selected idea.');
}

async function updatePackSectionHandler(args: any) {
 console.log('[tool] update_video_pack_section', args);
 const project = resolveProject({ projectId: args.projectId });
 const next = updatePackSection(project, args.section, args.instruction);
 return workspaceResult(next, 'pack-updated', 'Updated the selected pack section.');
}

async function saveProjectHandler(args: any) {
 console.log('[tool] save_project', { projectId: args?.project?.projectId, stateVersion: args?.project?.stateVersion });
 const incoming = args.project as ProjectRecord;
 const normalized: ProjectRecord = {
 ...incoming,
 name: incoming.name?.trim() || 'YouTube Coach Project',
 brief: incoming.brief?.trim() || 'Build a stronger YouTube concept from strategy to script.',
 profile: normalizeProfile(incoming.profile),
 createdAt: incoming.createdAt || nowIso(),
 updatedAt: nowIso(),
 stateVersion: Number(incoming.stateVersion ?? 0) + 1,
 };
 saveProjectRecord(normalized);
 return workspaceResult(normalized, 'saved', 'Saved the project workspace.');
}

async function loadProjectHandler(args: any) {
 console.log('[tool] load_project', args);
 const projectId = args.projectId ?? latestSavedProjectId();
 if (!projectId) {
 const fresh = createProject({});
 return workspaceResult(fresh, 'workspace-open', 'Created a fresh workspace because no project was saved yet.');
 }
 const project = loadProjectRecord(projectId);
 if (!project) {
 throw new Error('Project not found: ' + projectId);
 }
 return workspaceResult(project, 'loaded', 'Loaded the saved project.');
}

async function exportProjectHandler(args: any) {
 console.log('[tool] export_project_json', args);
 const project = loadProjectRecord(args.projectId);
 if (!project) {
 throw new Error('Project not found: ' + args.projectId);
 }
 return workspaceResult(project, 'export-ready', 'Prepared the JSON export for this project.', JSON.stringify(project, null, 2));
}

function createAppServer() {
 const server = new McpServer({ name: 'youtube-coach', version: '0.1.0' });
 registerAppResource(server, 'youtube-coach-workspace', WIDGET_URI, {}, mainWidgetResource);
 registerAppTool(server, 'open_workspace', { title: 'Open Workspace', description: 'Use this when the user wants to open the YouTube coach workspace, start a project, or resume one.', inputSchema: { projectId: z.string().optional(), projectName: z.string().optional(), brief: z.string().optional(), profile: channelProfileInputSchema.optional() }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false, idempotentHint: true }, _meta: toolMeta('Opening workspace', 'Workspace ready') }, openWorkspaceHandler);
 registerAppTool(server, 'analyze_youtube_landscape', { title: 'Analyze YouTube Landscape', description: 'Use this when the user wants channel research, competitor signals, or topic opportunities.', inputSchema: { projectId: z.string() }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true, idempotentHint: true }, _meta: toolMeta('Analyzing YouTube signals', 'Research updated') }, analyzeLandscapeHandler);
 registerAppTool(server, 'generate_video_ideas', { title: 'Generate Video Ideas', description: 'Use this when the user wants ranked YouTube concepts generated from the current strategy.', inputSchema: { projectId: z.string(), count: z.number().int().min(1).max(5).optional() }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false, idempotentHint: true }, _meta: toolMeta('Generating ideas', 'Ideas ready') }, generateIdeasHandler);
 registerAppTool(server, 'build_video_pack', { title: 'Build Video Pack', description: 'Use this when the user has chosen an idea and wants titles, script, outline, thumbnail, and checklist.', inputSchema: { projectId: z.string(), ideaId: z.string().optional() }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false, idempotentHint: true }, _meta: toolMeta('Building creator pack', 'Creator pack ready') }, buildVideoPackHandler);
 registerAppTool(server, 'update_video_pack_section', { title: 'Update Video Pack Section', description: 'Use this when the user wants to rewrite one section of the creator pack.', inputSchema: { projectId: z.string(), section: z.string(), instruction: z.string() }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false, idempotentHint: true }, _meta: toolMeta('Updating pack section', 'Pack section updated') }, updatePackSectionHandler);
 registerAppTool(server, 'save_project', { title: 'Save Project', description: 'Use this when the widget or the user wants to persist the current workspace state.', inputSchema: { project: z.object({ projectId: z.string(), name: z.string(), brief: z.string(), profile: channelProfileInputSchema, status: z.string(), ideas: z.array(z.object({}).passthrough()), stateVersion: z.number() }).passthrough() }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false, idempotentHint: false }, _meta: toolMeta('Saving project', 'Project saved') }, saveProjectHandler);
 registerAppTool(server, 'load_project', { title: 'Load Project', description: 'Use this when the user wants to reopen a previously saved project.', inputSchema: { projectId: z.string().optional() }, annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true }, _meta: toolMeta('Loading project', 'Project loaded') }, loadProjectHandler);
 registerAppTool(server, 'export_project_json', { title: 'Export Project JSON', description: 'Use this when the user wants a structured JSON export of the current project.', inputSchema: { projectId: z.string() }, annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true }, _meta: toolMeta('Preparing JSON export', 'JSON export ready') }, exportProjectHandler);
 return server;
}

function serveStaticAsset(url: URL, res: any) {
 const requestPath = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\//, '');
 const filePath = path.join(WEB_DIST_DIR, requestPath);
 if (!existsSync(filePath) || !statSync(filePath).isFile()) {
 return false;
 }
 res.writeHead(200, { 'content-type': guessContentType(filePath) });
 res.end(readFileSync(filePath));
 return true;
}

createServer(async (req, res) => {
 if (!req.url) {
 res.writeHead(400).end('Missing URL');
 return;
 }
 const url = new URL(req.url, 'http://' + (req.headers.host ?? 'localhost'));
 const isMcpRoute = url.pathname === MCP_PATH || url.pathname.startsWith(MCP_PATH + '/');
 if (req.method === 'OPTIONS' && isMcpRoute) {
 res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'content-type, mcp-session-id', 'Access-Control-Expose-Headers': 'Mcp-Session-Id' });
 res.end();
 return;
 }
 if (req.method === 'GET' && !isMcpRoute && serveStaticAsset(url, res)) {
 return;
 }
 if (isMcpRoute && req.method && ['GET', 'POST', 'DELETE'].includes(req.method)) {
 res.setHeader('Access-Control-Allow-Origin', '*');
 res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
 const server = createAppServer();
 const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
 res.on('close', () => { transport.close(); server.close(); });
 try {
 await server.connect(transport);
 await transport.handleRequest(req, res);
 } catch (error) {
 console.error('Failed to handle MCP request:', error);
 if (!res.headersSent) {
 res.writeHead(500).end('Internal server error');
 }
 }
 return;
 }
 res.writeHead(404).end('Not Found');
}).listen(PORT, () => {
 console.log('YouTube Coach MCP server listening on http://localhost:' + PORT + MCP_PATH);
});
