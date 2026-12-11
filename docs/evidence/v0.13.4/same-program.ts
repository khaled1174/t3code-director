// v0.13.4: proof that formatting changed neither the program nor its comments (docs/PLAN-0.13.4.md, "The proof").
//
//   node --experimental-strip-types docs/evidence/v0.13.4/same-program.ts [--declared FILE,FILE...] [BEFORE_ROOT] [AFTER_ROOT]
//
// BEFORE_ROOT defaults to the untouched 0.13.3 tree, AFTER_ROOT to the package this script is in. --declared names the files that
// were changed by hand on purpose (the tests that read source text, docs/DESIGN-0.13.4.md): for each, every printed line of code and
// every comment that is not in both is shown, and the file must differ (a declared file that is the same is an error too). For every `.ts` file under
// src/, tests/ and examples/ of either tree (the two sets of names must be the same), it
//   1. parses the file before and after with the TypeScript compiler API, prints each with
//      ts.createPrinter({ removeComments: true }) and requires the two printed texts to be identical;
//   2. collects every comment of the file in order with the TypeScript scanner (run over the trivia between the parser's tokens,
//      so a `//` inside a string, a template or a regular expression is never taken for a comment), collapses the whitespace
//      inside each comment, and requires the two sequences to be identical.
// One line per file, then the counts. Exit code 0 only when every file passes both.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = dirname(fileURLToPath(import.meta.url));
const pkg = resolve(here, '..', '..', '..');
const ts = createRequire(join(pkg, 'package.json'))('typescript');

const args = process.argv.slice(2);
const declaredAt = args.indexOf('--declared');
const declared = declaredAt >= 0 ? args.splice(declaredAt, 2)[1].split(',').filter(Boolean) : [];
const before = resolve(args[0] ?? '/home/claude/work/pkg-repo069/project-director');
const after = resolve(args[1] ?? pkg);
const DIRS = ['src', 'tests', 'examples'];

function tsFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name.endsWith('.ts')) out.push(relative(root, p));
    }
  };
  for (const d of DIRS) walk(join(root, d));
  return out.sort();
}

