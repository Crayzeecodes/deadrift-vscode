import * as vscode from 'vscode';
import { DeadriftScanner } from './scanner';
import { DeadriftDiagnostics } from './diagnostics';
import { DeadriftSidebarProvider } from './sidebar';

let scanner: DeadriftScanner;
let diagnostics: DeadriftDiagnostics;
let sidebar: DeadriftSidebarProvider;

export function activate(context: vscode.ExtensionContext) {
    console.log('deadrift activated');

    scanner    = new DeadriftScanner();
    diagnostics = new DeadriftDiagnostics();
    sidebar    = new DeadriftSidebarProvider(context.extensionUri);

    // Register sidebar
    context.subscriptions.push(
        vscode.window.registerTreeDataProvider('deadriftResults', sidebar)
    );

    // Register commands
    context.subscriptions.push(
        vscode.commands.registerCommand('deadrift.scan', async () => {
            await runScan(false);
        }),

        vscode.commands.registerCommand('deadrift.scanFile', async () => {
            await runScan(true);
        }),

        vscode.commands.registerCommand('deadrift.prune', async () => {
            const terminal = vscode.window.createTerminal('deadrift prune');
            const workspaceRoot = getWorkspaceRoot();
            if (!workspaceRoot) return;
            const threshold = getConfig().threshold;
            terminal.sendText(`deadrift prune "${workspaceRoot}" --threshold ${threshold}`);
            terminal.show();
        }),

        vscode.commands.registerCommand('deadrift.cleanComments', async () => {
            const result = await vscode.window.showQuickPick(
                ['Preview (dry run)', 'Clean now'],
                { placeHolder: 'Clean AI-generated garbage comments?' }
            );
            if (!result) return;
            const terminal = vscode.window.createTerminal('deadrift clean');
            const workspaceRoot = getWorkspaceRoot();
            if (!workspaceRoot) return;
            const flag = result === 'Preview (dry run)' ? '--dry-run' : '';
            terminal.sendText(`deadrift clean-comments "${workspaceRoot}" ${flag}`);
            terminal.show();
        }),

        vscode.commands.registerCommand('deadrift.suppress', async () => {
            const editor = vscode.window.activeTextEditor;
            if (!editor) return;
            const line = editor.selection.active.line;
            const edit = new vscode.WorkspaceEdit();
            const pos = new vscode.Position(line, 0);
            edit.insert(editor.document.uri, pos, '# deadrift: keep\n');
            await vscode.workspace.applyEdit(edit);
            vscode.window.showInformationMessage('deadrift: Symbol suppressed. Will not be flagged again.');
        }),

        vscode.commands.registerCommand('deadrift.clearAll', () => {
            diagnostics.clear();
            sidebar.setResults([]);
            vscode.window.showInformationMessage('deadrift: Diagnostics cleared.');
        })
    );

    // Auto-scan on save if enabled
    context.subscriptions.push(
        vscode.workspace.onDidSaveTextDocument(async (doc) => {
            if (doc.languageId === 'python' && getConfig().autoScanOnSave) {
                await runScan(false);
            }
        })
    );

    // Status bar item
    const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    statusBar.command = 'deadrift.scan';
    statusBar.text = '$(search) deadrift';
    statusBar.tooltip = 'Click to scan for dead code';
    statusBar.show();
    context.subscriptions.push(statusBar);
}

async function runScan(currentFileOnly: boolean) {
    const workspaceRoot = getWorkspaceRoot();
    if (!workspaceRoot) {
        vscode.window.showWarningMessage('deadrift: No workspace folder open.');
        return;
    }

    const config = getConfig();
    const scanPath = currentFileOnly
        ? vscode.window.activeTextEditor?.document.fileName || workspaceRoot
        : workspaceRoot;

    vscode.window.withProgress(
        {
            location: vscode.ProgressLocation.Notification,
            title: 'deadrift: Scanning for dead code...',
            cancellable: false,
        },
        async () => {
            const results = await scanner.scan(scanPath, config);

            if (results === null) {
                vscode.window.showErrorMessage(
                    'deadrift: Could not run. Make sure deadrift is installed: pip install deadrift'
                );
                return;
            }

            diagnostics.update(results);
            sidebar.setResults(results);

            const count = results.length;
            if (count === 0) {
                vscode.window.showInformationMessage('deadrift: No dead code found above threshold.');
            } else {
                vscode.window.showWarningMessage(
                    `deadrift: Found ${count} dead code symbol(s). See Problems panel.`,
                    'View Report'
                ).then(choice => {
                    if (choice === 'View Report') {
                        vscode.commands.executeCommand('workbench.action.problems.focus');
                    }
                });
            }
        }
    );
}

function getWorkspaceRoot(): string | undefined {
    return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

function getConfig() {
    const cfg = vscode.workspace.getConfiguration('deadrift');
    return {
        threshold:     cfg.get<number>('threshold', 30),
        autoScanOnSave: cfg.get<boolean>('autoScanOnSave', false),
        pythonPath:    cfg.get<string>('pythonPath', ''),
        githubRepo:    cfg.get<string>('githubRepo', ''),
        githubToken:   cfg.get<string>('githubToken', ''),
    };
}

export function deactivate() {
    diagnostics.clear();
}
