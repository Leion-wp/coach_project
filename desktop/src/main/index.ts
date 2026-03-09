import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { app, BrowserWindow, ipcMain, shell, WebContentsView } from 'electron';

import {
 buildWidgetHtmlFromDist,
 CoachWorkspaceService,
 createStaticAssetResolver,
 createYoutubeCoachHttpServer,
 SqlJsProjectStore,
 type DevStatus,
 type LayoutState,
 type ProjectRecord,
 type WorkspaceActionRequest,
 type WorkspaceSnapshot,
} from '@youtube-coach/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DESKTOP_ROOT = path.resolve(__dirname, '..', '..');
const APP_ROOT = path.resolve(DESKTOP_ROOT, '..', '..');
const WEB_DIST_DIR = path.join(APP_ROOT, 'web', 'dist');
const FALLBACK_WIDGET_PATH = path.join(APP_ROOT, 'server', 'public', 'widget.html');
const CHAT_URL = (process.env.CHATGPT_DESKTOP_URL ?? '').trim() || 'https://chatgpt.com/';
const MCP_PORT = Number(process.env.DESKTOP_MCP_PORT ?? '8790');
const PUBLIC_MCP_URL = (process.env.PUBLIC_MCP_URL ?? '').trim();
const WIDGET_DOMAIN = (process.env.WIDGET_DOMAIN ?? '').trim() || (PUBLIC_MCP_URL ? PUBLIC_MCP_URL.replace(/\/mcp$/, '') : '');
const SPLITTER_WIDTH = 12;
const MIN_CHAT_PANE_WIDTH = 420;
const MIN_STUDIO_WIDTH = 620;
const DEFAULT_CHAT_PANE_WIDTH = 620;

let mainWindow: BrowserWindow | undefined;
let chatView: WebContentsView | undefined;
let workspaceService: CoachWorkspaceService | undefined;
let mcpServer: Awaited<ReturnType<ReturnType<typeof createYoutubeCoachHttpServer>['start']>> | undefined;

function getDatabasePath() {
 return path.join(app.getPath('userData'), 'coach.sqlite');
}

function getLayoutPath() {
 return path.join(app.getPath('userData'), 'shell-layout.json');
}

function readLayout() {
 const layoutPath = getLayoutPath();
 if (!existsSync(layoutPath)) {
  return {
   chatPaneWidth: DEFAULT_CHAT_PANE_WIDTH,
   minChatPaneWidth: MIN_CHAT_PANE_WIDTH,
   splitterWidth: SPLITTER_WIDTH,
  } satisfies LayoutState;
 }

 try {
  const raw = JSON.parse(readFileSync(layoutPath, 'utf8')) as Partial<LayoutState>;
  return {
   chatPaneWidth: Number(raw.chatPaneWidth ?? DEFAULT_CHAT_PANE_WIDTH),
   minChatPaneWidth: MIN_CHAT_PANE_WIDTH,
   splitterWidth: SPLITTER_WIDTH,
  } satisfies LayoutState;
 } catch {
  return {
   chatPaneWidth: DEFAULT_CHAT_PANE_WIDTH,
   minChatPaneWidth: MIN_CHAT_PANE_WIDTH,
   splitterWidth: SPLITTER_WIDTH,
  } satisfies LayoutState;
 }
}

let layoutState = readLayout();

function saveLayout() {
 writeFileSync(getLayoutPath(), JSON.stringify(layoutState, null, 2), 'utf8');
}

function fallbackWidgetHtml() {
 if (existsSync(FALLBACK_WIDGET_PATH)) {
  return readFileSync(FALLBACK_WIDGET_PATH, 'utf8');
 }
 return 'Build the React widget in web/dist to render the workspace.';
}

function getWidgetBaseUrl() {
 return WIDGET_DOMAIN || `http://127.0.0.1:${MCP_PORT}`;
}

function getRendererEntryUrl() {
 if (process.env.DESKTOP_RENDERER_URL?.trim()) {
  return process.env.DESKTOP_RENDERER_URL.trim();
 }
 if (!app.isPackaged) {
  return 'http://127.0.0.1:5175';
 }
 return new URL(`file://${path.join(DESKTOP_ROOT, 'dist', 'renderer', 'index.html')}`).toString();
}