function parse(name: string, text: string) {
  return ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

/**
 * The printer copies some things from the source text rather than from the program: where the source had line breaks (it keeps the
 * lines of object literals, arrays and blocks as they were written), how a literal was spelled, and trailing commas. Before printing,
 * each tree is cut from its source text, so the printed text is decided by the program alone; what this sets aside is counted:
 *   - positions: every node and list is given the position of a node made by the compiler (-1), so no line break is copied;
 *     `multiLine` (whether an object, array or block had a line break inside) is set to true everywhere;
 *   - a trailing comma at the end of a list (`[a, b,]`, `f(a,)`): no meaning in JavaScript; Prettier's `trailingComma: "none"`
 *     removes those the code base had; set to none everywhere (a hole `[a, ,]` is an omitted element, a node, and is still compared);
 *   - the spelling of a string or numeric literal (quote character, escaped quotes; `1.50` for `1.5`): printed from its value, string
 *     literals in single quotes; each literal whose spelling changed is listed with both spellings, and its value is compared.
 * Template literals keep their raw text, and regular expressions their text: both are printed as written and compared as written.
 */
/**
 * Parentheses that do not change the tree. Prettier adds some (`x => (a ? b : c)`, `...(await f())`, `return (a = b)`) and takes
 * away others (`a ? b : (c && d)`); a pair of parentheses is a node of its own in the tree the parser builds, so every pair is taken
 * out here and the tree is rebuilt with the compiler's own factory, which puts back exactly the parentheses its structure needs
 * (the rules the compiler itself relies on when it prints a tree it made). Two trees that differ in structure still print
 * differently; two that differ only in parentheses that the structure does not need print the same. Counted: the pairs in each file.
 */
function withoutParentheses(sf: any): { sf: any; pairs: number } {
  let pairs = 0;
  const result = ts.transform(sf, [
    (context: any) => {
      const visit = (n: any): any => {
        const v = ts.visitEachChild(n, visit, context);
        if (v.kind === ts.SyntaxKind.ParenthesizedExpression || v.kind === ts.SyntaxKind.ParenthesizedType) {
          pairs++;
          return v.kind === ts.SyntaxKind.ParenthesizedExpression ? v.expression : v.type;
        }
        return v;
      };
      return (root: any) => ts.visitNode(root, visit);
    }
  ]);
  return { sf: result.transformed[0], pairs };
}

function setAsideLayout(sf: any) {
  const seen = { trailingCommas: 0, literals: [] as { raw: string; value: string }[] };
  const visit = (n: any) => {
    if (
      n.kind === ts.SyntaxKind.StringLiteral ||
      n.kind === ts.SyntaxKind.NumericLiteral ||
      n.kind === ts.SyntaxKind.BigIntLiteral
    ) {
      seen.literals.push({ raw: sf.text.slice(ts.getTokenPosOfNode(n, sf), n.end), value: n.text });
      if (n.kind === ts.SyntaxKind.StringLiteral) n.singleQuote = true;
    }
    ts.forEachChild(n, visit, (list: any) => {
      if (list.hasTrailingComma) {
        seen.trailingCommas++;
        list.hasTrailingComma = false;
      }
      for (const c of list) visit(c);
      list.pos = -1;
      list.end = -1;
    });
    if ('multiLine' in n) n.multiLine = true;
    if (n !== sf) {
      n.pos = -1;
      n.end = -1;
    }
  };
  visit(sf);
  return seen;
}

/** The program without its comments, as the compiler prints it. */
function printed(sf: any): string {
  return ts.createPrinter({ removeComments: true, newLine: ts.NewLineKind.LineFeed }).printFile(sf);
}

/** Every comment of the file in source order, each with its inner whitespace collapsed. */
function comments(sf: any): string[] {
  const text: string = sf.text;
  const leaves: any[] = [];
  const isJSDoc = (k: number) => k >= ts.SyntaxKind.FirstJSDocNode && k <= ts.SyntaxKind.LastJSDocNode;
  const walk = (n: any) => {
    const kids = n.getChildren(sf).filter((c: any) => !isJSDoc(c.kind));
    if (kids.length === 0) leaves.push(n);
    else for (const c of kids) walk(c);
  };
  walk(sf);
  leaves.sort((a, b) => a.pos - b.pos);
  // The parser's tokens must tile the file: every character is either a token or the trivia before one.
  let at = 0;
  for (const leaf of leaves) {
    if (leaf.pos !== at)
      throw new Error(`${sf.fileName}: tokens do not tile the file at ${at} (next token at ${leaf.pos})`);
    at = leaf.end;
  }
  if (at !== text.length) throw new Error(`${sf.fileName}: tokens end at ${at}, the file at ${text.length}`);
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard);
  const found: string[] = [];
  for (const leaf of leaves) {
    const start = leaf.kind === ts.SyntaxKind.EndOfFileToken ? leaf.end : leaf.getStart(sf, false);
    if (start === leaf.pos) continue;
    scanner.setText(text, leaf.pos, start - leaf.pos);
    for (let k = scanner.scan(); k !== ts.SyntaxKind.EndOfFileToken; k = scanner.scan()) {
      if (k === ts.SyntaxKind.SingleLineCommentTrivia || k === ts.SyntaxKind.MultiLineCommentTrivia) {
        found.push(scanner.getTokenText().replace(/\s+/g, ' ').trim());
      } else if (
        k !== ts.SyntaxKind.WhitespaceTrivia &&
        k !== ts.SyntaxKind.NewLineTrivia &&
        k !== ts.SyntaxKind.ShebangTrivia
      ) {
        throw new Error(`${sf.fileName}: unexpected ${ts.SyntaxKind[k]} in trivia at ${scanner.getTokenStart()}`);
      }
    }
  }
  return found;
}

