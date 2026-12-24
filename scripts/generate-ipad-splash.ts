import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const root = process.cwd();

async function main() {
    const rasterScript = path.join(root, 'scripts/option1_rasterize.py');
    const { stdout } = await execFileAsync('python3', [rasterScript, '--splash'], { cwd: root });
    if (stdout.trim()) console.log(stdout.trim());
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});