// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

// Every text exists in both languages, and every text a screen asks for exists.
// Without this, a missing text shows its key on the screen, for example "orders.newTitle".

const root = fileURLToPath(new URL('..', import.meta.url));

function flat(tree: object, path = ''): Record<string, string> {
  return Object.assign({}, ...Object.entries(tree).map(([k, v]) => (typeof v === 'string' ? { [path + k]: v } : flat(v as object, `${path}${k}.`))));
}
const texts = { ar: flat(ar), en: flat(en) };
const keys = Object.keys(texts.en);
// The choices of a plural are not values: {n, plural, one {1 order} other {{n} orders}}
const withoutChoices = (text: string) => {
  let depth = 0;
  return [...text].filter((c) => (c === '{' ? depth++ < 1 : c === '}' ? --depth < 1 : depth < 2)).join('');
};
const placeholders = (text: string) => [...new Set([...withoutChoices(text).matchAll(/\{\s*(\w+)|<(\w+)>/g)].map((m) => m[1] ?? `<${m[2]}>`))].sort();

const filesIn = (dir: string, ending: RegExp): string[] =>
  readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((f) => f.isFile() && ending.test(f.name))
    .map((f) => join(f.parentPath, f.name));

describe('Arabic and English', () => {
  it('have the same texts', () => {
    expect(Object.keys(texts.ar).sort()).toEqual([...keys].sort());
  });
  it('have no empty text', () => {
    expect(Object.values(texts).flatMap((t) => Object.entries(t).filter(([, v]) => !v.trim()).map(([k]) => k))).toEqual([]);
  });
  it('fill in the same values', () => {
    expect(keys.filter((k) => placeholders(texts.ar[k] ?? '').join() !== placeholders(texts.en[k]!).join())).toEqual([]);
  });
  it('are not mixed up', () => {
    const arabic = /[ء-ي]/;
    // The button that changes the language is written in the other language
    expect(keys.filter((k) => k !== 'app.language' && arabic.test(texts.en[k]!) && !/[A-Za-z]/.test(texts.en[k]!))).toEqual([]);
  });
});

// The strings an expression can become. null: only known when the app runs.
function valuesOf(e: ts.Expression): Array<string | RegExp> | null {
  if (ts.isStringLiteralLike(e)) return [e.text];
  if (ts.isParenthesizedExpression(e) || ts.isAsExpression(e)) return valuesOf(e.expression);
  if (ts.isConditionalExpression(e)) {
    const [a, b] = [valuesOf(e.whenTrue), valuesOf(e.whenFalse)];
    return a || b ? [...(a ?? []), ...(b ?? [])] : null;
  }
  if (ts.isTemplateExpression(e)) {
    const safe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return [new RegExp(`^${safe(e.head.text)}${e.templateSpans.map((s) => '.+' + safe(s.literal.text)).join('')}$`)];
  }
  return null;
}

// Finds `const t = useTranslations('orders')` and every `t('...')` that uses it
function usedTexts(file: string) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const used: Array<{ where: string; key: string | RegExp }> = [];
  const walk = (node: ts.Node, scope: Map<string, string>) => {
    const inner = ts.isFunctionLike(node) ? new Map(scope) : scope;
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const call = ts.isAwaitExpression(node.initializer) ? node.initializer.expression : node.initializer;
      if (ts.isCallExpression(call) && ['useTranslations', 'getTranslations'].includes(call.expression.getText(source))) {
        const name = call.arguments[0];
        inner.set(node.name.text, name && ts.isStringLiteralLike(name) ? `${name.text}.` : '');
      }
    }
    if (ts.isCallExpression(node) && node.arguments[0]) {
      const f = node.expression;
      const name = ts.isIdentifier(f) ? f.text : ts.isPropertyAccessExpression(f) && ts.isIdentifier(f.expression) && ['rich', 'markup', 'raw'].includes(f.name.text) ? f.expression.text : '';
      const space = inner.get(name);
      if (space !== undefined) {
        const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
        for (const v of valuesOf(node.arguments[0]) ?? []) {
          const key = typeof v === 'string' ? space + v : new RegExp(v.source.replace('^', `^${space.replace('.', '\\.')}`));
          used.push({ where: `${relative(root, file)}:${line}`, key });
        }
      }
    }
    ts.forEachChild(node, (child) => walk(child, inner));
  };
  walk(source, new Map());
  return used;
}

describe('the screens', () => {
  const used = ['app', 'components', 'lib'].flatMap((d) => filesIn(join(root, d), /\.tsx?$/)).flatMap(usedTexts);

  it('ask only for texts that exist', () => {
    expect(used.length).toBeGreaterThan(500);
    const missing = used.filter(({ key }) => (typeof key === 'string' ? !(key in texts.en) : !keys.some((k) => key.test(k))));
    expect(missing.map((m) => `${m.where} ${String(m.key)}`)).toEqual([]);
  });

  it('can name everything the server writes in the activity list', () => {
    const api = join(root, '../api/src');
    // These names are put together while the server runs
    const actions = new Set(['product_activated', 'product_deactivated', ...['brands', 'categories', 'dosage_forms'].flatMap((x) => [`${x}_added`, `${x}_changed`])].map((x) => 'actions.' + x));
    for (const file of filesIn(api, /\.ts$/)) {
      // Panel actions have their own texts
      const space = file.includes(`${join('modules', 'platform')}`) ? 'platform.action.' : 'actions.';
      const code = readFileSync(file, 'utf8');
      for (const [, expression] of code.matchAll(/\baction: ([^,\n]*'[^,\n]*),/g)) {
        for (const [, name] of expression!.matchAll(/(?<!=== )'([a-z_]+)'/g)) actions.add(space + name);
      }
    }
    expect(actions.size).toBeGreaterThan(40);
    expect([...actions].filter((a) => !(a in texts.en))).toEqual([]);
  });
});