/** Where two texts first differ, as a line of each. */
function firstDifference(a: string, b: string): string {
  const la = a.split('\n'),
    lb = b.split('\n');
  for (let i = 0; i < Math.max(la.length, lb.length); i++) {
    if (la[i] !== lb[i])
      return `printed line ${i + 1}:\n    before: ${JSON.stringify(la[i]?.slice(0, 300))}\n    after:  ${JSON.stringify(lb[i]?.slice(0, 300))}`;
  }
  return '(no line differs)';
}

/** What is in one list and not in the other, counted (a line or a comment that moved stays out of both). */
function apart(a: string[], b: string[]): { gone: string[]; added: string[] } {
  const count = new Map<string, number>();
  for (const x of a) count.set(x, (count.get(x) ?? 0) + 1);
  const added: string[] = [];
  for (const x of b) {
    const n = count.get(x) ?? 0;
    if (n > 0) count.set(x, n - 1);
    else added.push(x);
  }
  const gone = [...count].flatMap(([x, n]) => Array(n).fill(x));
  return { gone, added };
}

const names = tsFiles(after);
for (const d of declared)
  if (!names.includes(d)) {
    console.log(`FAIL ${d}: declared, and not a file of the tree`);
    process.exitCode = 1;
  }
const namesBefore = tsFiles(before);
let failed = 0;
const onlyBefore = namesBefore.filter(n => !names.includes(n));
const onlyAfter = names.filter(n => !namesBefore.includes(n));
for (const n of onlyBefore) {
  console.log(`FAIL ${n}: only before (removed or renamed)`);
  failed++;
}
for (const n of onlyAfter) {
  console.log(`FAIL ${n}: only after (added or renamed)`);
  failed++;
}

let bytesSame = 0,
  reformatted = 0,
  commentTotal = 0,
  declaredDifferent = 0;
