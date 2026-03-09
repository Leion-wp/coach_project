import { EventEmitter } from 'node:events';

import {
 compactLines,
 createId,
 createProject,
 extractKeywords,
 normalizeProfile,
 nowIso,
 splitLines,
 summarizeSubject,
 toWorkspaceSnapshot,
 touchProject,
} from './defaults.js';
import type { ProjectStore } from './project-store.js';
import type { OpenWorkspaceInput, PackSection, ProjectRecord, ResearchSignal, WorkspaceSnapshot } from './types.js';

export const WORKSPACE_CHANGED_EVENT = 'workspace:changed';

export interface CoachWorkspaceServiceOptions {
 store: ProjectStore;
 youtubeApiKey?: string;
 logger?: Pick<Console, 'error'>;
}

export class CoachWorkspaceService extends EventEmitter {
 private readonly store: ProjectStore;
 private readonly youtubeApiKey?: string;
 private readonly logger: Pick<Console, 'error'>;

 constructor(options: CoachWorkspaceServiceOptions) {
  super();
  this.store = options.store;
  this.youtubeApiKey = options.youtubeApiKey?.trim();
  this.logger = options.logger ?? console;
 }

 async init() {
  await this.store.init();
 }

 async listProjects() {
  await this.store.init();
  return this.store.listProjects();
 }

 async openWorkspace(input: OpenWorkspaceInput = {}) {
  const project = await this.resolveProject(input);
  return this.publishSnapshot(toWorkspaceSnapshot(project, 'workspace-open'));
 }

 async analyzeLandscape(projectId: string) {
  const project = await this.requireProject(projectId);
  let signals: ResearchSignal[] | undefined;
  try {
   signals = await this.fetchYoutubeSignals(project);
  } catch (error) {
   this.logger.error('YouTube analysis fallback:', error);
  }
  const next = touchProject({ ...project, research: this.buildResearch(project, signals) }, 'researched');
  await this.store.saveProject(next);
  return this.publishSnapshot(toWorkspaceSnapshot(next, 'research-ready'));
 }

 async generateVideoIdeas(projectId: string, count = 3) {
  const project = await this.requireProject(projectId);
  const next = touchProject({ ...project, ideas: this.buildIdeas(project, count) }, 'researched');
  await this.store.saveProject(next);
  return this.publishSnapshot(toWorkspaceSnapshot(next, 'ideas-ready'));
 }

 async buildVideoPack(projectId: string, ideaId?: string) {
  const project = await this.requireProject(projectId);
  const idea = project.ideas.find((item) => item.id === (ideaId ?? project.selectedIdeaId)) ?? project.ideas[0];
  if (!idea) {
   throw new Error('Generate ideas before building a video pack.');
  }

  const next = touchProject(
   {
    ...project,
    selectedIdeaId: idea.id,
    pack: {
     ideaId: idea.id,
     angle: idea.angle,
     hook: idea.hook,
     titles: [...idea.packaging.workingTitles],
     description: `This video helps ${project.profile.audience} turn ${project.profile.niche} into a repeatable creator system. Watch until the end for the action plan and publish checklist.`,
     thumbnailBrief: `${idea.packaging.thumbnailConcept} Use one short headline and one human reaction.`,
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
    },
   },
   'pack-built',
  );

  await this.store.saveProject(next);
  return this.publishSnapshot(toWorkspaceSnapshot(next, 'pack-ready'));
 }

 async updateVideoPackSection(projectId: string, section: PackSection, instruction: string) {
  const project = await this.requireProject(projectId);
  if (!project.pack) {
   throw new Error('Build a video pack before updating a section.');
  }

  const clean = instruction.trim();
  const nextPack = { ...project.pack };
  if (clean) {
   if (section === 'titles') nextPack.titles = splitLines(clean);
   else if (section === 'outline') nextPack.outline = splitLines(clean);
   else if (section === 'script') nextPack.script = splitLines(clean);
   else if (section === 'storyboard') nextPack.storyboard = splitLines(clean);
   else if (section === 'filmingChecklist') nextPack.filmingChecklist = splitLines(clean);
   else if (section === 'angle') nextPack.angle = clean;
   else if (section === 'hook') nextPack.hook = clean;
   else if (section === 'description') nextPack.description = clean;
   else if (section === 'thumbnailBrief') nextPack.thumbnailBrief = clean;
   else if (section === 'cta') nextPack.cta = clean;
  }

  const next = touchProject({ ...project, pack: nextPack }, 'pack-built');
  await this.store.saveProject(next);
  return this.publishSnapshot(toWorkspaceSnapshot(next, 'pack-updated'));
 }

 async saveProject(project: ProjectRecord) {
  const normalized = {
   ...project,
   name: project.name?.trim() || 'YouTube Coach Project',
   brief: project.brief?.trim() || 'Build a stronger YouTube concept from strategy to script.',
   profile: normalizeProfile(project.profile),
   createdAt: project.createdAt || nowIso(),
   updatedAt: nowIso(),
   stateVersion: Number(project.stateVersion ?? 0) + 1,
  } satisfies ProjectRecord;

  await this.store.saveProject(normalized);
  return this.publishSnapshot(toWorkspaceSnapshot(normalized, 'saved'));
 }

 async loadProject(projectId?: string) {
  const resolvedProjectId = projectId ?? (await this.store.latestProjectId());
  if (!resolvedProjectId) {
   const fresh = createProject({});
   await this.store.saveProject(fresh);
   return this.publishSnapshot(toWorkspaceSnapshot(fresh, 'workspace-open'));
  }
  const project = await this.store.loadProject(resolvedProjectId);
  if (!project) {
   throw new Error(`Project not found: ${resolvedProjectId}`);
  }
  return this.publishSnapshot(toWorkspaceSnapshot(project, 'loaded'));
 }

