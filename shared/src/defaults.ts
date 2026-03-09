import type {
 ChannelProfile,
 OpenWorkspaceInput,
 ProjectListItem,
 ProjectRecord,
 WorkspaceSnapshot,
 WorkspaceStatus,
} from './types.js';

export function nowIso() {
 return new Date().toISOString();
}

export function createId(prefix: string) {
 return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function compactLines(values: string[]) {
 const result: string[] = [];
 for (const value of values) {
  const trimmed = value.trim();
  if (trimmed && !result.includes(trimmed)) {
   result.push(trimmed);
  }
 }
 return result;
}

export function splitLines(value: string) {
 return compactLines(value.split(/\r?\n/));
}

export function summarizeSubject(project: ProjectRecord) {
 return compactLines([project.profile.niche, project.profile.audience, project.brief]).join(' / ');
}

export function extractKeywords(value: string) {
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

export function normalizeProfile(input?: Partial<ChannelProfile>) {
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
 } satisfies ChannelProfile;
}

export function createProject(input: OpenWorkspaceInput) {
 const timestamp = nowIso();
 return {
  projectId: input.projectId ?? createId('project'),
  name: input.projectName?.trim() || 'YouTube Coach Project',
  status: 'draft',
  brief: input.brief?.trim() || 'Build a stronger YouTube concept from strategy to script.',
  profile: normalizeProfile(input.profile),
  ideas: [],
  createdAt: timestamp,
  updatedAt: timestamp,
  stateVersion: 1,
 } satisfies ProjectRecord;
}

export function touchProject(project: ProjectRecord, status?: ProjectRecord['status']) {
 return {
  ...project,
  updatedAt: nowIso(),
  stateVersion: project.stateVersion + 1,
  ...(status ? { status } : {}),
 } satisfies ProjectRecord;
}

export function toWorkspaceSnapshot(project: ProjectRecord, status: WorkspaceStatus | string, exportJson?: string) {
 return {
  kind: 'youtube_coach_workspace',
  status,
  project,
  exportJson,
  stateVersion: project.stateVersion,
 } satisfies WorkspaceSnapshot;
}

export function toProjectListItem(project: ProjectRecord) {
 return {
  projectId: project.projectId,
  name: project.name,
  status: project.status,
  updatedAt: project.updatedAt,
  stateVersion: project.stateVersion,
 } satisfies ProjectListItem;
}
