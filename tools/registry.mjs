// Development inventory only. Never import or execute the applications being indexed.
import { parse } from 'acorn';
import { readFile, readdir, stat, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';
import { groups } from './ui-groups.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const projects = [
  { id: 'sb', name: 'SBoom', repo: 'sber-music/sboom_ha', source: 'custom_components/sboom_ha/www' },
  { id: 'card', name: 'SBoom Card', repo: 'sber-music/ha-sboom-card', source: 'sboom-card.js' },
  {
    id: 'home',
    name: 'SberHome',
    repo: 'sber-automation/ha-sberhome',
    source: 'custom_components/sberhome/www',
  },
  {
    id: 'mqtt',
    name: 'MQTT-SberGate',
    repo: 'MQTT-SberGate',
    source: 'custom_components/sber_mqtt_bridge/www',
  },
  { id: 'zvuk', name: 'Zvuk', repo: 'ha-zvuk', source: 'custom_components/zvuk' },
  { id: 'ui', name: 'SberStack UI', source: 'custom_components/sberstack_ui/www' },
];

function walk(node, visit) {
  if (!node?.type) return;
  visit(node);
  for (const child of Object.values(node)) {
    if (Array.isArray(child)) child.forEach((c) => walk(c, visit));
    else if (child?.type) walk(child, visit);
  }
}
export function scan(source, { cards, wrapper = false } = {}) {
  const tree = parse(source, { ecmaVersion: 'latest', sourceType: 'module', locations: true });
  const tags = [],
    uses = new Set(),
    controls = new Set(),
    tokens = new Set();
  const kinds = [];
  walk(tree, (node) => {
    if (
      node.type === 'VariableDeclarator' &&
      node.id.name === 'kinds' &&
      node.init?.type === 'ObjectExpression'
    ) {
      for (const prop of node.init.properties) kinds.push(prop.key.name ?? prop.key.value);
    }
    if (node.type === 'CallExpression') {
      const callee = node.callee;
      const api = callee.object?.name === 'customElements' && callee.property?.name === 'define';
      const helper = callee.name === 'define';
      const name = node.arguments[0]?.value;
      if (api || helper) {
        const line = node.loc.start.line;
        if (typeof name === 'string') tags.push({ name, line });
        else if (helper && cards?.length && node.arguments[0]?.name === 'tag') {
          for (const kind of cards) tags.push({ name: 'sberstack-' + kind, line });
        } else if (!wrapper || node.arguments[0]?.name !== 'tag')
          throw Error('Неизвестный способ регистрации в строке ' + line);
      }
      if (callee.property?.name === 'createElement' && typeof name === 'string' && name.includes('-'))
        uses.add(name);
    }
    if (node.type !== 'TemplateElement') return;
    const value = node.value.raw;
    for (const [, name] of value.matchAll(/<([a-z][a-z0-9-]+)(?=[\s/>])/g)) {
      if (name.includes('-')) uses.add(name);
      else if (['button', 'input', 'select', 'textarea', 'dialog', 'table', 'form', 'details'].includes(name))
        controls.add(name);
    }
    for (const [, name] of value.matchAll(/var\(\s*(--[\w-]+)/g)) tokens.add(name);
  });
  return { tags, uses: [...uses].sort(), controls: [...controls].sort(), tokens: [...tokens].sort(), kinds };
}

async function sources(dir, relative) {
  const absolute = join(dir, relative);
  if ((await stat(absolute)).isFile()) return [relative];
  const files = [];
  for (const item of await readdir(absolute, { withFileTypes: true })) {
    if (item.isDirectory() && !['vendor', 'i18n', '__pycache__', 'node_modules'].includes(item.name))
      files.push(...(await sources(dir, relative + '/' + item.name)));
    if (item.isFile() && /\.(?:m?js)$/.test(item.name)) files.push(relative + '/' + item.name);
  }
  return files.sort();
}

async function collect(overrides) {
  const files = [];
  const before = JSON.parse(await readFile(join(root, 'tools/pre-transition.json'), 'utf8'));
  for (const { id, repo, source } of projects) {
    // All historical provider frontends were removed at the major version boundary.
    // Keep comparisons usable in a standalone checkout and after the migration.
    if (repo && !overrides[id]) {
      files.push(...before.filter((f) => f.project === id));
      continue;
    }
    const dir = overrides[id] ? resolve(overrides[id]) : repo ? resolve(root, '..', repo) : root;
    const paths = await sources(dir, source);
    const cards =
      id === 'ui' ? scan(await readFile(join(dir, source, 'card-config.js'), 'utf8')).kinds : null;
    for (const file of paths) {
      const { kinds, ...info } = scan(await readFile(join(dir, file), 'utf8'), {
        cards: id === 'ui' && file.endsWith('/cards.js') ? cards : null,
        wrapper: id === 'ui' && file.endsWith('/ui.js'),
      });
      files.push({ project: id, file, ...info });
    }
  }
  return files;
}

export function assemble(files) {
  const names = files.flatMap((f) => f.tags.map((t) => t.name));
  if (new Set(names).size !== names.length) throw Error('Повторная регистрация тега');
  const mapped = groups.flatMap((g) => g.tags);
  if (new Set(mapped).size !== mapped.length) throw Error('Один компонент попал в несколько групп');
  const removed = mapped.filter((name) => !names.includes(name));
  const added = names.filter((name) => !mapped.includes(name));
  if (added.length || removed.length)
    throw Error(
      'Проверьте tools/ui-groups.mjs. Новые теги [' +
        added.join(', ') +
        ']. Отсутствуют [' +
        removed.join(', ') +
        ']',
    );
  return { projects: projects.map(({ id, name }) => ({ id, name })), groups, files };
}

async function main() {
  const opts = process.argv.slice(2);
  const path = opts.find((a) => !a.startsWith('--'));
  const overrides = path ? JSON.parse(await readFile(path, 'utf8')) : {};
  const data = assemble(await collect(overrides));
  const output = join(root, 'docs/ui-registry.data.js');
  const lines = ['// Generated by npm run registry', 'window.sberstackRegistry = {'];
  for (const [key, items] of Object.entries(data)) {
    lines.push(
      '  "' + key + '": [',
      items.map((item) => '    ' + JSON.stringify(item).replaceAll('<', '\\u003c')).join(',\n'),
      '  ],',
    );
  }
  lines[lines.length - 1] = '  ]';
  const content = lines.join('\n') + '\n};\n';
  if (opts.includes('--check')) {
    if ((await readFile(output, 'utf8')) !== content)
      throw Error('Реестр устарел. Выполните npm run registry');
  } else {
    await writeFile(output, content);
    const page = await readFile(join(root, 'docs/ui-registry.html'), 'utf8');
    await mkdir(join(root, 'dist'), { recursive: true });
    await writeFile(
      join(root, 'dist/ui-registry.html'),
      page.replace('<script src="ui-registry.data.js"></script>', () => '<script>' + content + '</script>'),
    );
  }
  for (const project of data.projects)
    console.log(
      project.name,
      data.files.filter((f) => f.project === project.id).reduce((n, f) => n + f.tags.length, 0),
    );
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main();
