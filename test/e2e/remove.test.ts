import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { run } from './helpers';

const CLI = resolve(__dirname, '..', '..', 'dist', 'cli.js');

const LOCK_DIR = join(process.cwd(), 'test', 'fixtures', 'lock');

let TMP = '';

beforeEach(() => {
  TMP = mkdtempSync(join(tmpdir(), 'skl-rm-e2e-'));
  cpSync(LOCK_DIR, TMP, { recursive: true });
});

afterEach(() => rmSync(TMP, { recursive: true, force: true }));

describe('skl rm', () => {
  it('in a subdirectory of a git repo removes from the repo root', () => {
    mkdirSync(join(TMP, '.git'));
    mkdirSync(join(TMP, 'sub'));
    const { exitCode } = run(['rm', '--yes', 'skill-foo'], join(TMP, 'sub'));
    expect(exitCode).toBe(0);
    expect(existsSync(join(TMP, '.claude/skills/skill-foo'))).toBe(false);
    const lock = JSON.parse(readFileSync(join(TMP, 'skills-lock.json'), 'utf8'));
    expect(Object.keys(lock.skills)).not.toContain('skill-foo');
  });

  it('--yes removes disk skills and the lock entry', () => {
    expect(existsSync(join(TMP, '.claude/skills/skill-foo/SKILL.md'))).toBe(true);
    const { stdout, exitCode } = run(['rm', '--yes', 'skill-foo'], TMP);
    expect(exitCode).toBe(0);
    expect(stdout).toContain('skill-foo');
    expect(stdout).not.toContain('will be removed from:');
    expect(stdout).toContain('1 skill skill-foo removed from:');
    expect(existsSync(join(TMP, '.claude/skills/skill-foo'))).toBe(false);
    const lock = JSON.parse(readFileSync(join(TMP, 'skills-lock.json'), 'utf8'));
    expect(Object.keys(lock.skills)).not.toContain('skill-foo');
  });

  it('reports a broken skills-lock.json without a stack trace and removes nothing', () => {
    writeFileSync(join(TMP, 'skills-lock.json'), '{bad');
    for (const args of [['rm', '--yes', 'skill-foo'], ['rm', '--yes', '.']]) {
      const { stderr, exitCode } = run(args, TMP);
      expect(exitCode).toBe(1);
      expect(stderr).toContain('skl rm: cannot read skills-lock.json: ');
      expect(stderr).not.toContain('    at ');
    }
    expect(existsSync(join(TMP, '.claude/skills/skill-foo'))).toBe(true);
  });

  it('reports "not found" when a location is missing', () => {
    const { stdout, exitCode } = run(['rm', '--yes', 'skill-baz'], TMP);
    expect(exitCode).toBe(0);
    expect(stdout).toContain('skill-baz');
    expect(stdout).toContain('.agents/skills/   not found');
    expect(stdout).toContain('.claude/skills/   not found');
  });

  it('exits 1 when nothing matches', () => {
    const { stdout, exitCode } = run(['rm', '--yes', 'nonexistent'], TMP);
    expect(exitCode).toBe(1);
    expect(stdout).toContain('"nonexistent" is not in lock or on disk');
  });

  it('removes multiple skills with a single pair of confirmations (--yes)', () => {
    const { stdout, exitCode } = run(['rm', '--yes', 'skill-foo', 'skill-bar'], TMP);
    expect(exitCode).toBe(0);
    expect(stdout).toContain('2 skills skill-foo skill-bar removed from:');
    expect(stdout).not.toContain('"skill-foo"');
    expect(stdout).not.toContain('skill-foo,');
    expect(existsSync(join(TMP, '.claude/skills/skill-foo'))).toBe(false);
    expect(existsSync(join(TMP, '.claude/skills/skill-bar'))).toBe(false);
    const lock = JSON.parse(readFileSync(join(TMP, 'skills-lock.json'), 'utf8'));
    expect(Object.keys(lock.skills)).not.toContain('skill-foo');
    expect(Object.keys(lock.skills)).not.toContain('skill-bar');
  });

  it('rm alias works', () => {
    const { stdout, exitCode } = run(['remove', '--yes', 'skill-foo'], TMP);
    expect(exitCode).toBe(0);
    expect(stdout).toContain('skill-foo');
  });

  it('without --yes, declining Proceed? aborts and changes nothing', () => {
    const r = spawnSync(process.execPath, [CLI, 'rm', 'skill-foo'], {
      cwd: TMP,
      encoding: 'utf8',
      input: 'n\n',
      env: { ...process.env, SKL_X_NO_UPDATE_CHECK: '1' },
    });
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('\n\nProceed?');
    expect(r.stdout).toContain('Aborted');
    expect(existsSync(join(TMP, '.claude/skills/skill-foo'))).toBe(true);
    const lock = JSON.parse(readFileSync(join(TMP, 'skills-lock.json'), 'utf8'));
    expect(Object.keys(lock.skills)).toContain('skill-foo');
  });

  it('without --yes, y then n removes disk dirs but keeps the lock entry', () => {
    const r = spawnSync(process.execPath, [CLI, 'rm', 'skill-foo'], {
      cwd: TMP,
      encoding: 'utf8',
      input: 'y\nn\n',
      env: { ...process.env, SKL_X_NO_UPDATE_CHECK: '1' },
    });
    expect(r.status).toBe(0);
    expect(existsSync(join(TMP, '.claude/skills/skill-foo'))).toBe(false);
    expect(r.stdout).toContain('1 skill (1 line) kept');
    const lock = JSON.parse(readFileSync(join(TMP, 'skills-lock.json'), 'utf8'));
    expect(Object.keys(lock.skills)).toContain('skill-foo');
  });

  it('without --yes, y then y removes both disk dirs and the lock entry', () => {
    const r = spawnSync(process.execPath, [CLI, 'rm', 'skill-foo'], {
      cwd: TMP,
      encoding: 'utf8',
      input: 'y\ny\n',
      env: { ...process.env, SKL_X_NO_UPDATE_CHECK: '1' },
    });
    expect(r.status).toBe(0);
    expect(existsSync(join(TMP, '.claude/skills/skill-foo'))).toBe(false);
    const lock = JSON.parse(readFileSync(join(TMP, 'skills-lock.json'), 'utf8'));
    expect(Object.keys(lock.skills)).not.toContain('skill-foo');
  });

  it('skips the lock question entirely when the skill is not in lock', () => {
    const tmpDir = mkdtempSync(join(tmpdir(), 'skl-rm-nolock-'));
    writeFileSync(join(tmpDir, 'skills-lock.json'), JSON.stringify({ skills: {} }));
    mkdirSync(join(tmpDir, '.claude', 'skills', 'foo'), { recursive: true });
    writeFileSync(join(tmpDir, '.claude', 'skills', 'foo', 'SKILL.md'), 'x');

    const r = spawnSync(process.execPath, [CLI, 'rm', 'foo'], {
      cwd: tmpDir,
      encoding: 'utf8',
      input: 'y\n',
      env: { ...process.env, SKL_X_NO_UPDATE_CHECK: '1' },
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('not in lock');
    expect(existsSync(join(tmpDir, '.claude', 'skills', 'foo'))).toBe(false);

    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('--lock-only removes only the lock entry, keeps disk dirs', () => {
    const { stdout, exitCode } = run(['rm', '--lock-only', '--yes', 'skill-foo'], TMP);
    expect(exitCode).toBe(0);
    expect(stdout).toContain('skills-lock.json');
    expect(stdout).not.toContain('.agents/skills');
    expect(stdout).not.toContain('.claude/skills');
    expect(existsSync(join(TMP, '.claude/skills/skill-foo'))).toBe(true);
    const lock = JSON.parse(readFileSync(join(TMP, 'skills-lock.json'), 'utf8'));
    expect(Object.keys(lock.skills)).not.toContain('skill-foo');
  });

  it.each(['--lo', '--ao', '--co', '-lo', '-ao', '-co', '--bogus'])(
    'unknown option %s is rejected and nothing is removed',
    (flag) => {
      const { stderr, exitCode } = run(['rm', flag, '--yes', 'skill-foo'], TMP);
      expect(exitCode).toBe(1);
      expect(stderr).toContain(`Unknown option: ${flag}`);
      expect(existsSync(join(TMP, '.claude/skills/skill-foo/SKILL.md'))).toBe(true);
      const lock = JSON.parse(readFileSync(join(TMP, 'skills-lock.json'), 'utf8'));
      expect(Object.keys(lock.skills)).toContain('skill-foo');
    },
  );

  it('--claude-only removes only .claude/skills, keeps lock and .agents/skills', () => {
    const { stdout, exitCode } = run(['rm', '--claude-only', '--yes', 'skill-foo'], TMP);
    expect(exitCode).toBe(0);
    expect(stdout).toContain('.claude/skills');
    expect(stdout).not.toContain('.agents/skills');
    expect(stdout).not.toContain('skills-lock.json');
    expect(existsSync(join(TMP, '.claude/skills/skill-foo'))).toBe(false);
    const lock = JSON.parse(readFileSync(join(TMP, 'skills-lock.json'), 'utf8'));
    expect(Object.keys(lock.skills)).toContain('skill-foo');
  });

  it('--agents-only removes only .agents/skills, keeps lock and .claude/skills', () => {
    const tmpDir = mkdtempSync(join(tmpdir(), 'skl-rm-agents-only-'));
    writeFileSync(join(tmpDir, 'skills-lock.json'), JSON.stringify({ skills: { foo: {} } }));
    mkdirSync(join(tmpDir, '.agents', 'skills', 'foo'), { recursive: true });
    writeFileSync(join(tmpDir, '.agents', 'skills', 'foo', 'SKILL.md'), 'x');
    mkdirSync(join(tmpDir, '.claude', 'skills', 'foo'), { recursive: true });
    writeFileSync(join(tmpDir, '.claude', 'skills', 'foo', 'SKILL.md'), 'x');

    const r = spawnSync(process.execPath, [CLI, 'rm', 'foo', '--agents-only', '--yes'], {
      cwd: tmpDir,
      encoding: 'utf8',
      env: { ...process.env, SKL_X_NO_UPDATE_CHECK: '1' },
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('.agents/skills');
    expect(r.stdout).not.toContain('.claude/skills');
    expect(existsSync(join(tmpDir, '.agents', 'skills', 'foo'))).toBe(false);
    expect(existsSync(join(tmpDir, '.claude', 'skills', 'foo'))).toBe(true);
    const lock = JSON.parse(readFileSync(join(tmpDir, 'skills-lock.json'), 'utf8'));
    expect(lock.skills).toHaveProperty('foo');

    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('two -only flags together are rejected', () => {
    const { stderr, exitCode } = run(
      ['rm', 'skill-foo', '--agents-only', '--claude-only', '--yes'],
      TMP,
    );
    expect(exitCode).toBe(1);
    expect(stderr).toContain('mutually exclusive');
  });

  it('colors the real-install line green and the symlink line yellow (FORCE_COLOR)', () => {
    const tmpDir = mkdtempSync(join(tmpdir(), 'skl-rm-colors-'));
    writeFileSync(join(tmpDir, 'skills-lock.json'), JSON.stringify({ skills: {} }));
    mkdirSync(join(tmpDir, '.agents', 'skills', 'foo'), { recursive: true });
    writeFileSync(join(tmpDir, '.agents', 'skills', 'foo', 'SKILL.md'), 'x');
    mkdirSync(join(tmpDir, '.claude', 'skills'), { recursive: true });
    symlinkSync(
      join(tmpDir, '.agents', 'skills', 'foo'),
      join(tmpDir, '.claude', 'skills', 'foo'),
      'dir',
    );

    // without --yes, so the plan block (green/yellow) is printed
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      SKL_X_NO_UPDATE_CHECK: '1',
      FORCE_COLOR: '1',
    };
    delete env.NO_COLOR;
    const r = spawnSync(process.execPath, [CLI, 'rm', 'foo'], {
      cwd: tmpDir,
      encoding: 'utf8',
      input: 'y\n',
      env,
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('\x1b[32m');
    expect(r.stdout).toContain('\x1b[33m');
    expect(r.stdout).toContain('1 folder, 0 subfolders, 1 file');
    expect(r.stdout).toContain('1 symlink');
    // the symlink itself must be gone from disk, not left dangling
    expect(() => lstatSync(join(tmpDir, '.claude', 'skills', 'foo'))).toThrow();
    expect(existsSync(join(tmpDir, '.agents', 'skills', 'foo'))).toBe(false);

    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('colors only target names in multi-target headers and omits quotes and commas', () => {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      FORCE_COLOR: '1',
      SKL_X_NO_UPDATE_CHECK: '1',
    };
    delete env.NO_COLOR;
    const r = spawnSync(process.execPath, [CLI, 'rm', 'skill-foo', 'skill-bar', '--yes'], {
      cwd: TMP,
      encoding: 'utf8',
      env,
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain(
      '2 skills \x1b[31mskill-foo\x1b[0m \x1b[31mskill-bar\x1b[0m removed from:',
    );
    expect(r.stdout).not.toContain('"skill-foo"');
    expect(r.stdout).not.toContain('skill-foo,');
  });

  it('aggregates mixed real and symlink installs across multiple targets in one line', () => {
    const tmpDir = mkdtempSync(join(tmpdir(), 'skl-rm-mixed-'));
    writeFileSync(join(tmpDir, 'skills-lock.json'), JSON.stringify({ skills: {} }));
    mkdirSync(join(tmpDir, '.claude', 'skills', 'real-one'), { recursive: true });
    writeFileSync(join(tmpDir, '.claude', 'skills', 'real-one', 'SKILL.md'), 'x');
    mkdirSync(join(tmpDir, '.agents', 'skills', 'symlinked-one'), { recursive: true });
    writeFileSync(join(tmpDir, '.agents', 'skills', 'symlinked-one', 'SKILL.md'), 'x');
    symlinkSync(
      join(tmpDir, '.agents', 'skills', 'symlinked-one'),
      join(tmpDir, '.claude', 'skills', 'symlinked-one'),
      'dir',
    );

    const r = spawnSync(process.execPath, [CLI, 'rm', 'real-one', 'symlinked-one', '--yes'], {
      cwd: tmpDir,
      encoding: 'utf8',
      env: { ...process.env, SKL_X_NO_UPDATE_CHECK: '1' },
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('.claude/skills/   1 folder, 0 subfolders, 1 file, 1 symlink');
    expect(() => lstatSync(join(tmpDir, '.claude', 'skills', 'symlinked-one'))).toThrow();

    rmSync(tmpDir, { recursive: true, force: true });
  });
});
