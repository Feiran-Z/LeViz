import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { __unstable__loadDesignSystem } from 'tailwindcss';

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_ROOT = join(ROOT, 'src');

// These names are selectors/hooks used by the print driver, not styling utilities.
const HOOK_CLASSES = new Set(['print-sheet', 'print-card', 'print-prompt']);
const MARKER_CLASS = /^(?:group|peer)(?:\/[A-Za-z0-9_-]+)?$/;

function fail(message) {
  console.error(`Style check: ${message}`);
  process.exit(1);
}

function sourceFiles(dir, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== 'dist') sourceFiles(path, found);
    } else if (['.ts', '.tsx'].includes(extname(entry.name))) {
      found.push(path);
    }
  }
  return found;
}

function cssFiles(dir, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) cssFiles(path, found);
    else if (extname(entry.name) === '.css') found.push(path);
  }
  return found;
}

function cssClasses() {
  const classes = new Set();
  for (const file of cssFiles(SOURCE_ROOT)) {
    const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const match of css.matchAll(/\.(-?[A-Za-z_][\w-]*)/g)) classes.add(match[1]);
  }
  return classes;
}

function declarations(file) {
  const map = new Map();
  function add(name, initializer) {
    if (!initializer) return;
    const list = map.get(name) ?? [];
    list.push(initializer);
    map.set(name, list);
  }
  function visit(node) {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer
    ) {
      add(node.name.text, node.initializer);
    } else if (
      ts.isPropertyAssignment(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer
    ) {
      // Only used when an object is reached through an identifier/property chain.
      add(node.name.text, node.initializer);
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return map;
}

function createCollector(file, declarationsForFile, occurrences) {
  function addText(text, node) {
    for (const raw of text.split(/\s+/)) {
      const token = raw.trim();
      if (!token || token.includes('${') || token.includes('{') || token.includes('}')) {
        continue;
      }
      occurrences.push({
        file: relative(ROOT, file.fileName),
        line: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1,
        token,
      });
    }
  }

  function collect(expression, seen) {
    if (!expression) return;

    if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression)) {
      addText(expression.text, expression);
      return;
    }

    if (ts.isTemplateExpression(expression)) {
      addText(expression.head.text, expression.head);
      for (const span of expression.templateSpans) {
        addText(span.literal.text, span.literal);
        collect(span.expression, seen);
      }
      return;
    }

    if (ts.isConditionalExpression(expression)) {
      // Do not collect string literals from the condition (they are comparisons,
      // not class names).
      collect(expression.whenTrue, seen);
      collect(expression.whenFalse, seen);
      return;
    }

    if (ts.isBinaryExpression(expression)) {
      const operator = expression.operatorToken.kind;
      if (operator === ts.SyntaxKind.AmpersandAmpersandToken) {
        collect(expression.right, seen);
      } else if (
        operator === ts.SyntaxKind.QuestionQuestionToken ||
        operator === ts.SyntaxKind.BarBarToken ||
        operator === ts.SyntaxKind.PlusToken
      ) {
        collect(expression.left, seen);
        collect(expression.right, seen);
      }
      return;
    }

    if (ts.isIdentifier(expression)) {
      const initializers = declarationsForFile.get(expression.text) ?? [];
      for (const initializer of initializers) {
        const key = initializer.getStart(file);
        if (seen.has(key)) continue;
        seen.add(key);
        collect(initializer, seen);
      }
      return;
    }

    if (
      ts.isPropertyAccessExpression(expression) ||
      ts.isElementAccessExpression(expression)
    ) {
      // Collect every value of a local class map. The property/key itself is
      // not a class name and must not be checked.
      collect(expression.expression, seen);
      return;
    }

    if (ts.isObjectLiteralExpression(expression)) {
      for (const property of expression.properties) {
        if (
          ts.isPropertyAssignment(property) ||
          ts.isShorthandPropertyAssignment(property) ||
          ts.isSpreadAssignment(property)
        ) {
          collect(property.initializer ?? property.name, seen);
        }
      }
      return;
    }

    if (ts.isArrayLiteralExpression(expression)) {
      for (const element of expression.elements) collect(element, seen);
      return;
    }

    if (ts.isCallExpression(expression)) {
      const callee = expression.expression;
      // Array#join's argument is a separator, not a class. Its receiver
      // (the array of class names) is still collected.
      if (
        ts.isPropertyAccessExpression(callee) &&
        ['join', 'trim', 'toLowerCase', 'toUpperCase'].includes(callee.name.text)
      ) {
        collect(callee.expression, seen);
        return;
      }
      collect(callee, seen);
      for (const argument of expression.arguments) collect(argument, seen);
      return;
    }

    if (
      ts.isParenthesizedExpression(expression) ||
      ts.isAsExpression(expression) ||
      ts.isSatisfiesExpression(expression) ||
      ts.isNonNullExpression(expression) ||
      ts.isJsxExpression(expression)
    ) {
      collect(expression.expression, seen);
      return;
    }

    if (ts.isNewExpression(expression)) {
      for (const argument of expression.arguments ?? []) collect(argument, seen);
    }
  }

  function visit(node) {
    if (
      ts.isJsxAttribute(node) &&
      ['className', 'class'].includes(node.name.getText(file)) &&
      node.initializer
    ) {
      if (ts.isJsxExpression(node.initializer)) {
        collect(node.initializer.expression, new Set());
      } else {
        collect(node.initializer, new Set());
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(file);
}

function extract(files) {
  const occurrences = [];
  for (const file of files) {
    const text = file.text;
    const parsed = ts.createSourceFile(
      file.path,
      text,
      ts.ScriptTarget.Latest,
      true,
      file.path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const declarationsForFile = declarations(parsed);
    createCollector(parsed, declarationsForFile, occurrences);
  }
  return occurrences;
}

function validate(occurrences, designSystem, customClasses) {
  const invalid = [];
  for (const occurrence of occurrences) {
    const { token } = occurrence;
    if (customClasses.has(token) || HOOK_CLASSES.has(token) || MARKER_CLASS.test(token)) {
      continue;
    }
    const css = designSystem.candidatesToCss([token]);
    if (!css?.[0]) invalid.push(occurrence);
  }
  return invalid;
}

function selfTest(designSystem) {
  const fixture = `
    const TONES = { bad: 'bg-accent-primary', good: 'text-success' };
    const hookClass = 'print-card';
    export function Fixture({ ready }: { ready: boolean }) {
      const dynamic = ready ? 'bg-success' : TONES.bad;
      return (
        <div className={\`custom-chip group \${dynamic}\`}>
          <span className={ready && 'text-warning'} />
          <span className={hookClass} />
        </div>
      );
    }
  `;
  const occurrences = extract([
    { path: 'fixture.tsx', text: fixture },
  ]);
  const invalid = validate(occurrences, designSystem, new Set(['custom-chip']));
  const tokens = [...new Set(invalid.map((item) => item.token))].sort();
  if (JSON.stringify(tokens) !== JSON.stringify(['bg-accent-primary'])) {
    fail(
      `self-test expected exactly bg-accent-primary to fail but got ${
        tokens.length ? tokens.join(', ') : 'no failures'
      }.`,
    );
  }
  console.log('Style check self-test: unknown utility rejected; valid, custom, marker, and hook classes accepted.');
}

async function loadDesignSystem() {
  const css = readFileSync(join(SOURCE_ROOT, 'index.css'), 'utf8');
  return __unstable__loadDesignSystem(css, {
    base: ROOT,
    loadStylesheet: async (id, base) => {
      let path;
      if (id.startsWith('.') || id.startsWith('/')) {
        path = resolve(base ?? ROOT, id);
      } else if (id === 'tailwindcss') {
        path = require.resolve('tailwindcss/index.css');
      } else {
        path = require.resolve(id);
      }
      return { path, base: dirname(path), content: readFileSync(path, 'utf8') };
    },
  });
}

const designSystem = await loadDesignSystem();
selfTest(designSystem);

const files = sourceFiles(SOURCE_ROOT).map((path) => ({
  path,
  text: readFileSync(path, 'utf8'),
}));
const occurrences = extract(files);
const invalid = validate(occurrences, designSystem, cssClasses());

if (invalid.length > 0) {
  const byToken = new Map();
  for (const item of invalid) {
    const list = byToken.get(item.token) ?? [];
    list.push(`${item.file}:${item.line}`);
    byToken.set(item.token, list);
  }
  console.error('Style check: unknown Tailwind utilities detected (they emit no CSS):');
  for (const [token, locations] of [...byToken].sort(([a], [b]) => a.localeCompare(b))) {
    console.error(`  ${token} — ${[...new Set(locations)].slice(0, 5).join(', ')}${locations.length > 5 ? ` (+${locations.length - 5} more)` : ''}`);
  }
  console.error(
    'Use a design token from src/index.css, add a custom CSS class, or use a documented semantic hook.',
  );
  process.exit(1);
}

console.log(
  `Style check: ${occurrences.length} class tokens across ${files.length} source files; no unknown utilities.`,
);