function clampChatPaneWidth(width: number, totalWidth: number) {
 const maxWidth = Math.max(MIN_CHAT_PANE_WIDTH, totalWidth - MIN_STUDIO_WIDTH - SPLITTER_WIDTH);
 return Math.max(MIN_CHAT_PANE_WIDTH, Math.min(width, maxWidth));
}

function broadcastLayout() {
 if (mainWindow && !mainWindow.isDestroyed()) {
  mainWindow.webContents.send('shell:layoutChanged', layoutState);
 }
}

function layoutChatDock() {
 if (!mainWindow || mainWindow.isDestroyed() || !chatView) {
  return;
 }

 const [contentWidth, contentHeight] = mainWindow.getContentSize();
 const nextWidth = clampChatPaneWidth(layoutState.chatPaneWidth, contentWidth);
 layoutState = { ...layoutState, chatPaneWidth: nextWidth };
 saveLayout();
 const x = Math.max(0, contentWidth - nextWidth);
 chatView.setBounds({ x, y: 0, width: nextWidth, height: contentHeight });
 broadcastLayout();
}

function createDevStatus(): DevStatus {
 return {
  localMcpUrl: `http://127.0.0.1:${MCP_PORT}/mcp`,
  publicMcpUrl: PUBLIC_MCP_URL,
  widgetBaseUrl: getWidgetBaseUrl(),
  databasePath: getDatabasePath(),
  chatUrl: CHAT_URL,
  mcpPort: MCP_PORT,
  mcpRunning: Boolean(mcpServer),
 };
}

async function runWorkspaceAction(request: WorkspaceActionRequest) {
 if (!workspaceService) {
  throw new Error('Workspace service is not ready.');
 }

 switch (request.action) {
  case 'open_workspace':
   return workspaceService.openWorkspace({
    projectId: typeof request.args.projectId === 'string' ? request.args.projectId : undefined,
    projectName: typeof request.args.projectName === 'string' ? request.args.projectName : undefined,
    brief: typeof request.args.brief === 'string' ? request.args.brief : undefined,
    profile: typeof request.args.profile === 'object' && request.args.profile ? (request.args.profile as ProjectRecord['profile']) : undefined,
   });
  case 'analyze_youtube_landscape':
   return workspaceService.analyzeLandscape(String(request.args.projectId ?? ''));
  case 'generate_video_ideas':
   return workspaceService.generateVideoIdeas(
    String(request.args.projectId ?? ''),
    typeof request.args.count === 'number' ? request.args.count : undefined,
   );
  case 'build_video_pack':
   return workspaceService.buildVideoPack(
    String(request.args.projectId ?? ''),
    typeof request.args.ideaId === 'string' ? request.args.ideaId : undefined,
   );
  case 'update_video_pack_section':
   return workspaceService.updateVideoPackSection(
    String(request.args.projectId ?? ''),
    String(request.args.section ?? '') as any,
    String(request.args.instruction ?? ''),
   );
  case 'save_project':
   return workspaceService.saveProject(request.args.project as ProjectRecord);
  case 'load_project':
   return workspaceService.loadProject(typeof request.args.projectId === 'string' ? request.args.projectId : undefined);
  case 'export_project_json':
   return workspaceService.exportProjectJson(String(request.args.projectId ?? ''));
  default:
   throw new Error(`Unknown workspace action: ${String(request.action)}`);
 }
}

