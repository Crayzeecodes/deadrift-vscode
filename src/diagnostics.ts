import * as vscode from 'vscode';
import { DeadSymbol } from './scanner';

export class DeadriftDiagnostics {
    private collection: vscode.DiagnosticCollection;

    constructor() {
        this.collection = vscode.languages.createDiagnosticCollection('deadrift');
    }

    update(symbols: DeadSymbol[]) {
        this.collection.clear();

        // Group by file
        const byFile = new Map<string, DeadSymbol[]>();
        for (const sym of symbols) {
            if (!byFile.has(sym.file)) {
                byFile.set(sym.file, []);
            }
            byFile.get(sym.file)!.push(sym);
        }

        // Create diagnostics per file
        for (const [filePath, syms] of byFile.entries()) {
            const uri = vscode.Uri.file(filePath);
            const diags: vscode.Diagnostic[] = syms.map(sym => {
                const line = Math.max(0, sym.line - 1);
                const range = new vscode.Range(line, 0, line, 999);

                const severity = sym.score >= 80
                    ? vscode.DiagnosticSeverity.Warning
                    : vscode.DiagnosticSeverity.Information;

                const message = `deadrift: ${sym.name} is ${sym.score}% likely dead code`
                    + (sym.callers.length === 0 ? ' (no callers)' : '');

                const diag = new vscode.Diagnostic(range, message, severity);
                diag.source = 'deadrift';
                diag.code = {
                    value: `${sym.score}%`,
                    target: vscode.Uri.parse(
                        'https://github.com/zeeshankhan/deadrift#how-scoring-works'
                    ),
                };
                return diag;
            });

            this.collection.set(uri, diags);
        }
    }

    clear() {
        this.collection.clear();
    }
}
