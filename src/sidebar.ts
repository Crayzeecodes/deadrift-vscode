import * as vscode from 'vscode';
import { DeadSymbol } from './scanner';

export class DeadriftSidebarProvider
    implements vscode.TreeDataProvider<SymbolItem>
{
    private _onDidChangeTreeData =
        new vscode.EventEmitter<SymbolItem | undefined | null | void>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    private results: DeadSymbol[] = [];

    constructor(private readonly _extensionUri: vscode.Uri) {}

    setResults(results: DeadSymbol[]) {
        this.results = results;
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: SymbolItem): vscode.TreeItem {
        return element;
    }

    getChildren(element?: SymbolItem): SymbolItem[] {
        if (element) return [];

        if (this.results.length === 0) {
            return [new SymbolItem(
                'No dead code found',
                0, '', 0, [],
                vscode.TreeItemCollapsibleState.None
            )];
        }

        return this.results
            .sort((a, b) => b.score - a.score)
            .map(sym => new SymbolItem(
                sym.name,
                sym.score,
                sym.file,
                sym.line,
                sym.callers,
                vscode.TreeItemCollapsibleState.None
            ));
    }
}

class SymbolItem extends vscode.TreeItem {
    constructor(
        public readonly label: string,
        public readonly score: number,
        public readonly file: string,
        public readonly line: number,
        public readonly callers: string[],
        public readonly collapsibleState: vscode.TreeItemCollapsibleState
    ) {
        super(label, collapsibleState);

        if (score === 0) {
            this.description = '';
            this.iconPath = new vscode.ThemeIcon('check');
            return;
        }

        this.description = `${score}% dead`;
        this.tooltip = [
            `Symbol: ${label}`,
            `Score: ${score}%`,
            `File: ${file}:${line}`,
            `Callers: ${callers.length === 0 ? 'none' : callers.join(', ')}`,
        ].join('\n');

        this.iconPath = score >= 80
            ? new vscode.ThemeIcon('warning', new vscode.ThemeColor('list.errorForeground'))
            : score >= 60
            ? new vscode.ThemeIcon('info', new vscode.ThemeColor('list.warningForeground'))
            : new vscode.ThemeIcon('circle-outline');

        if (file) {
            this.command = {
                command: 'vscode.open',
                title: 'Go to symbol',
                arguments: [
                    vscode.Uri.file(file),
                    { selection: new vscode.Range(Math.max(0, line - 1), 0, Math.max(0, line - 1), 0) }
                ],
            };
        }
    }
}
