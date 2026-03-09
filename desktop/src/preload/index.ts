import { contextBridge, ipcRenderer } from 'electron';

import type { CoachDesktopApi, LayoutState, WorkspaceSnapshot } from '@youtube-coach/shared';

const api: CoachDesktopApi = {
 getSnapshot: (projectId) => ipcRenderer.invoke('workspace:getSnapshot', projectId),
 listProjects: () => ipcRenderer.invoke('workspace:listProjects'),
 runAction: (request) => ipcRenderer.invoke('workspace:runAction', request),
 saveDraft: (project) => ipcRenderer.invoke('workspace:saveDraft', project),
 getDevStatus: () => ipcRenderer.invoke('workspace:getDevStatus'),
 getLayout: () => ipcRenderer.invoke('shell:getLayout'),
 setChatPaneWidth: (width) => ipcRenderer.invoke('shell:setChatPaneWidth', width),
 openExternal: (href) => ipcRenderer.invoke('shell:openExternal', href),
 onWorkspaceChanged: (listener) => {
  const handler = (_event: Electron.IpcRendererEvent, snapshot: WorkspaceSnapshot) => listener(snapshot);
  ipcRenderer.on('workspace:changed', handler);
  return () => ipcRenderer.removeListener('workspace:changed', handler);
 },
 onLayoutChanged: (listener) => {
  const handler = (_event: Electron.IpcRendererEvent, layout: LayoutState) => listener(layout);
  ipcRenderer.on('shell:layoutChanged', handler);
  return () => ipcRenderer.removeListener('shell:layoutChanged', handler);
 },
};

contextBridge.exposeInMainWorld('coachDesktop', api);