async function createMainWindow() {
 mainWindow = new BrowserWindow({
  width: 1640,
  height: 980,
  minWidth: 1280,
  minHeight: 780,
  backgroundColor: '#0e141b',
  title: 'YouTube Coach Desktop',
  autoHideMenuBar: true,
  webPreferences: {
   preload: path.join(DESKTOP_ROOT, 'dist', 'preload', 'index.js'),
   sandbox: false,
   contextIsolation: true,
   nodeIntegration: false,
  },
 });

 chatView = new WebContentsView({
  webPreferences: {
   partition: 'persist:chatgpt',
   sandbox: true,
  },
 });

 mainWindow.contentView.addChildView(chatView);
 chatView.webContents.setWindowOpenHandler(({ url }) => {
  void shell.openExternal(url);
  return { action: 'deny' };
 });
 chatView.webContents.on('will-navigate', (_event, url) => {
  if (!url.startsWith('https://chatgpt.com') && !url.startsWith('https://chat.openai.com')) {
   void shell.openExternal(url);
  }
 });
 void chatView.webContents.loadURL(CHAT_URL);

 const rendererEntry = getRendererEntryUrl();
 if (rendererEntry.startsWith('file://')) {
  await mainWindow.loadURL(rendererEntry);
 } else {
  await mainWindow.loadURL(rendererEntry);
 }

 mainWindow.on('resize', layoutChatDock);
 mainWindow.on('closed', () => {
  mainWindow = undefined;
  chatView = undefined;
 });
 mainWindow.webContents.on('did-finish-load', () => {
  broadcastLayout();
 });

 layoutChatDock();
}

function registerIpcHandlers() {
 ipcMain.handle('workspace:getSnapshot', async (_event, projectId?: string) => {
  if (!workspaceService) {
   throw new Error('Workspace service is not ready.');
  }
  return workspaceService.loadProject(projectId);
 });

 ipcMain.handle('workspace:listProjects', async () => {
  if (!workspaceService) {
   throw new Error('Workspace service is not ready.');
  }
  return workspaceService.listProjects();
 });

 ipcMain.handle('workspace:runAction', async (_event, request: WorkspaceActionRequest) => runWorkspaceAction(request));

 ipcMain.handle('workspace:saveDraft', async (_event, project: ProjectRecord) => {
  if (!workspaceService) {
   throw new Error('Workspace service is not ready.');
  }
  return workspaceService.saveProject(project);
 });

 ipcMain.handle('workspace:getDevStatus', async () => createDevStatus());

 ipcMain.handle('shell:getLayout', async () => layoutState);

 ipcMain.handle('shell:setChatPaneWidth', async (_event, width: number) => {
  if (mainWindow) {
   const [contentWidth] = mainWindow.getContentSize();
   layoutState = {
    ...layoutState,
    chatPaneWidth: clampChatPaneWidth(Number(width), contentWidth),
   };
   saveLayout();
   layoutChatDock();
  }
  return layoutState;
 });

 ipcMain.handle('shell:openExternal', async (_event, href: string) => {
  await shell.openExternal(href);
 });
}

async function bootstrapWorkspaceService() {
 workspaceService = new CoachWorkspaceService({
  store: new SqlJsProjectStore(getDatabasePath()),
  youtubeApiKey: (process.env.YOUTUBE_API_KEY ?? '').trim(),
  logger: console,
 });
  await workspaceService.init();
  workspaceService.onWorkspaceChanged((snapshot: WorkspaceSnapshot) => {
   if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('workspace:changed', snapshot);
   }
  });
}

async function bootstrapMcpServer() {
 if (!workspaceService) {
  throw new Error('Workspace service must be initialized first.');
 }

 const controller = createYoutubeCoachHttpServer({
  port: MCP_PORT,
  widgetBaseUrl: getWidgetBaseUrl(),
  widgetDomain: WIDGET_DOMAIN || undefined,
  widgetHtmlProvider: () =>
   buildWidgetHtmlFromDist({
    distDir: WEB_DIST_DIR,
    baseUrl: getWidgetBaseUrl(),
    fallbackHtml: fallbackWidgetHtml(),
   }),
  staticAssetResolver: createStaticAssetResolver(WEB_DIST_DIR),
  workspaceService,
  logger: console,
 });

 mcpServer = await controller.start();
}

async function main() {
 await app.whenReady();
 await bootstrapWorkspaceService();
 await bootstrapMcpServer();
 registerIpcHandlers();
 await createMainWindow();

 app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
   void createMainWindow();
  }
 });
}

app.on('window-all-closed', () => {
 if (process.platform !== 'darwin') {
  app.quit();
 }
});

app.on('before-quit', async () => {
 if (workspaceService) {
  await workspaceService.close();
 }
});

main().catch((error) => {
 console.error('Failed to start desktop app:', error);
 app.exit(1);
});
