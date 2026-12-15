// Splits the generated `const endpoints = makeApi([...])` into several makeApi calls.
// With every endpoint in one call, its type is too large for TypeScript to write into
// the package's declarations (TS7056), and the client's types go missing.
const fs = require('fs');
const ts = require('typescript');

const file = process.argv[2];
const chunkCount = Number(process.argv[3] ?? 4);
const source = fs.readFileSync(file, 'utf8');
const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);

const statement = sourceFile.statements.find(
    (node) =>
        ts.isVariableStatement(node) &&
        node.declarationList.declarations[0].name.getText() === 'endpoints'
);
if (!statement) throw new Error(`No endpoints declaration in ${file}`);

const elements = statement.declarationList.declarations[0].initializer.arguments[0].elements;
const chunkSize = Math.ceil(elements.length / chunkCount);
const names = [];
let output = '';
for (let start = 0; start < elements.length; start += chunkSize) {
    const name = `endpoints${names.length + 1}`;
    names.push(name);
    const chunk = elements.slice(start, start + chunkSize).map((element) => element.getText());
    output += `const ${name} = makeApi([\n${chunk.join(',\n')}\n]);\n\n`;
}
output +=
    '// Split into chunks: one makeApi call for every endpoint has a type too large for\n' +
    "// TypeScript to write into the package's declarations\n" +
    `type Endpoints = [${names.map((name) => `...typeof ${name}`).join(', ')}];\n` +
    `const endpoints: Endpoints = [${names.map((name) => `...${name}`).join(', ')}];`;

let result = source.slice(0, statement.getStart()) + output + source.slice(statement.getEnd());
result = result
    .replace(
        /import \{ makeApi, Zodios, type ZodiosOptions \} from (['"])@zodios\/core\1;/,
        'import { makeApi, Zodios, type ZodiosInstance, type ZodiosOptions } from $1@zodios/core$1;'
    )
    .replace(
        /export const api = new Zodios\(([^)]*)\);/,
        'export const api: ZodiosInstance<Endpoints> = new Zodios<Endpoints>($1);'
    )
    .replace(
        /export function createApiClient\(baseUrl: string, options\?: ZodiosOptions\) \{\s*return new Zodios\(/,
        'export function createApiClient(baseUrl: string, options?: ZodiosOptions): ZodiosInstance<Endpoints> {\n    return new Zodios<Endpoints>('
    );
fs.writeFileSync(file, result);
