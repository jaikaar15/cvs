import type { StorageLike } from '../ui/storage';
import { parseEditableProject, type Project } from './model';

export const LIBRARY_KEY = 'cvs.autonomous.v1';
const key = (p: Project) => `${p.kind}/${p.name}`;
function editable(value: unknown): Project | undefined {
  try { return parseEditableProject(JSON.stringify(value)); } catch { return undefined; }
}

/** Keep unknown entries verbatim; a corrupt container blocks writes instead of replacing saved work. */
export function readLibrary(storage: StorageLike) {
  const json = storage.getItem(LIBRARY_KEY);
  const raw: unknown = json === null ? [] : JSON.parse(json);
  if (!Array.isArray(raw)) throw new Error('The saved library could not be read. Export or repair its stored data before saving.');
  const projects = raw.flatMap(item => { const p = editable(item); return p ? [p] : []; });
  return { raw, projects, unreadable: raw.length - projects.length };
}

export function saveProject(storage: StorageLike, project: Project) {
  const clean = parseEditableProject(JSON.stringify(project));
  const { raw } = readLibrary(storage);
  const next = raw.filter(item => { const p = editable(item); return !p || key(p) !== key(clean); });
  next.push(clean);
  if (next.length > 40) throw new Error('Your local library is full. Delete an item before saving another.');
  storage.setItem(LIBRARY_KEY, JSON.stringify(next));
  return readLibrary(storage);
}

export function deleteProject(storage: StorageLike, project: Project) {
  const { raw } = readLibrary(storage);
  storage.setItem(LIBRARY_KEY, JSON.stringify(raw.filter(item => {
    const p = editable(item); return !p || key(p) !== key(project);
  })));
  return readLibrary(storage);
}
