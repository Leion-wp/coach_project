import type { ProjectListItem, ProjectRecord } from './types.js';

export interface ProjectStore {
 init(): Promise<void>;
 listProjects(): Promise<ProjectListItem[]>;
 latestProjectId(): Promise<string | undefined>;
 loadProject(projectId: string): Promise<ProjectRecord | undefined>;
 saveProject(project: ProjectRecord): Promise<ProjectRecord>;
 close(): Promise<void>;
}
