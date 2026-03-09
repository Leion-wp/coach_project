import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export interface StaticAsset {
 body: Buffer | string;
 contentType: string;
}

export function guessContentType(filePath: string) {
 if (filePath.endsWith('.js')) return 'text/javascript; charset=utf-8';
 if (filePath.endsWith('.css')) return 'text/css; charset=utf-8';
 if (filePath.endsWith('.svg')) return 'image/svg+xml';
 if (filePath.endsWith('.html')) return 'text/html; charset=utf-8';
 if (filePath.endsWith('.json')) return 'application/json; charset=utf-8';
 return 'application/octet-stream';
}

export function createStaticAssetResolver(distDir: string) {
 return (requestPath: string): StaticAsset | undefined => {
  const normalized = requestPath === '/' ? 'index.html' : requestPath.replace(/^\//, '');
  const filePath = path.join(distDir, normalized);
  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
   return undefined;
  }
  return {
   body: readFileSync(filePath),
   contentType: guessContentType(filePath),
  };
 };
}

export function buildWidgetHtmlFromDist(options: {
 distDir: string;
 baseUrl: string;
 fallbackHtml: string;
}) {
 const indexPath = path.join(options.distDir, 'index.html');
 if (!existsSync(indexPath)) {
  return options.fallbackHtml;
 }
 let html = readFileSync(indexPath, 'utf8');
 html = html.replace(/(src|href)=['"]\//g, (_match, attr) => `${attr}="${options.baseUrl}/`);
 return html;
}