const totals = { trailingBefore: 0, trailingAfter: 0, respelled: 0, parensBefore: 0, parensAfter: 0 };
for (const name of names.filter(n => namesBefore.includes(n))) {
  const a = readFileSync(join(before, name), 'utf8'),
    b = readFileSync(join(after, name), 'utf8');
  const sa = parse(name, a),
    sb = parse(name, b);
  const problems: string[] = [];
  for (const [which, sf] of [
    ['before', sa],
    ['after', sb]
  ] as const) {
    if (sf.parseDiagnostics?.length) problems.push(`${which} does not parse: ${sf.parseDiagnostics[0].messageText}`);
  }
  const ca = comments(sa),
    cb = comments(sb);
  const comm = ca.length === cb.length && ca.every((c, i) => c === cb[i]);
  if (!comm) {
    let i = 0;
    while (i < Math.min(ca.length, cb.length) && ca[i] === cb[i]) i++;
    problems.push(
      `comments differ at comment ${i + 1} of ${ca.length} before / ${cb.length} after:\n    before: ${JSON.stringify(ca[i]?.slice(0, 300))}\n    after:  ${JSON.stringify(cb[i]?.slice(0, 300))}`
    );
  }
  const qa = withoutParentheses(sa),
    qb = withoutParentheses(sb);
  const la = setAsideLayout(qa.sf),
    lb = setAsideLayout(qb.sf);
  const pa = printed(qa.sf),
    pb = printed(qb.sf);
  const code = pa === pb;
  if (!code) problems.push(`code differs at ${firstDifference(pa, pb)}`);
  const respelled: string[] = [];
  if (la.literals.length !== lb.literals.length) {
    problems.push(`string literals: ${la.literals.length} before, ${lb.literals.length} after`);
    // Paired by value, for the list of respellings only (a declared file); a value in one tree only is listed as such above.
    const spellings = new Map<string, string[]>();
    for (const y of lb.literals) spellings.set(y.value, [...(spellings.get(y.value) ?? []), y.raw]);
    for (const x of la.literals) {
      const raw = spellings.get(x.value)?.shift();
      if (raw !== undefined && raw !== x.raw) respelled.push(`${x.raw}  ->  ${raw}`);
    }
  } else
    la.literals.forEach((x, i) => {
      const y = lb.literals[i];
      if (x.value !== y.value)
        problems.push(
          `string literal ${i + 1} has another value: ${JSON.stringify(x.value)} / ${JSON.stringify(y.value)}`
        );
      else if (x.raw !== y.raw) respelled.push(`${x.raw}  ->  ${y.raw}`);
    });
  const notes: string[] = [];
  if (la.trailingCommas !== lb.trailingCommas)
    notes.push(`trailing commas ${la.trailingCommas} -> ${lb.trailingCommas}`);
  if (qa.pairs !== qb.pairs) notes.push(`parentheses ${qa.pairs} -> ${qb.pairs} pairs`);
  totals.parensBefore += qa.pairs;
  totals.parensAfter += qb.pairs;
  if (respelled.length) notes.push(`${respelled.length} string literal(s) respelled, same value`);
  totals.trailingBefore += la.trailingCommas;
  totals.trailingAfter += lb.trailingCommas;
  totals.respelled += respelled.length;
  commentTotal += ca.length;
  if (a === b) bytesSame++;
  else reformatted++;
  const isDeclared = declared.includes(name);
  if (isDeclared && !problems.length) problems.push('declared as changed by hand, and the same');
  // A declared file may differ in its code and its comments, and in nothing else: it must still parse, keep its literals, and differ.
  const onlyCodeOrComments = problems.every(p => /^(code differs|comments differ|string literal)/.test(p));
  const status = !problems.length ? 'OK  ' : isDeclared && onlyCodeOrComments && (!code || !comm) ? 'DECL' : 'FAIL';
  if (status === 'FAIL') failed++;
  if (status === 'DECL') declaredDifferent++;
  console.log(
    `${status} ${name}: code ${code ? 'identical' : 'DIFFERENT'} (${pa.length} printed characters), comments ${comm ? 'identical' : 'DIFFERENT'} (${ca.length}${ca.length !== cb.length ? ' -> ' + cb.length : ''})${a === b ? ', file unchanged' : ''}${notes.length ? '; ' + notes.join('; ') : ''}${status === 'DECL' ? '; declared as changed by hand' : ''}`
  );
  if (status === 'DECL') {
    const lines = apart(pa.split('\n'), pb.split('\n')),
      notesApart = apart(ca, cb);
    for (const l of lines.gone) console.log(`  code only before: ${l.trim()}`);
    for (const l of lines.added) console.log(`  code only after:  ${l.trim()}`);
    for (const c of notesApart.gone) console.log(`  comment only before: ${c}`);
    for (const c of notesApart.added) console.log(`  comment only after:  ${c}`);
    const values = apart(
      la.literals.map(x => x.value),
      lb.literals.map(x => x.value)
    );
    for (const v of values.gone) console.log(`  string literal only before: ${JSON.stringify(v)}`);
    for (const v of values.added) console.log(`  string literal only after:  ${JSON.stringify(v)}`);
  } else for (const p of problems) console.log(`  ${p}`);
  for (const r of respelled) console.log(`  respelled: ${r}`);
}
console.log(
  `files: ${names.length} (${reformatted} reformatted, ${bytesSame} unchanged); comments compared: ${commentTotal}; trailing commas ${totals.trailingBefore} before, ${totals.trailingAfter} after; pairs of parentheses ${totals.parensBefore} before, ${totals.parensAfter} after; string literals respelled with the same value: ${totals.respelled}; declared and different: ${declaredDifferent}; failing files: ${failed}`
);
console.log(
  failed || process.exitCode
    ? 'RESULT: DIFFERENT'
    : declaredDifferent
      ? `RESULT: the same program and the same comments in every file but the ${declaredDifferent} declared, whose differences are listed above`
      : 'RESULT: the same program and the same comments in every file'
);
process.exit(failed || process.exitCode ? 1 : 0);
