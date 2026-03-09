import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
 buildWidgetHtmlFromDist,
 CoachWorkspaceService,
 createStaticAssetResolver,
 createYoutubeCoachHttpServer,
 SqlJsProjectStore,
} from '@youtube-coach/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ROOT = path.resolve(__dirname, '..');
const APP_ROOT = path.resolve(SERVER_ROOT, '..');
const WEB_DIST_DIR = path.join(APP_ROOT, 'web', 'dist');
const FALLBACK_WIDGET_PATH = path.join(SERVER_ROOT, 'public', 'widget.html');
const PORT = Number(process.env.PORT ?? '8787');
const PUBLIC_MCP_URL = (process.env.PUBLIC_MCP_URL ?? '').trim();
const WIDGET_DOMAIN = (process.env.WIDGET_DOMAIN ?? '').trim() || (PUBLIC_MCP_URL ? PUBLIC_MCP_URL.replace(/\/mcp$/, '') : '');
const WIDGET_BASE_URL = WIDGET_DOMAIN || `http://127.0.0.1:${PORT}`;
const DATABASE_PATH = (process.env.PROJECT_DB_PATH ?? '').trim() || path.join(SERVER_ROOT, 'data', 'coach.sqlite');

function fallbackWidgetHtml() {
 if (existsSync(FALLBACK_WIDGET_PATH)) {
  return readFileSync(FALLBACK_WIDGET_PATH, 'utf8');
 }
 return 'Build the React widget in web/dist to render the workspace.';
}

async function main() {
 const workspaceService = new CoachWorkspaceService({
  store: new SqlJsProjectStore(DATABASE_PATH),
  youtubeApiKey: (process.env.YOUTUBE_API_KEY ?? '').trim(),
  logger: console,
 });

 const httpServer = createYoutubeCoachHttpServer({
  port: PORT,
  widgetBaseUrl: WIDGET_BASE_URL,
  widgetDomain: WIDGET_DOMAIN || undefined,
  widgetHtmlProvider: () =>
   buildWidgetHtmlFromDist({
    distDir: WEB_DIST_DIR,
    baseUrl: WIDGET_BASE_URL,
    fallbackHtml: fallbackWidgetHtml(),
   }),
  staticAssetResolver: createStaticAssetResolver(WEB_DIST_DIR),
  workspaceService,
  logger: console,
 });

 await httpServer.start();

 const shutdown = async () => {
  await httpServer.close();
  process.exit(0);
 };

 process.once('SIGINT', () => void shutdown());
 process.once('SIGTERM', () => void shutdown());
}

main().catch((error) => {
 console.error('Failed to start YouTube Coach MCP server:', error);
 process.exit(1);
});
