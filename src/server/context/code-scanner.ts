import fs from 'node:fs';
import path from 'node:path';

export interface ScannedSourceFile {
  relativePath: string;
  inferredRoute?: string;
  formsCount: number;
  linksFound: string[];
  headingsFound: string[];
}

export interface CodebaseSummary {
  rootPath: string;
  projectName: string;
  framework: string;
  dependencies: string[];
  detectedRoutes: string[];
  sourceFiles: ScannedSourceFile[];
  readmeExcerpt?: string;
}

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.nuxt',
  'vendor',
  'coverage',
  '.superpowers',
]);

const CODE_EXTENSIONS = new Set([
  '.tsx',
  '.jsx',
  '.ts',
  '.js',
  '.vue',
  '.svelte',
  '.html',
  '.php',
]);

/**
 * Guardrail that strictly forbids writing any output file inside the target project repository.
 */
export function assertSafeOutputWrite(
  outputFilePath: string,
  targetRepoPath?: string
): void {
  if (!targetRepoPath) return;
  const normalizedOut = path.resolve(outputFilePath).toLowerCase();
  const normalizedTarget = path.resolve(targetRepoPath).toLowerCase();

  if (
    normalizedOut === normalizedTarget ||
    normalizedOut.startsWith(normalizedTarget + path.sep)
  ) {
    throw new Error(
      `READ-ONLY GUARD: Refusing to write "${outputFilePath}" inside target repository "${targetRepoPath}". Web-App-Tester is 100% read-only toward target codebases.`
    );
  }
}

/**
 * Performs a 100% read-only scan of a target web application codebase to discover
 * routes, components, forms, links, and dependencies.
 */
export function scanTargetCodebaseReadOnly(targetDir: string): CodebaseSummary {
  const resolvedRoot = path.resolve(targetDir);
  if (!fs.existsSync(resolvedRoot)) {
    throw new Error(`Target repository path does not exist: ${resolvedRoot}`);
  }

  let projectName = path.basename(resolvedRoot);
  let dependencies: string[] = [];
  let framework = 'generic-web';

  const pkgJsonPath = path.join(resolvedRoot, 'package.json');
  if (fs.existsSync(pkgJsonPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8')) as {
        name?: string;
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      if (pkg.name) projectName = pkg.name;
      const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
      dependencies = Object.keys(allDeps);

      if (allDeps.next) framework = 'nextjs';
      else if (allDeps.nuxt) framework = 'nuxt';
      else if (allDeps.vue) framework = 'vue';
      else if (allDeps.svelte || allDeps['@sveltejs/kit']) framework = 'svelte';
      else if (allDeps.react) framework = 'react';
    } catch {
      // Ignore malformed package.json
    }
  } else if (fs.existsSync(path.join(resolvedRoot, 'composer.json'))) {
    framework = 'php-laravel';
  }

  let readmeExcerpt: string | undefined;
  const readmePath = path.join(resolvedRoot, 'README.md');
  if (fs.existsSync(readmePath)) {
    try {
      readmeExcerpt = fs.readFileSync(readmePath, 'utf8').slice(0, 1500);
    } catch {
      // Ignore
    }
  }

  const detectedRoutes = new Set<string>(['/']);
  const sourceFiles: ScannedSourceFile[] = [];

  function walk(currentDir: string, depth = 0): void {
    if (depth > 6 || sourceFiles.length >= 120) return;

    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name) && !entry.name.startsWith('.')) {
          walk(path.join(currentDir, entry.name), depth + 1);
        }
        continue;
      }

      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!CODE_EXTENSIONS.has(ext)) continue;

      const fullPath = path.join(currentDir, entry.name);
      const relPath = path
        .relative(resolvedRoot, fullPath)
        .replace(/\\/g, '/');

      let content = '';
      try {
        content = fs.readFileSync(fullPath, 'utf8').slice(0, 24_000);
      } catch {
        continue;
      }

      const inferredRoute = inferRouteFromPath(relPath);
      if (inferredRoute) {
        detectedRoutes.add(inferredRoute);
      }

      // Extract <a href="/..."> or path="/..." from router definitions
      const linksFound: string[] = [];
      const hrefMatches = content.matchAll(
        /(?:href|path|to)\s*=\s*["'](\/[a-zA-Z0-9_\-/]*)["']/g
      );
      for (const match of hrefMatches) {
        if (match[1] && !match[1].startsWith('//')) {
          linksFound.push(match[1]);
          if (!match[1].startsWith('/api/')) {
            detectedRoutes.add(match[1]);
          }
        }
      }

      const formsCount = (content.match(/<form\b/gi) || []).length;
      const headingsFound: string[] = [];
      const hMatches = content.matchAll(/<h[1-3][^>]*>([^<]{2,80})<\/h[1-3]>/gi);
      for (const hm of hMatches) {
        if (hm[1]) headingsFound.push(hm[1].trim());
      }

      sourceFiles.push({
        relativePath: relPath,
        inferredRoute,
        formsCount,
        linksFound: Array.from(new Set(linksFound)),
        headingsFound: Array.from(new Set(headingsFound)),
      });
    }
  }

  walk(resolvedRoot);

  return {
    rootPath: resolvedRoot,
    projectName,
    framework,
    dependencies,
    detectedRoutes: Array.from(detectedRoutes),
    sourceFiles,
    readmeExcerpt,
  };
}

function inferRouteFromPath(relPath: string): string | undefined {
  // Next.js Pages router or standard pages/ folder: src/pages/login.tsx -> /login
  const pagesMatch = relPath.match(
    /(?:^|\/)pages\/(.+?)\.(?:tsx|jsx|ts|js|vue|html|php)$/i
  );
  if (pagesMatch && pagesMatch[1]) {
    const raw = pagesMatch[1];
    if (raw.startsWith('_') || raw.startsWith('api/')) return undefined;
    if (raw === 'index') return '/';
    return '/' + raw.replace(/\/index$/i, '');
  }

  // Next.js App router: src/app/dashboard/page.tsx -> /dashboard
  const appMatch = relPath.match(
    /(?:^|\/)app\/(.+?)\/page\.(?:tsx|jsx|ts|js)$/i
  );
  if (appMatch && appMatch[1]) {
    const cleaned = appMatch[1]
      .split('/')
      .filter((seg) => !seg.startsWith('('))
      .join('/');
    return '/' + cleaned;
  }

  if (/(?:^|\/)app\/page\.(?:tsx|jsx|ts|js)$/i.test(relPath)) {
    return '/';
  }

  return undefined;
}
