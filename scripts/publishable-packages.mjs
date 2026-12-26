export const publishablePackages = [
  { dir: '.', name: '@tgwrapper/core', kind: 'library' },
  { dir: 'packages/adapter-redis', name: '@tgwrapper/adapter-redis', kind: 'library' },
  { dir: 'packages/observability', name: '@tgwrapper/observability', kind: 'library' },
  { dir: 'packages/adapter-dynamodb', name: '@tgwrapper/adapter-dynamodb', kind: 'library' },
  { dir: 'packages/adapter-mongodb', name: '@tgwrapper/adapter-mongodb', kind: 'library' },
  { dir: 'packages/adapter-sqlite', name: '@tgwrapper/adapter-sqlite', kind: 'library' },
  { dir: 'packages/emulator', name: '@tgwrapper/emulator', kind: 'library' },
  { dir: 'packages/markdown', name: '@tgwrapper/markdown', kind: 'library' },
  { dir: 'examples/migration-starter', name: '@tgwrapper/starter-migration', kind: 'starter' },
  { dir: 'examples/standard-bot', name: '@tgwrapper/starter-standard-bot', kind: 'starter' },
  { dir: 'examples/support-bot', name: '@tgwrapper/starter-support-bot', kind: 'starter' },
  { dir: 'examples/create-tgwrapper', name: '@tgwrapper/create', kind: 'scaffolder' }
];
