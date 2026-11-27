import { createRequire } from 'module';
import { join } from 'path';
import { pathToFileURL } from 'url';

/* globals process */

// Use the calling project's prettier, so what we write matches the version
// its lint checks against, and we don't need our own node_modules.
const require = createRequire(join(process.cwd(), 'package.json'));
const { default: prettier } = await import(
    pathToFileURL(require.resolve('prettier')).href
);

export default prettier;
