import * as vscode from 'vscode';
import { showInspector } from './inspector';
import { findDeclaration } from './parser';
import { renderHover } from './render';
import { DeclarationInfo } from './types';

interface CachedHover {
  declaration: DeclarationInfo;
  language: string;
}

const HOVER_CACHE_LIMIT = 50;

export function activate(context: vscode.ExtensionContext): void {
  const selector: vscode.DocumentSelector = ['c', 'cpp', 'python'];

  // Hover command links carry a small id instead of a long JSON payload.
  // This lets "more" open the exact variable that was hovered, even when the
  // text cursor is somewhere else.
  const hoverCache = new Map<number, CachedHover>();
  let nextHoverId = 1;

  function rememberHover(
    declaration: DeclarationInfo,
    language: string
  ): number {
    const id = nextHoverId++;
    hoverCache.set(id, { declaration, language });
    while (hoverCache.size > HOVER_CACHE_LIMIT) {
      const oldest = hoverCache.keys().next().value;
      if (oldest === undefined) {
        break;
      }
      hoverCache.delete(oldest);
    }
    return id;
  }

  const hoverProvider = vscode.languages.registerHoverProvider(selector, {
    provideHover(
      document: vscode.TextDocument,
      position: vscode.Position
    ): vscode.Hover | undefined {
      const range = document.getWordRangeAtPosition(position);
      if (!range) {
        return undefined;
      }

      const word = document.getText(range);
      if (!word) {
        return undefined;
      }

      const source = document.getText();
      const offset = document.offsetAt(position);
      const declaration = findDeclaration(
        source,
        word,
        document.languageId,
        offset
      );
      if (!declaration) {
        return undefined;
      }

      const id = rememberHover(declaration, document.languageId);
      return new vscode.Hover(renderHover(declaration, id), range);
    },
  });

  const openInspector = vscode.commands.registerCommand(
    'indexOfArray.openInspector',
    (arg?: unknown) => {
      // Invoked from the hover's "more" link: use the cached declaration.
      if (typeof arg === 'number') {
        const cached = hoverCache.get(arg);
        if (cached) {
          showInspector(
            cached.declaration,
            cached.language,
            context.extensionUri
          );
          return;
        }
      }

      // Invoked from the keybinding, context menu or Command Palette:
      // fall back to the variable under the text cursor.
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showInformationMessage(
          'Open a C, C++ or Python file first.'
        );
        return;
      }

      const position = editor.selection.active;
      const range = editor.document.getWordRangeAtPosition(position);
      if (!range) {
        vscode.window.showInformationMessage(
          'Place the cursor on an array variable name.'
        );
        return;
      }

      const word = editor.document.getText(range);
      const declaration = findDeclaration(
        editor.document.getText(),
        word,
        editor.document.languageId,
        editor.document.offsetAt(position)
      );

      if (!declaration) {
        vscode.window.showInformationMessage(
          'No array literal initializer found under the cursor.'
        );
        return;
      }

      showInspector(
        declaration,
        editor.document.languageId,
        context.extensionUri
      );
    }
  );

  context.subscriptions.push(hoverProvider, openInspector);
}

export function deactivate(): void {
  // nothing to clean up
}
