import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { DeclarationInfo } from './types';

let panel: vscode.WebviewPanel | undefined;

export function showInspector(
  declaration: DeclarationInfo,
  language: string,
  extensionUri: vscode.Uri
): void {
  const payload = {
    name: declaration.name,
    typeText: declaration.typeText,
    language,
    node: declaration.node,
    declaredShape: declaration.declaredShape,
    declaredDims: declaration.declaredDims,
  };

  if (!panel) {
    panel = vscode.window.createWebviewPanel(
      'indexOfArray.inspector',
      'Array Inspector',
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
      }
    );
    panel.onDidDispose(() => {
      panel = undefined;
    });
  }

  panel.title = `Array Inspector — ${declaration.name}`;
  panel.webview.html = buildHtml(extensionUri, payload);
  panel.reveal(vscode.ViewColumn.Beside);
}

function buildHtml(extensionUri: vscode.Uri, payload: unknown): string {
  const templatePath = path.join(
    extensionUri.fsPath,
    'media',
    'inspector.html'
  );
  const template = fs.readFileSync(templatePath, 'utf8');
  const data = JSON.stringify(payload).replace(/</g, '\\u003c');
  return template.replace('__DATA__', () => data);
}
