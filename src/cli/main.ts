import { packageVersion } from '../core/version.js';

const projectSetUsage = 'lore project set <id> [--customer <업체명>] [--module <코드>=<이름> [--module-path <상대 경로>]] [--concept <키>=<값>]... [--term <원문>=<용어>]... [--tree module|source] [--key-rules <file.json>]';
const help = `사용법:
  lore --version
  lore mcp [--http [--host <주소>] [--port <번호>]]   HTTP는 LORE_MCP_TOKEN으로 Bearer 토큰을 확인합니다
  lore init [프로젝트 ID] (--folder <폴더> | --here) [--profile <id>] [--customer <업체명>]
  lore projects
  ${projectSetUsage}
  lore libs scan <폴더> --project <id>
  lore schema import <file.json> --project <id> [--db <name>]
  lore schema unavailable --project <id> --db <name> --reason <메타데이터를 읽지 못한 사유>
  lore codes import <file.json> --project <id>
  lore profile list | profile add <폴더> | profile show <id>
  lore import <md> --project <id> --type <종류> --key <키> [--module <모듈>] [--title <제목>]
  lore check <file> [--profile <id> | --project <id> --key <키>] [--type <종류>] [--module <모듈>] [--captures <json>] [--ledger <json>]
  lore asset put <image> <capture.json> --key <키> --view <뷰> --base-hash <해시> [--project <id>] [--type <종류>] [--module <모듈>]
  lore asset list --key <키> [--version <버전>] [--project <id>] [--type <종류>] [--module <모듈>]
  lore brief <키> | get <키> [--project <id>] [--type <종류>] [--module <모듈>]
  lore list [--project <id>] [--type <종류>] [--status <상태>] [--ref <근거 이름>]
  lore history [--project <id>] [--target <키>] [--type <종류>] [--module <모듈>] [--limit <건수>]
  lore pending list | pending retry <파일명>
  lore export [--project <id>] [--wiki <폴더>]
  lore setup [--yes] [--worker <이름>] [--export-root <폴더>] | uninstall [--yes] [--purge]`;

export async function main(args: string[]) {
  if (!args.length || args[0] === 'help' || args[0] === '--help' || args[0] === '-h') { console.log(help); return; }
  const [command, ...rest] = args;
  if (command === 'project' && rest[0] === 'set' && rest.length <= 3
    && ['--help', '-h'].includes(rest.at(-1)!) && (rest.length === 2 || !rest[1].startsWith('-'))) {
    console.log(`사용법: ${projectSetUsage}
  --concept는 키마다 반복할 수 있습니다.
  --term은 소스의 낱말과 문서에 쓸 용어를 짝지어 등록합니다. 용어에 null을 주면 지웁니다.
  --tree source는 라이브러리·파일 하나에 든 객체의 키에 그 이름을 붙여 위키를 소스 구조대로 나눕니다(기본 module).
  --module-path는 프로젝트 루트 기준 경로입니다. 같은 코드로 문서를 저장한 뒤 모듈을 등록하세요.
  --key-rules에는 파일 키 규칙 배열을 담은 JSON 파일을 지정하세요.`);
    return;
  }
  if (command === '--version' && !rest.length) { console.log(packageVersion()); return; }

  const emitWarning = process.emitWarning;
  process.emitWarning = function (this: NodeJS.Process, warning: string | Error, ...options: unknown[]) {
    if (typeof warning === 'string' && warning.startsWith('SQLite is an experimental feature')
      && (options[0] === 'ExperimentalWarning' || (options[0] as { type?: string })?.type === 'ExperimentalWarning')) return;
    return Reflect.apply(emitWarning, this, [warning, ...options]);
  };
  const { execute } = await import('./commands.js').finally(() => { process.emitWarning = emitWarning; });
  return execute(command, rest, projectSetUsage);
}
