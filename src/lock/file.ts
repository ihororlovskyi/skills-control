import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export interface LockFile {
  skills: Record<string, unknown>;
}

export function getLockPath(global: boolean): string {
  return global ? join(homedir(), '.agents', '.skill-lock.json') : 'skills-lock.json';
}

export function readLock(path: string): LockFile {
  if (!existsSync(path)) return { skills: {} };
  return JSON.parse(readFileSync(path, 'utf8')) as LockFile;
}

// The reason a lock cannot be read (not JSON, a directory, no permission), or null when it can
export function lockReadError(path: string): string | null {
  try {
    const lock: unknown = readLock(path);
    const skills = (lock as { skills?: unknown } | null)?.skills;
    if (typeof skills === 'object' && skills !== null && !Array.isArray(skills)) return null;
    return 'no "skills" object';
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

function serialize(lock: LockFile): string {
  return `${JSON.stringify(lock, null, 2)}\n`;
}

export function writeLock(path: string, lock: LockFile): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = join(dirname(path), `.${Date.now()}.skill-lock.json`);
  writeFileSync(tmp, serialize(lock));
  renameSync(tmp, path);
}

export function countLockLinesToRemove(path: string, names: string[]): number {
  if (!existsSync(path)) return 0;
  const lock = readLock(path);
  const before = serialize(lock);
  const after: LockFile = { skills: { ...lock.skills } };
  for (const name of names) delete after.skills[name];
  return before.split('\n').length - serialize(after).split('\n').length;
}

export function removeSkillFromLock(path: string, skill: string): { removed: boolean } {
  if (!existsSync(path)) return { removed: false };
  const lock = readLock(path);
  if (!Object.hasOwn(lock.skills, skill)) return { removed: false };
  delete lock.skills[skill];
  writeLock(path, lock);
  return { removed: true };
}
