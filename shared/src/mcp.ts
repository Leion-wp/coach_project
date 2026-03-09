import { createServer, type Server as HttpServer } from 'node:http';

import { RESOURCE_MIME_TYPE, registerAppResource, registerAppTool } from '@modelcontextprotocol/ext-apps/server';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';

import type { CoachWorkspaceService } from './coach-service.js';
import type { ProjectRecord, WorkspaceSnapshot } from './types.js';
import { YOUTUBE_COACH_WIDGET_URI } from './types.js';
import type { StaticAsset } from './widget-assets.js';

const MCP_PATH = '/mcp';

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

export interface YoutubeCoachHttpServerOptions {
 port: number;
 widgetBaseUrl: string;
 widgetDomain?: string;
 widgetHtmlProvider: () => string;
 workspaceService: CoachWorkspaceService;
 staticAssetResolver?: (requestPath: string) => StaticAsset | undefined;
 logger?: Pick<Console, 'log' | 'error'>;
}

function toolMeta(invoking: string, invoked: string) {
 return {
  ui: { resourceUri: YOUTUBE_COACH_WIDGET_URI },
  'openai/outputTemplate': YOUTUBE_COACH_WIDGET_URI,
  'openai/widgetAccessible': true,
  'openai/toolInvocation/invoking': invoking,
  'openai/toolInvocation/invoked': invoked,
 };
}

function workspaceResult(snapshot: WorkspaceSnapshot, narration: string, widgetHtml: string) {
 return {
  content: [
   { type: 'text' as const, text: narration },
   {
    type: 'resource' as const,
    resource: {
     uri: YOUTUBE_COACH_WIDGET_URI,
     mimeType: RESOURCE_MIME_TYPE,
     text: widgetHtml,
    },
   },
  ],
  structuredContent: snapshot as unknown as Record<string, unknown>,
  _meta: {
   ui: { resourceUri: YOUTUBE_COACH_WIDGET_URI },
   'openai/outputTemplate': YOUTUBE_COACH_WIDGET_URI,
  },
 };
}

function createAppServer(options: YoutubeCoachHttpServerOptions) {
 const widgetHtml = options.widgetHtmlProvider();
 const resourceDomains = options.widgetDomain ? [options.widgetBaseUrl] : [];
 const server = new McpServer({ name: 'youtube-coach', version: '0.2.0' });

 registerAppResource(server, 'youtube-coach-workspace', YOUTUBE_COACH_WIDGET_URI, {}, async () => ({
  contents: [
   {
    uri: YOUTUBE_COACH_WIDGET_URI,
    mimeType: RESOURCE_MIME_TYPE,
    text: widgetHtml,
    _meta: {
     ui: {
      prefersBorder: true,
      csp: { connectDomains: [], resourceDomains },
      ...(options.widgetDomain ? { domain: options.widgetBaseUrl } : {}),
     },
     'openai/widgetPrefersBorder': true,
     'openai/widgetCSP': { connectDomains: [], resourceDomains },
     ...(options.widgetDomain ? { 'openai/widgetDomain': options.widgetBaseUrl } : {}),
     'openai/widgetDescription': 'Workspace for researching ideas, packaging videos, and editing the creator pack.',
    },
   },
  ],
 }));

 registerAppTool(
  server,
  'open_workspace',
  {
   title: 'Open Workspace',
   description: 'Use this when the user wants to open the YouTube coach workspace, start a project, or resume one.',
   inputSchema: {
    projectId: z.string().optional(),
    projectName: z.string().optional(),
    brief: z.string().optional(),
    profile: channelProfileInputSchema.optional(),
   },
   annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false, idempotentHint: true },
   _meta: toolMeta('Opening workspace', 'Workspace ready'),
  },
  async (args) => workspaceResult(await options.workspaceService.openWorkspace(args), 'Opened the YouTube coach workspace.', widgetHtml),
 );

 registerAppTool(
  server,
  'analyze_youtube_landscape',
  {
   title: 'Analyze YouTube Landscape',
   description: 'Use this when the user wants channel research, competitor signals, or topic opportunities.',
   inputSchema: { projectId: z.string() },
   annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true, idempotentHint: true },
   _meta: toolMeta('Analyzing YouTube signals', 'Research updated'),
  },
  async (args) =>
   workspaceResult(
    await options.workspaceService.analyzeLandscape(args.projectId),
    'Analyzed the YouTube landscape and updated the workspace.',
    widgetHtml,
   ),
 );

 registerAppTool(
  server,
  'generate_video_ideas',
  {
   title: 'Generate Video Ideas',
   description: 'Use this when the user wants ranked YouTube concepts generated from the current strategy.',
   inputSchema: { projectId: z.string(), count: z.number().int().min(1).max(5).optional() },
   annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false, idempotentHint: true },
   _meta: toolMeta('Generating ideas', 'Ideas ready'),
  },
  async (args) =>
   workspaceResult(
    await options.workspaceService.generateVideoIdeas(args.projectId, args.count),
    'Generated ranked video ideas for the project.',
    widgetHtml,
   ),
 );

 registerAppTool(
  server,
  'build_video_pack',
  {
   title: 'Build Video Pack',
   description: 'Use this when the user has chosen an idea and wants titles, script, outline, thumbnail, and checklist.',
   inputSchema: { projectId: z.string(), ideaId: z.string().optional() },
   annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false, idempotentHint: true },
   _meta: toolMeta('Building creator pack', 'Creator pack ready'),
  },
  async (args) =>
   workspaceResult(
    await options.workspaceService.buildVideoPack(args.projectId, args.ideaId),
    'Built the creator pack for the selected idea.',
    widgetHtml,
   ),
 );

 registerAppTool(
  server,
  'update_video_pack_section',
  {
   title: 'Update Video Pack Section',
   description: 'Use this when the user wants to rewrite one section of the creator pack.',
   inputSchema: { projectId: z.string(), section: z.string(), instruction: z.string() },
   annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false, idempotentHint: true },
   _meta: toolMeta('Updating pack section', 'Pack section updated'),
  },
  async (args) =>
   workspaceResult(
    await options.workspaceService.updateVideoPackSection(args.projectId, args.section as any, args.instruction),
    'Updated the selected pack section.',
    widgetHtml,
   ),
 );

 registerAppTool(
  server,
  'save_project',
  {
   title: 'Save Project',
   description: 'Use this when the widget or the user wants to persist the current workspace state.',
   inputSchema: {
    project: z
     .object({
      projectId: z.string(),
      name: z.string(),
      brief: z.string(),
      profile: channelProfileInputSchema,
      status: z.string(),
      ideas: z.array(z.object({}).passthrough()),
      stateVersion: z.number(),
     })
     .passthrough(),
   },
   annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false, idempotentHint: false },
   _meta: toolMeta('Saving project', 'Project saved'),
  },
  async (args) =>
   workspaceResult(
    await options.workspaceService.saveProject(args.project as unknown as ProjectRecord),
    'Saved the project workspace.',
    widgetHtml,
   ),
 );

 registerAppTool(
  server,
  'load_project',
  {
   title: 'Load Project',
   description: 'Use this when the user wants to reopen a previously saved project.',
   inputSchema: { projectId: z.string().optional() },
   annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true },
   _meta: toolMeta('Loading project', 'Project loaded'),
  },
  async (args) => workspaceResult(await options.workspaceService.loadProject(args.projectId), 'Loaded the saved project.', widgetHtml),
 );

 registerAppTool(
  server,
  'export_project_json',
  {
   title: 'Export Project JSON',
   description: 'Use this when the user wants a structured JSON export of the current project.',
   inputSchema: { projectId: z.string() },
   annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true },
   _meta: toolMeta('Preparing JSON export', 'JSON export ready'),
  },
  async (args) =>
   workspaceResult(
    await options.workspaceService.exportProjectJson(args.projectId),
    'Prepared the JSON export for this project.',
    widgetHtml,
   ),
 );

 return server;
}

