/**
 * @file Checks of the sources, run by the tests of every Nova package: what a type promises and nothing applies, and the
 * theme variables that no theme has.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import ts from 'typescript';

const REPOSITORY = path.resolve(__dirname, '../../../..');
const THEME = path.resolve(__dirname, '../styles/variables.css');

/** A member of a type, and what the sources do with it. */
export type Member = {
  /** The type and the path in it, such as `BalanceDisplayCustomization.config.successDuration`. */
  name: string;
  /** Whether it may be left out. */
  isOptional: boolean;
  /** Whether it is an object with members of its own. */
  isGroup: boolean;
  /** Whether a source reads it. */
  isRead: boolean;
  /** Whether a source hands it on without naming it, in `{...props}`. */
  isHandedOn: boolean;
  /** Whether a source names it where the type is lost: `labels.back` of a `Record<string, string>`, or the text `'back'`. */
  isNamed: boolean;
  /** Whether a source gives it a value, as a part gives its props to the component that replaces it. */
  isGiven: boolean;
};

/** The files of a folder whose names match, without what serves the tests. */
function filesOf(dir: string, name: RegExp): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const file = path.join(dir, entry);
    if (statSync(file).isDirectory()) return entry === 'testing' ? [] : filesOf(file, name);
    return name.test(entry) && !entry.includes('.test.') ? [file] : [];
  });
}

const sourceFiles = (dir: string) => filesOf(dir, /\.tsx?$/);

const programs = new Map<string, ts.Program>();

