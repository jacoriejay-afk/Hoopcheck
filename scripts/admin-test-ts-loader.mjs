// Compile only the actual admin helper sources exercised by the existing tests.
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const allowed = new Set([
  'adminAlertPreferences','adminAnnouncement','adminPriorityAlerts','adminPushDelivery',
  'adminPushRegistration','adminPushTap','adminPushWorker','adminRuntimeControls',
  'adminPushScheduler','adminSystemHealth',
].map(name => new URL('../lib/' + name + '.ts', import.meta.url).href));
export async function load(url, context, nextLoad) {
  if (!allowed.has(url)) return nextLoad(url, context);
  const result = ts.transpileModule(await readFile(new URL(url), 'utf8'), {
    fileName: new URL(url).pathname,
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    reportDiagnostics: true,
  });
  const errors = (result.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error);
  if (errors.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(errors, {getCanonicalFileName: x => x, getCurrentDirectory: () => process.cwd(), getNewLine: () => '\n'}));
  return { format: 'module', source: result.outputText, shortCircuit: true };
}
