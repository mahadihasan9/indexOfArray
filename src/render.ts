import * as vscode from 'vscode';
import {
  ArrayNode,
  DeclarationInfo,
  DictNode,
  ListNode,
  StringNode,
} from './types';

export function renderHover(
  decl: DeclarationInfo,
  inspectorArg?: number
): vscode.MarkdownString {
  const md = new vscode.MarkdownString();
  md.supportThemeIcons = true;
  md.isTrusted = { enabledCommands: ['indexOfArray.openInspector'] };

  const node = decl.node;
  const typeBadge = decl.typeText
    ? `  \`${escapeInline(decl.typeText)}\``
    : '';
  md.appendMarkdown(
    `$(symbol-array) **${escapeInline(
      decl.name
    )}**${typeBadge}  ·  ${inspectorLink(inspectorArg)}\n\n`
  );

  if (!node) {
    const shape = decl.declaredShape;
    if (shape && shape.length > 0) {
      md.appendMarkdown(
        `$(symbol-ruler) **${dimensionLabel(shape.length)}** · declared shape \`${shape.join(
          ' × '
        )}\`\n\n`
      );
      md.appendMarkdown(
        '_Values are assigned at runtime, so only the declared shape is available._\n'
      );
    } else {
      md.appendMarkdown('_No array literal initializer found._\n');
    }
    return md;
  }

  const shape = shapeOf(node);

  if (node.type === 'string') {
    const count = Array.from(node.value).length;
    md.appendMarkdown(
      `$(symbol-string) **String** · ${count} character${
        count === 1 ? '' : 's'
      }\n\n`
    );
    md.appendMarkdown(renderString(node));
    return md;
  }

  if (node.type === 'dict') {
    md.appendMarkdown(
      `$(symbol-object) **Dictionary** · ${node.entries.length} entr${
        node.entries.length === 1 ? 'y' : 'ies'
      }\n\n`
    );
    md.appendMarkdown(renderDict(node));
    return md;
  }

  if (!shape || shape.length === 0) {
    return md;
  }

  const total = shape.reduce((a, b) => a * b, 1);
  md.appendMarkdown(
    `$(symbol-ruler) **${dimensionLabel(shape.length)}** · shape \`${shape.join(
      ' × '
    )}\` · **${total}** element${total === 1 ? '' : 's'}\n\n`
  );

  if (shape.length === 1) {
    md.appendMarkdown(render1D(node as ListNode));
  } else if (shape.length === 2) {
    md.appendMarkdown(render2D(node as ListNode, shape));
  } else {
    md.appendMarkdown(render3D(node as ListNode, shape));
  }

  return md;
}

export function shapeOf(node: ArrayNode): number[] | undefined {
  if (node.type === 'string') {
    return [Array.from(node.value).length];
  }
  if (node.type === 'dict') {
    return [node.entries.length];
  }
  if (node.type === 'scalar') {
    return undefined;
  }
  const length = node.items.length;
  if (length === 0) {
    return [0];
  }
  const childShapes: (number[] | undefined)[] = node.items.map(shapeOf);
  const first = childShapes[0];
  if (!first) {
    return [length];
  }
  for (const child of childShapes) {
    if (!child || child.length !== first.length) {
      return [length];
    }
    for (let i = 0; i < child.length; i++) {
      if (child[i] !== first[i]) {
        return [length];
      }
    }
  }
  return [length, ...first];
}

function inspectorLink(inspectorArg?: number): string {
  // Command URI query is parsed as JSON, so a bare number becomes a number arg.
  const suffix =
    typeof inspectorArg === 'number' ? `?${inspectorArg}` : '';
  return `[$(arrow-right) more](command:indexOfArray.openInspector${suffix})`;
}

function render1D(node: ListNode): string {
  if (node.items.length === 0) {
    return '_Empty array._\n';
  }
  const lines = ['| Index | Value |', '|:-----:|------:|'];
  node.items.forEach((item, index) => {
    lines.push(`| \`[${index}]\` | ${escapeCell(valueText(item))} |`);
  });
  return lines.join('\n') + '\n';
}

function render2D(node: ListNode, shape: number[]): string {
  const rows = shape[0];
  const columns = shape[1];
  if (rows === 0) {
    return '_Empty array._\n';
  }

  const lines: string[] = [];
  let header = '| `i` \\ `j` |';
  for (let column = 0; column < columns; column++) {
    header += ` \`[${column}]\` |`;
  }
  lines.push(header);
  lines.push('|' + '---|'.repeat(columns + 1));

  for (let row = 0; row < rows; row++) {
    const rowNode = node.items[row];
    let line = `| **\`[${row}]\`** |`;
    for (let column = 0; column < columns; column++) {
      let cell = '';
      if (rowNode && rowNode.type === 'list' && column < rowNode.items.length) {
        cell = valueText(rowNode.items[column]);
      }
      line += ` ${escapeCell(cell)} |`;
    }
    lines.push(line);
  }

  return lines.join('\n') + '\n';
}