export function createYoutubeCoachHttpServer(options: YoutubeCoachHttpServerOptions) {
 const logger = options.logger ?? console;
 let httpServer: HttpServer | undefined;

 return {
  async start() {
   if (httpServer) {
    return {
     server: httpServer,
     localUrl: `http://127.0.0.1:${options.port}${MCP_PATH}`,
    };
   }

   await options.workspaceService.init();
   httpServer = createServer(async (req, res) => {
    if (!req.url) {
     res.writeHead(400).end('Missing URL');
     return;
    }

    const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`);
    const isMcpRoute = url.pathname === MCP_PATH || url.pathname.startsWith(`${MCP_PATH}/`);

    if (req.method === 'OPTIONS' && isMcpRoute) {
     res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'content-type, mcp-session-id',
      'Access-Control-Expose-Headers': 'Mcp-Session-Id',
     });
     res.end();
     return;
    }

    if (req.method === 'GET' && !isMcpRoute && options.staticAssetResolver) {
     const asset = options.staticAssetResolver(url.pathname);
     if (asset) {
      res.writeHead(200, { 'content-type': asset.contentType });
      res.end(asset.body);
      return;
     }
    }

    if (isMcpRoute && req.method && ['GET', 'POST', 'DELETE'].includes(req.method)) {
     res.setHeader('Access-Control-Allow-Origin', '*');
     res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
     const mcpServer = createAppServer(options);
     const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
     res.on('close', () => {
      transport.close();
      mcpServer.close();
     });
     try {
      await mcpServer.connect(transport);
      await transport.handleRequest(req, res);
     } catch (error) {
      logger.error('Failed to handle MCP request:', error);
      if (!res.headersSent) {
       res.writeHead(500).end('Internal server error');
      }
     }
     return;
    }

    res.writeHead(404).end('Not Found');
   });

   await new Promise<void>((resolve) => {
    httpServer!.listen(options.port, '127.0.0.1', () => resolve());
   });

   logger.log(`YouTube Coach MCP server listening on http://127.0.0.1:${options.port}${MCP_PATH}`);
   return {
    server: httpServer,
    localUrl: `http://127.0.0.1:${options.port}${MCP_PATH}`,
   };
  },
  async close() {
   if (!httpServer) {
    await options.workspaceService.close();
    return;
   }
   await new Promise<void>((resolve, reject) => {
    httpServer!.close((error) => {
     if (error) reject(error);
     else resolve();
    });
   });
   httpServer = undefined;
   await options.workspaceService.close();
  },
 };
}
