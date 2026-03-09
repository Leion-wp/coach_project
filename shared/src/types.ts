export type ProjectStatus = 'draft' | 'researched' | 'idea-selected' | 'pack-built';

export type WorkspaceStatus =
 | 'workspace-open'
 | 'research-ready'
 | 'ideas-ready'
 | 'pack-ready'
 | 'pack-updated'
 | 'saved'
 | 'loaded'
 | 'export-ready';

export interface ChannelProfile {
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

export interface ResearchSignal {
 title: string;
 url: string;
 note: string;
 source: string;
}

export interface ResearchSnapshot {
 apiStatus: 'connected' | 'fallback';
 analyzedAt: string;
 summary: string;
 opportunities: string[];
 contentPillars: string[];
 riskNotes: string[];
 trendingTopics: string[];
 competitorSignals: ResearchSignal[];
}

export interface VideoIdea {
 id: string;
 title: string;
 angle: string;
 hook: string;
 whyNow: string;
 targetAudience: string;
 differentiator: string;
 score: number;
 scoreBreakdown: {
  novelty: number;
  searchFit: number;
  authorityFit: number;
  productionEase: number;
 };
 keyPoints: string[];
 packaging: {
  workingTitles: string[];
  thumbnailConcept: string;
  promise: string;
 };
}

export interface VideoPack {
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

export interface ProjectRecord {
 projectId: string;
 name: string;
 status: ProjectStatus;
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

export interface WorkspaceSnapshot {
 kind: 'youtube_coach_workspace';
 status: WorkspaceStatus | string;
 project: ProjectRecord;
 exportJson?: string;
 stateVersion: number;
}

export interface ProjectListItem {
 projectId: string;
 name: string;
 status: ProjectStatus;
 updatedAt: string;
 stateVersion: number;
}

export interface OpenWorkspaceInput {
 projectId?: string;
 projectName?: string;
 brief?: string;
 profile?: Partial<ChannelProfile>;
}

export type PackSection =
 | 'titles'
 | 'outline'
 | 'script'
 | 'storyboard'
 | 'filmingChecklist'
 | 'angle'
 | 'hook'
 | 'description'
 | 'thumbnailBrief'
 | 'cta';

export type WorkspaceActionName =
 | 'open_workspace'
 | 'analyze_youtube_landscape'
 | 'generate_video_ideas'
 | 'build_video_pack'
 | 'update_video_pack_section'
 | 'save_project'
 | 'load_project'
 | 'export_project_json';

export interface DevStatus {
 localMcpUrl: string;
 publicMcpUrl: string;
 widgetBaseUrl: string;
 databasePath: string;
 chatUrl: string;
 mcpPort: number;
 mcpRunning: boolean;
}

export interface LayoutState {
 chatPaneWidth: number;
 minChatPaneWidth: number;
 splitterWidth: number;
}

export interface WorkspaceActionRequest {
 action: WorkspaceActionName;
 args: Record<string, unknown>;
}

export const YOUTUBE_COACH_WIDGET_URI = 'ui://youtube-coach/workspace-v1.html';