function programOf(src: string): ts.Program {
  const known = programs.get(src);
  if (known) return known;
  const { config } = ts.readConfigFile(path.join(REPOSITORY, 'tsconfig.json'), ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent(config, ts.sys, REPOSITORY);
  const program = ts.createProgram(sourceFiles(src), { ...options, noEmit: true });
  programs.set(src, program);
  return program;
}

const nameOf = (node: ts.Node) => node.getText().replace(/^['"]|['"]$/g, '');
const partsOf = (type: ts.Type) => (type.isUnion() ? type.types : [type]);

/** The members a type declares itself, with those of the object types inside it. */
function declaredMembers(node: ts.Node | undefined, at: string): [ts.Declaration, string][] {
  if (!node) return [];
  if (ts.isInterfaceDeclaration(node) || ts.isTypeLiteralNode(node)) {
    return node.members.flatMap((member): [ts.Declaration, string][] => {
      if (!member.name) return [];
      const name = `${at}.${nameOf(member.name)}`;
      return [[member, name], ...(ts.isPropertySignature(member) ? declaredMembers(member.type, name) : [])];
    });
  }
  if (ts.isIntersectionTypeNode(node) || ts.isUnionTypeNode(node)) {
    return node.types.flatMap((part) => declaredMembers(part, at));
  }
  if (ts.isParenthesizedTypeNode(node)) return declaredMembers(node.type, at);
  if (ts.isTypeReferenceNode(node) && /^(Partial|Readonly|Required)$/.test(node.typeName.getText())) {
    return (node.typeArguments ?? []).flatMap((part) => declaredMembers(part, at));
  }
  return [];
}

/**
 * The members of the types whose names match, each with what the sources of the package do with it. The type checker leads
 * every use to its declaration, so a member does not count as read because another type has one of the same name.
 *
 * @param src - The `src` folder of a package.
 * @param typeName - Which types to look at.
 * @returns The members, in the order of the files.
 */
export function membersOf(src: string, typeName: RegExp): Member[] {
  const program = programOf(src);
  const checker = program.getTypeChecker();
  const read = new Set<ts.Declaration>();
  const handedOn = new Set<ts.Declaration>();
  const given = new Set<ts.Declaration>();
  const named = new Set<string>();
  const members: [ts.Declaration, string][] = [];

  const mark = (uses: Set<ts.Declaration>, symbol: ts.Symbol | undefined) =>
    symbol?.declarations?.forEach((declaration) => uses.add(declaration));
  const markIn = (uses: Set<ts.Declaration>, type: ts.Type | undefined, name: string) => {
    if (!type) return;
    const known = checker.getNonNullableType(type);
    [known, ...partsOf(known)].forEach((part) => mark(uses, checker.getPropertyOfType(part, name)));
  };
  const markHandedOn = (type: ts.Type) =>
    partsOf(checker.getNonNullableType(type)).forEach((part) =>
      checker.getPropertiesOfType(part).forEach((property) => mark(handedOn, property)),
    );

  const visit = (node: ts.Node) => {
    if ((ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)) && typeName.test(node.name.text)) {
      members.push(...declaredMembers(ts.isInterfaceDeclaration(node) ? node : node.type, node.name.text));
    }
    if (ts.isPropertyAccessExpression(node)) {
      const symbol = checker.getSymbolAtLocation(node.name);
      if (symbol) mark(read, symbol);
      else named.add(node.name.text);
    }
    if (ts.isStringLiteral(node) && !ts.isLiteralTypeNode(node.parent)) named.add(node.text);
    if (ts.isElementAccessExpression(node)) {
      const type = checker.getNonNullableType(checker.getTypeAtLocation(node.expression));
      const keys = partsOf(checker.getTypeAtLocation(node.argumentExpression)).filter((key) => key.isStringLiteral());
      // `labels[key]` with a key that may be any of them says nothing of a single one
      if (keys.length < checker.getPropertiesOfType(type).length) keys.forEach((key) => markIn(read, type, key.value));
    }
    if (ts.isObjectBindingPattern(node)) {
      const type = checker.getTypeAtLocation(node);
      if (node.elements.some((element) => element.dotDotDotToken)) markHandedOn(type);
      node.elements.forEach((element) => markIn(read, type, nameOf(element.propertyName ?? element.name)));
    }
    if (ts.isSpreadAssignment(node) || ts.isJsxSpreadAttribute(node)) {
      markHandedOn(checker.getTypeAtLocation(node.expression));
    }
    if (ts.isJsxAttribute(node)) {
      const name = nameOf(node.name);
      markIn(given, checker.getContextualType(node.parent), name);
      // `Custom ?? Default` is a component of two types, each with props of its own
      partsOf(checker.getTypeAtLocation(node.parent.parent.tagName)).forEach((component) =>
        [...component.getCallSignatures(), ...component.getConstructSignatures()].forEach((signature) => {
          const props = signature.getParameters()[0];
          if (props) markIn(given, checker.getTypeOfSymbolAtLocation(props, node), name);
        }),
      );
    }
    if (ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) {
      if (ts.isObjectLiteralExpression(node.parent)) {
        markIn(given, checker.getContextualType(node.parent), nameOf(node.name));
      }
    }
    ts.forEachChild(node, visit);
  };
  sourceFiles(src).forEach((file) => {
    const source = program.getSourceFile(file);
    if (source) visit(source);
  });

  return members.map(([declaration, name]) => ({
    name,
    isOptional:
      (ts.isPropertySignature(declaration) || ts.isMethodSignature(declaration)) && !!declaration.questionToken,
    isGroup: members.some(([, other]) => other.startsWith(`${name}.`)),
    isRead: read.has(declaration),
    isHandedOn: handedOn.has(declaration),
    isNamed: named.has(name.split('.').at(-1) ?? name),
    isGiven: given.has(declaration),
  }));
}

/**
 * The names of the members, without those that lie in another one of the list and without the exceptions.
 *
 * @param members - Members that break a rule.
 * @param exceptions - The start of each name that may.
 * @returns The names, and every exception that nothing needs any more.
 */
export function namesOf(members: Member[], exceptions: string[] = []): string[] {
  const names = members.map(({ name }) => name);
  const starts = (name: string, start: string) => name === start || name.startsWith(`${start}.`);
  return [
    ...names.filter(
      (name) =>
        !names.some((other) => other !== name && starts(name, other)) &&
        !exceptions.some((exception) => starts(name, exception)),
    ),
    ...exceptions
      .filter((exception) => !names.some((name) => starts(name, exception)))
      .map((exception) => `${exception} is no exception any more`),
  ];
}

const readsIn = (text: string) => [...text.matchAll(/var\(\s*(--tuwa-[a-z0-9-]+)\s*\)/g)].map(([, name]) => name);
const setIn = (css: string) => css.match(/--tuwa-[a-z0-9-]+(?=\s*:)/g) ?? [];

/**
 * The `--tuwa-*` variables that a package reads without a fallback and that neither the light theme nor the package sets: a
 * color of theirs is no color. The dark theme only changes what the light one has.
 *
 * @param src - The `src` folder of a package.
 * @returns The variables, each with the file that reads it.
 */
export function unknownThemeVariables(src: string): string[] {
  const light = /^:root \{$(.*?)^\}$/ms.exec(readFileSync(THEME, 'utf8'));
  if (!light) throw new Error(`No light theme in ${THEME}`);
  const set = new Set(setIn(light[1]));
  const reads: [string, string][] = [];

  filesOf(src, /\.css$/).forEach((file) => {
    const css = readFileSync(file, 'utf8').replace(/\/\*.*?\*\//gs, '');
    if (file !== THEME) setIn(css).forEach((name) => set.add(name));
    readsIn(css).forEach((name) => reads.push([name, path.relative(src, file)]));
  });

  const visit = (node: ts.Node, file: string) => {
    // Texts only: a comment may name a variable that is only an example
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) {
      if (ts.isPropertyAssignment(node.parent) && node.parent.name === node) set.add(node.text);
      readsIn(node.text).forEach((name) => reads.push([name, file]));
    }
    ts.forEachChild(node, (child) => visit(child, file));
  };
  sourceFiles(src).forEach((file) => {
    const source = programOf(src).getSourceFile(file);
    if (source) visit(source, path.relative(src, file));
  });
  return [...new Set(reads.filter(([name]) => !set.has(name)).map(([name, file]) => `${name} in ${file}`))];
}