 async exportProjectJson(projectId: string) {
  const project = await this.requireProject(projectId);
  return this.publishSnapshot(toWorkspaceSnapshot(project, 'export-ready', JSON.stringify(project, null, 2)));
 }

 onWorkspaceChanged(listener: (snapshot: WorkspaceSnapshot) => void) {
  this.on(WORKSPACE_CHANGED_EVENT, listener);
  return () => this.off(WORKSPACE_CHANGED_EVENT, listener);
 }

 async close() {
  await this.store.close();
 }

 private async resolveProject(input: OpenWorkspaceInput) {
  await this.store.init();
  if (input.projectId) {
   const existing = await this.store.loadProject(input.projectId);
   if (existing) {
    const changed =
     Boolean(input.projectName?.trim()) ||
     Boolean(input.brief?.trim()) ||
     Boolean(input.profile && Object.keys(input.profile).length);

    if (!changed) {
     return existing;
    }

    const next = touchProject({
     ...existing,
     ...(input.projectName?.trim() ? { name: input.projectName.trim() } : {}),
     ...(input.brief?.trim() ? { brief: input.brief.trim() } : {}),
     ...(input.profile ? { profile: normalizeProfile({ ...existing.profile, ...input.profile }) } : {}),
    });
    await this.store.saveProject(next);
    return next;
   }
  }
  const project = createProject(input);
  await this.store.saveProject(project);
  return project;
 }

 private async requireProject(projectId: string) {
  const project = await this.store.loadProject(projectId);
  if (!project) {
   throw new Error(`Project not found: ${projectId}`);
  }
  return project;
 }

 private publishSnapshot(snapshot: WorkspaceSnapshot) {
  this.emit(WORKSPACE_CHANGED_EVENT, snapshot);
  return snapshot;
 }

 private async fetchYoutubeSignals(project: ProjectRecord) {
  if (!this.youtubeApiKey) {
   return undefined;
  }
  const queryTerms = compactLines([project.profile.niche, project.profile.channelName, project.brief]).join(' ');
  const params = new URLSearchParams({
   part: 'snippet',
   type: 'video',
   maxResults: '5',
   q: queryTerms.slice(0, 120),
   key: this.youtubeApiKey,
  });
  const response = await fetch(`https://www.googleapis.com/youtube/v3/search?${params.toString()}`);
  if (!response.ok) {
   throw new Error(`YouTube API request failed with ${response.status}`);
  }
  const payload = (await response.json()) as { items?: Array<Record<string, any>> };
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
    url: `https://www.youtube.com/watch?v=${videoId}`,
    note: `Strong signal around ${snippet.title} for ${project.profile.niche}.`,
    source: 'youtube-api',
   });
  }
  return signals;
 }

 private buildResearch(project: ProjectRecord, signals?: ResearchSignal[]) {
  const keywords = compactLines([
   ...extractKeywords(project.brief),
   ...extractKeywords(project.profile.niche),
   ...extractKeywords(project.profile.audience),
  ]);
  const contentPillars = compactLines([
   ...keywords.slice(0, 4).map((keyword) => `Ownable angle on ${keyword}`),
   'Practical creator systems',
   'Behind-the-scenes deconstruction',
  ]).slice(0, 4);
  const apiStatus: 'connected' | 'fallback' = signals ? 'connected' : 'fallback';
  return {
   apiStatus,
   analyzedAt: nowIso(),
   summary: `Research mode: ${apiStatus}. Focus the channel on ${summarizeSubject(project)} with a sharper point of view and quicker payoffs.`,
   opportunities: [
    'Bridge beginner pain and creator strategy with one clear promise.',
    `Build repeatable formats around ${keywords[0] ?? 'creator systems'}.`,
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

 private buildIdeas(project: ProjectRecord, count: number) {
  const research = project.research ?? this.buildResearch(project);
  const seeds = compactLines([
   ...research.trendingTopics,
   ...research.contentPillars,
   ...extractKeywords(project.brief),
  ]);
  const total = Math.max(1, Math.min(count, 5));
  return Array.from({ length: total }, (_, index) => {
   const seed = seeds[index] ?? project.profile.niche;
   const score = 88 - index * 4;
   return {
    id: createId('idea'),
    title: `How to win with ${seed} on YouTube`,
    angle: `Turn ${seed} into a concrete growth system the viewer can copy this week.`,
    hook: `Most creators stay vague on ${seed}. This video gives them the operating system.`,
    whyNow: 'The topic connects high curiosity with a repeatable format for your channel.',
    targetAudience: project.profile.audience,
    differentiator: project.profile.differentiators[0] ?? 'Actionable coaching',
    score,
    scoreBreakdown: {
     novelty: Math.max(70, score - 4),
     searchFit: score,
     authorityFit: score - 2,
     productionEase: Math.max(68, score - 6),
    },
    keyPoints: [
     `Clarify the real viewer pain around ${seed}.`,
     'Show a three-step system that creates momentum fast.',
     'End with one action the viewer can do in 24 hours.',
    ],
    packaging: {
     workingTitles: [
      `The ${seed} playbook for small creators`,
      `I fixed my YouTube approach with ${seed}`,
      `The real strategy behind ${seed} videos`,
     ],
     thumbnailConcept: `Bold promise around ${seed} with one visual contrast.`,
     promise: 'A faster path from idea to publishable video.',
    },
   };
  });
 }
}