function render3D(node: ListNode, shape: number[]): string {
  const layers = shape[0];
  const rows = shape[1];
  const columns = shape[2];
  if (layers === 0) {
    return '_Empty array._\n';
  }

  const parts: string[] = [];
  for (let layer = 0; layer < layers; layer++) {
    const layerNode = node.items[layer];
    const lines: string[] = [];
    let header = `| \`[${layer}]\` |`;
    for (let column = 0; column < columns; column++) {
      header += ` \`[${column}]\` |`;
    }
    lines.push(header);
    lines.push('|' + '---|'.repeat(columns + 1));

    if (layerNode && layerNode.type === 'list') {
      for (let row = 0; row < rows; row++) {
        const rowNode = layerNode.items[row];
        let line = `| **\`[${row}]\`** |`;
        for (let column = 0; column < columns; column++) {
          let cell = '';
          if (
            rowNode &&
            rowNode.type === 'list' &&
            column < rowNode.items.length
          ) {
            cell = valueText(rowNode.items[column]);
          }
          line += ` ${escapeCell(cell)} |`;
        }
        lines.push(line);
      }
    }

    parts.push(`**Layer \`[${layer}]\`**\n\n` + lines.join('\n'));
  }

  return parts.join('\n\n') + '\n';
}

function renderString(node: StringNode): string {
  const characters = Array.from(node.value);
  if (characters.length === 0) {
    return '_Empty string._\n';
  }
  const cells = characters.map(
    (character, index) => `[${index}] = ${quoteCharacter(character)}`
  );
  return codeBlock(packCells(cells));
}

function renderDict(node: DictNode): string {
  if (node.entries.length === 0) {
    return '_Empty dictionary._\n';
  }
  const lines = ['| Key | Value |', '|---|---|'];
  for (const entry of node.entries) {
    lines.push(
      `| ${escapeCell(valueText(entry.key))} | ${escapeCell(
        valueText(entry.value)
      )} |`
    );
  }
  return lines.join('\n') + '\n';
}

function valueText(node: ArrayNode): string {
  switch (node.type) {
    case 'scalar':
      return node.text;
    case 'string':
      return quoteValue(node.value, node.quote);
    case 'list':
      return `${node.bracket[0]}${node.items
        .map(valueText)
        .join(', ')}${node.bracket[1]}`;
    case 'dict':
      return `{${node.entries
        .map((entry) => `${valueText(entry.key)}: ${valueText(entry.value)}`)
        .join(', ')}}`;
  }
}

function quoteValue(value: string, quote: string): string {
  const chosenQuote = quote || '"';
  let text = value;
  const limit = 40;
  if (text.length > limit) {
    text = text.slice(0, limit) + '…';
  }
  text = text
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t')
    .split(chosenQuote)
    .join('\\' + chosenQuote);
  return chosenQuote + text + chosenQuote;
}

function quoteCharacter(character: string): string {
  const escapes: Record<string, string> = {
    '\n': '\\n',
    '\t': '\\t',
    '\r': '\\r',
    '\\': '\\\\',
    "'": "\\'",
  };
  return `'${escapes[character] ?? character}'`;
}

function packCells(cells: string[], maxWidth = 96): string {
  let maxLength = 0;
  for (const cell of cells) {
    maxLength = Math.max(maxLength, cell.length);
  }
  const columnWidth = Math.min(maxLength, 32);

  const lines: string[] = [];
  let line = '';
  for (const cell of cells) {
    const padded =
      cell.length >= columnWidth
        ? cell
        : cell + ' '.repeat(columnWidth - cell.length);
    if (line && line.length + 3 + padded.length > maxWidth) {
      lines.push(line.replace(/\s+$/, ''));
      line = padded;
    } else {
      line = line ? line + '   ' + padded : padded;
    }
  }
  if (line) {
    lines.push(line.replace(/\s+$/, ''));
  }
  return lines.join('\n');
}

function codeBlock(content: string): string {
  let fence = '```';
  while (content.includes(fence)) {
    fence += '`';
  }
  return `${fence}text\n${content}\n${fence}\n`;
}

function dimensionLabel(dimensions: number): string {
  if (dimensions === 1) {
    return '1D';
  }
  if (dimensions === 2) {
    return '2D';
  }
  if (dimensions === 3) {
    return '3D';
  }
  return `${dimensions}D`;
}

function escapeInline(text: string): string {
  return text.replace(/`/g, "'");
}

function escapeCell(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ')
    .replace(/`/g, "'")
    .replace(/\*/g, '\\*')
    .replace(/_/g, '\\_')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
