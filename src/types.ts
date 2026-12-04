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
  /** Parsed literal value, if the declaration is initialised with a literal. */
  node?: ArrayNode;
  /** Shape derived from declared array dimensions when there is no literal. */
  declaredShape?: number[];
  /** Declared dimensions from brackets, may contain NaN for non-literal sizes. */
  declaredDims?: number[];
  start: number;
  end: number;
}
