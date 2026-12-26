#!/usr/bin/env node
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { createInterface } from "node:readline/promises"
import { stdin as input, stdout as output } from "node:process"

const templates = {
  standard: {
    packageName: "@tgwrapper/starter-standard-bot",
    source: "standard-bot",
    scripts: { build: "tsc", start: "tsx src/bot.ts" },
  },
  support: {
    packageName: "@tgwrapper/starter-support-bot",
    source: "support-bot",
    scripts: { build: "tsc", start: "tsx src/bot.ts" },
  },
  migration: {
    packageName: "@tgwrapper/starter-migration",
    source: "migration-starter",
    scripts: {
      build: "tsc",
      "start:before": "tsx src/bot-before.ts",
      "start:after": "tsx src/bot-after.ts",
    },
  },
}

const args = process.argv.slice(2)
const options = parseArgs(args)
const rl = createInterface({ input, output })

try {
  const projectName =
    options.projectName || (await rl.question("Project name: "))
  const templateName = options.template || (await askTemplate())
  const template = templates[templateName]

  if (!projectName) fail("Project name is required.")
  if (!template)
    fail(
      `Unknown template "${templateName}". Use standard, support, or migration.`,
    )

  const targetDir = resolve(process.cwd(), projectName)
  if (existsSync(targetDir) && readdirSync(targetDir).length > 0) {
    fail(`Target directory is not empty: ${targetDir}`)
  }

  const templateRoot = findTemplateRoot(template)
  const templatePackage = readJson(join(templateRoot, "package.json"))
  mkdirSync(targetDir, { recursive: true })

  cpSync(join(templateRoot, "src"), join(targetDir, "src"), { recursive: true })
  copyIfExists(
    join(templateRoot, "tsconfig.json"),
    join(targetDir, "tsconfig.json"),
  )
  copyIfExists(
    join(templateRoot, ".env.example"),
    join(targetDir, ".env.example"),
  )
  copyIfExists(join(templateRoot, "README.md"), join(targetDir, "README.md"))

  const generatedPackage = {
    name: toPackageName(projectName),
    version: "0.1.0",
    private: true,
    engines: { node: ">=24.0" },
    type: "module",
    scripts: template.scripts,
    // Taken from the starter, so a new project gets the versions it was built with.
    dependencies: resolveWorkspaceRanges(templatePackage.dependencies),
    devDependencies: resolveWorkspaceRanges(templatePackage.devDependencies),
  }
  writeFileSync(
    join(targetDir, "package.json"),
    `${JSON.stringify(generatedPackage, null, 2)}\n`,
  )

  console.log(`Created ${projectName} from ${template.packageName}`)
  console.log(
    `Next: cd ${projectName} && cp .env.example .env && pnpm install && pnpm start`,
  )
} finally {
  rl.close()
}

function parseArgs(values) {
  const parsed = {}
  for (let i = 0; i < values.length; i++) {
    const value = values[i]
    if (value === "--template" || value === "-t") {
      parsed.template = values[++i]
    } else if (!value.startsWith("-") && !parsed.projectName) {
      parsed.projectName = value
    }
  }
  return parsed
}

async function askTemplate() {
  const answer = await rl.question("Template (standard/support/migration): ")
  return answer.trim()
}

function findTemplateRoot(template) {
  const currentDir = dirname(fileURLToPath(import.meta.url))
  const candidates = [
    resolve(currentDir, "..", "..", template.source),
    resolve(currentDir, "..", "node_modules", template.packageName),
    resolve(currentDir, "..", "..", "..", template.source),
    // When installed as a peer in node_modules (e.g. tempDir/node_modules/@tgwrapper/create),
    // sibling packages live at node_modules/@tgwrapper/<pkg-name>
    resolve(currentDir, "..", "..", "..", template.packageName),
  ]

  for (const candidate of candidates) {
    if (
      existsSync(join(candidate, "package.json")) &&
      existsSync(join(candidate, "src"))
    )
      return candidate
  }

  fail(`Cannot find installed template package ${template.packageName}.`)
}

// Published starters have real ranges. In the monorepo they may be "workspace:^".
function resolveWorkspaceRanges(dependencies = {}) {
  return Object.fromEntries(
    Object.entries(dependencies).map(([name, range]) => [
      name,
      range.startsWith("workspace:") ? `^${workspaceVersion(name)}` : range,
    ]),
  )
}

function workspaceVersion(name) {
  const repoRoot = resolve(
    dirname(fileURLToPath(import.meta.url)),
    "..",
    "..",
    "..",
  )
  const candidates = [
    join(repoRoot, "package.json"),
    join(repoRoot, "packages", name.split("/")[1] ?? name, "package.json"),
  ]
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue
    const pkg = readJson(candidate)
    if (pkg.name === name) return pkg.version
  }
  fail(`Cannot resolve the version of ${name}.`)
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"))
}

function copyIfExists(from, to) {
  if (existsSync(from)) copyFileSync(from, to)
}

function toPackageName(value) {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "tgwrapper-bot"
  )
}

function fail(message) {
  console.error(message)
  process.exit(1)
}
