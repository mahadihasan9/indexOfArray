export type ScalarKind = 'number' | 'boolean' | 'null' | 'expression';

export interface ScalarNode {
  type: 'scalar';
  kind: ScalarKind;
  text: string;
}

export interface StringNode {
  type: 'string';
  value: string;
  quote: string;
}

export interface ListNode {
  type: 'list';
  bracket: '[]' | '()' | '{}';
  items: ArrayNode[];
}

export interface DictEntry {
  key: ArrayNode;
  value: ArrayNode;
}

export interface DictNode {
  type: 'dict';
  entries: DictEntry[];
}

export type ArrayNode = ScalarNode | StringNode | ListNode | DictNode;

export interface DeclarationInfo {
  name: string;
  typeText?: string;
  node?: ArrayNode;
  declaredShape?: number[];
  declaredDims?: number[];
  start: number;
  end: number;
}
