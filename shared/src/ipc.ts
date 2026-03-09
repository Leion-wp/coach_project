import type { DevStatus, LayoutState, ProjectListItem, ProjectRecord, WorkspaceActionRequest, WorkspaceSnapshot } from './types.js';

export interface CoachDesktopApi {
 getSnapshot(projectId?: string): Promise<WorkspaceSnapshot>;
 listProjects(): Promise<ProjectListItem[]>;
 runAction(request: WorkspaceActionRequest): Promise<WorkspaceSnapshot>;
 saveDraft(project: ProjectRecord): Promise<WorkspaceSnapshot>;
 getDevStatus(): Promise<DevStatus>;
 getLayout(): Promise<LayoutState>;
 setChatPaneWidth(width: number): Promise<LayoutState>;
 openExternal(href: string): Promise<void>;
 onWorkspaceChanged(listener: (snapshot: WorkspaceSnapshot) => void): () => void;
 onLayoutChanged(listener: (layout: LayoutState) => void): () => void;
}
