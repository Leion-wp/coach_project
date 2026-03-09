import type { CoachDesktopApi } from '@youtube-coach/shared';

declare global {
 interface Window {
  coachDesktop: CoachDesktopApi;
 }
}

export {};
