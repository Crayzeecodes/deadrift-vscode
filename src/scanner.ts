import * as cp from 'child_process';
import * as path from 'path';
import * as vscode from 'vscode';

export interface DeadSymbol {
    name: string;
    score: number;
    file: string;
    line: number;
    callers: string[];
}

export interface ScanConfig {
    threshold: number;
    pythonPath: string;
    githubRepo: string;
    githubToken: string;
}

export class DeadriftScanner {
    async scan(scanPath: string, config: ScanConfig): Promise<DeadSymbol[] | null> {
        return new Promise((resolve) => {
            const deadriftCmd = this.findDeadrift(config.pythonPath);
            if (!deadriftCmd) {
                resolve(null);
                return;
            }

            // Split command into executable + args
            const parts = deadriftCmd.split(' ');
            const exe = parts[0];
            const baseArgs = parts.slice(1);

            const args = [
                ...baseArgs,
                'scan', scanPath,
                '--no-git',
                '--threshold', String(config.threshold),
                '--json',
            ];

            if (config.githubRepo) {
                args.push('--github-repo', config.githubRepo);
            }
            if (config.githubToken) {
                args.push('--github-token', config.githubToken);
            }

            const proc = cp.spawn(exe, args, {
                cwd: scanPath,
                env: {
                    ...process.env,
                    PATH: process.env.PATH + ':/opt/homebrew/bin:/usr/local/bin:/usr/bin',
                },
            });

            let stdout = '';
            let stderr = '';

            proc.stdout.on('data', (d) => { stdout += d.toString(); });
            proc.stderr.on('data', (d) => { stderr += d.toString(); });

            proc.on('close', () => {
                // Extract JSON array from output
                const jsonMatch = stdout.match(/\[[\s\S]*\]/);
                if (!jsonMatch) {
                    resolve([]);
                    return;
                }
                try {
                    const results: DeadSymbol[] = JSON.parse(jsonMatch[0]);
                    resolve(results);
                } catch (e) {
                    console.error('deadrift JSON parse error:', e, '\nOutput:', stdout);
                    resolve([]);
                }
            });

            proc.on('error', (err) => {
                console.error('deadrift spawn error:', err);
                resolve(null);
            });
        });
    }

    private findDeadrift(configuredPath: string): string | null {
        const candidates = [
            // User-configured path first
            configuredPath,
            // Direct command
            'deadrift',
            // Homebrew (Apple Silicon)
            '/opt/homebrew/bin/deadrift',
            // Homebrew (Intel)
            '/usr/local/bin/deadrift',
            // Common user installs
            `${process.env.HOME}/.local/bin/deadrift`,
            `${process.env.HOME}/Library/Python/3.11/bin/deadrift`,
            `${process.env.HOME}/Library/Python/3.12/bin/deadrift`,
            `${process.env.HOME}/Library/Python/3.13/bin/deadrift`,
            `${process.env.HOME}/Library/Python/3.14/bin/deadrift`,
            // Python module fallback
            'python3 -m deadrift',
            'python -m deadrift',
        ].filter(Boolean);

        for (const candidate of candidates) {
            if (!candidate) continue;
            try {
                // For 'python3 -m deadrift' style
                if (candidate.includes(' ')) {
                    const [exe, ...args] = candidate.split(' ');
                    cp.execSync(`${exe} ${args.join(' ')} --help`, {
                        stdio: 'pipe',
                        env: {
                            ...process.env,
                            PATH: process.env.PATH + ':/opt/homebrew/bin:/usr/local/bin',
                        },
                    });
                    return candidate;
                }
                cp.execSync(`"${candidate}" --help`, {
                    stdio: 'pipe',
                    env: {
                        ...process.env,
                        PATH: process.env.PATH + ':/opt/homebrew/bin:/usr/local/bin',
                    },
                });
                return candidate;
            } catch {
                continue;
            }
        }

        // Last resort: show output channel with debug info
        const output = vscode.window.createOutputChannel('deadrift');
        output.appendLine('deadrift: Could not find executable. Tried:');
        candidates.forEach(c => output.appendLine('  - ' + c));
        output.appendLine('');
        output.appendLine('Fix: pip install deadrift  OR  set deadrift.pythonPath in settings');
        output.show();
        return null;
    }
}
