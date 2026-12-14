<div align="center">

[English](../../README.md) · [简体中文](README_zh.md) · [日本語](README_ja.md) · **한국어**

이 번역은 영어판 README를 기준으로 합니다.

# LORE: Living Operational Records & Evidence

### 코딩 에이전트가 소스를 읽고 쓰는 유지보수 문서, 모든 문장의 근거와 함께

**화면, API, 모듈 전체를 문서로 만들어 달라고 에이전트에게 말하면 됩니다. LORE는 에이전트가 매번 같은 형태로 쓰게 하고, 문장마다 근거를 남기게 하고, 모든 문서를 둘러볼 수 있는 위키로 엮습니다.**

[![MCP](https://img.shields.io/badge/MCP-stdio%20%7C%20HTTP-blue?style=flat-square)](https://modelcontextprotocol.io)
[![Node.js](https://img.shields.io/badge/node-%E2%89%A522.13-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow?style=flat-square)](../../LICENSE)

[빠른 시작](#빠른-시작) · [LORE가 동작하는 방식](#lore가-동작하는-방식) · [문서로 만들 수 있는 것](#문서로-만들-수-있는-것) · [위키](#위키) · [자주 묻는 질문](#자주-묻는-질문) · [문서](#문서)

<code>npm install --global github:GNh0/lore</code>

</div>

> [!IMPORTANT]
> 공식 소스는 [github.com/GNh0/lore](https://github.com/GNh0/lore)뿐입니다. LORE는 0.x 단계라 형식과 도구가 바뀔 수 있습니다. 아직 npm 레지스트리에는 없으니 위처럼 GitHub에서 설치하세요. 문서 본문, 양식, CLI 메시지는 지금은 한국어이고, 에이전트가 읽는 스킬은 영어입니다.

오래된 시스템의 문서는 대개 없거나, 낡았거나, 사람마다 다른 형식으로 쓰여 있습니다. 코딩 에이전트는 소스를 읽을 수 있지만, 그냥 맡기면 같은 종류의 화면도 매번 다르게 설명하고 짐작을 사실처럼 씁니다.

LORE는 에이전트가 거쳐서 일하는 MCP 서버이자 CLI입니다. 소스가 있는 PC에서 돌려도 되고, 서버 한 곳에 띄워 두고 모든 PC의 에이전트가 HTTP로 붙어도 됩니다. 프로필이 문서에 들어가야 할 내용을 정하고, 체크리스트와 장부가 문장마다 출처를 남기게 하며, 짐작했거나 확인하지 못한 것에는 표시를 붙이게 합니다. LORE는 저장하기 전에 초안을 모두 검사하고, 변경 이력을 남기고, 프로젝트·모듈·구성요소·테이블·외부 연결을 잇는 마크다운 위키로 내보냅니다.

설치한 뒤 설정 명령으로 LORE를 에이전트에 등록합니다. 그다음에는 "주문 입력 화면 문서화해 줘"처럼 평소 말로 요청하면, 에이전트가 함께 들어 있는 LORE 스킬을 따라 작업합니다.

## 빠른 시작

### 에이전트 설정

Node.js 22.13 이상과 Git이 필요합니다. GitHub 설치는 저장소를 받아 빌드합니다.

```sh
npm install --global github:GNh0/lore
lore --version
```

| 에이전트 | 설정 |
| --- | --- |
| Claude Code | `lore setup`으로 추가될 MCP 서버와 스킬을 미리 보고, `lore setup --yes`로 적용합니다. `lore uninstall`은 제거를 미리 보여 줍니다. |
| Codex, Antigravity 등 MCP 클라이언트 | `lore mcp`를 실행하는 stdio MCP 서버를 추가하고, 이 저장소의 `.agents/skills/lore` 스킬 폴더를 에이전트에 줍니다. |
| 여러 PC의 에이전트 | 공용 서버 하나를 띄웁니다: [LORE를 서버로 실행](#lore를-서버로-실행)을 보세요. |

Windows PowerShell이 `npm`을 막으면 `npm.cmd`를 쓰세요. 플러그인 마켓플레이스 설치(`.claude-plugin`, `.codex-plugin`)는 LORE가 npm에 올라간 뒤에 동작합니다.

### LORE를 서버로 실행

서버 한 곳이 모든 PC의 문서를 맡을 수 있습니다. VPS, 회사 서버, 늘 켜 두는 PC 어디든 됩니다. 에이전트는 Streamable HTTP로 붙습니다. 소스는 각 PC에 그대로 있고 서버는 소스를 열지 않습니다. 에이전트가 파일 해시, 매니페스트 내용, 프로젝트 기준 상대 경로를 대신 보냅니다.

서버에서:

```sh
npm install --global github:GNh0/lore
export LORE_MCP_TOKEN="<길고 무작위한 비밀값>"
lore mcp --http --host 0.0.0.0 --port 8787
```

- 주소는 `http://<서버>:8787/mcp`입니다. `LORE_MCP_TOKEN` 없이는 루프백 밖으로 열지 않고, 클라이언트는 `Authorization: Bearer <토큰>`으로 보냅니다.
- LORE는 평문 HTTP입니다. VPN이나 사설망 안에 두거나, 앞에 TLS 리버스 프록시를 둡니다.
- 위키와 문서 사본은 서버에 만들어집니다. `~/.lore/config.json`의 `wiki_root`, `export_root`가 없으면 `~/.lore/wiki`, `~/.lore/export`입니다.

각 PC에서는 서버를 등록하고 [`stub/lore`](../../stub/lore/SKILL.md)의 스텁 스킬을 설치합니다. 스텁은 에이전트가 `docs_guide`로 서버에서 전체 스킬을 읽게 하므로, 지침이 늘 서버의 도구와 맞습니다.

| 에이전트 | 설정 |
| --- | --- |
| Claude Code | `claude mcp add --scope user --transport http lore http://<서버>:8787/mcp --header "Authorization: Bearer <토큰>"` 후 `stub/lore`를 `~/.claude/skills/lore`로 복사합니다. |
| Codex | 그 PC에 `LORE_MCP_TOKEN`을 설정하고 `codex mcp add lore --url http://<서버>:8787/mcp --bearer-token-env-var LORE_MCP_TOKEN`을 실행한 뒤 `stub/lore` 스킬 폴더를 줍니다. |
| 그 밖의 MCP 클라이언트 | URL과 Bearer 헤더를 등록하고 `stub/lore` 스킬 폴더를 줍니다. |

프로젝트는 에이전트가 `docs_project_init`으로 등록하고 돌려받은 표식을 프로젝트 폴더에 씁니다. 클라이언트 PC에서 LORE 명령을 실행할 일이 없습니다.

### 프로젝트 등록

프로젝트 폴더에서 등록합니다. 프로젝트 안에 파일을 만들고 싶지 않으면 표식을 다른 곳에 두고 에이전트에게 프로젝트 ID를 알려 줍니다.

```sh
lore init order-catalog --here --profile generic
# 프로젝트 폴더를 건드리지 않으려면(에이전트에게 "프로젝트 order-catalog"라고 알려 줌):
mkdir -p ~/lore-markers/order-catalog
lore init order-catalog --folder ~/lore-markers/order-catalog --profile generic
```

### 에이전트에게 요청하기

- "LORE로 프로젝트 개요 써 줘."
- "주문 입력 화면이랑 저장 루틴 문서화해 줘."
- "영업 모듈 화면 전부 문서화해 줘." (전체 실행. 범위를 말하지 않으면 에이전트가 한 번 묻습니다)
- "주문 루틴의 할인 규칙을 바꿨어. LORE에 기록해 줘."

### 터미널에서 쓰기

```sh
lore list --project order-catalog            # 문서, 상태, 남은 확인 사항
lore export --project order-catalog --wiki ./wiki            # 링크로 엮은 위키
```

### LORE 업데이트

설치 명령을 다시 실행합니다. `~/.lore`에 저장된 문서와 설정은 그대로 남습니다.

## LORE가 동작하는 방식

```mermaid
flowchart LR
  A[에이전트가 소스를 읽음] --> B[docs_checklist: 질문, 양식, 용어]
  B --> C[초안 + 장부: 문장마다 근거]
  C --> D{docs_check}
  D -- 오류 --> C
  D -- 통과 --> E[docs_save: 버전, 이력]
  E --> F[검수 루프: 소스를 다시 읽고 고침, 최대 2회]
  F --> G[lore export: 링크로 엮은 위키]
```

- **종류부터 정합니다.** 에이전트는 단위를 시작하는 것이 무엇인지(페이지, HTTP 경로, 작업, CLI 명령, 창, 라이브러리 호출, DB 루틴) 먼저 정하고, 그에 따라 문서 종류와 문서 단위, 읽는 순서가 정해집니다. 언어별 노트는 C#, PowerBuilder, Python, JavaScript/TypeScript, Java, Go, Rust, SQL, 선언 파일을 다룹니다.
- **매번 같은 사실을 뽑습니다.** 처리 계약 14항목이 모든 단위에서 뽑을 것을 정합니다. 입력, 조건, 계산, 값 목록, 읽기, 쓰기, 트랜잭션, 출력, 오류, 바깥 호출, 설정, 빈 곳입니다.
- **근거가 없으면 표시합니다.** 선언과 쓰는 곳을 둘 다 읽었을 때만 확정입니다. 나머지는 `(추정)`, `(확인 필요)`, `(실행 확인 필요)`로 끝나고, 장부에 무엇을 확인할지 적힙니다.
- **이름은 LORE가 정합니다.** 키, 모듈(가장 가까운 패키지 설정 파일 기준), 연결 이름을 코드가 정하므로, 에이전트가 달라도 같은 문서 이름이 나옵니다.
- **지름길을 잡아냅니다.** `docs_check`는 구조 오류는 막고, 문장 스타일 문제는 경고합니다. 여러 문서에 복사된 문장, 코드로 쓴 오류 행도 경고 대상입니다.

## 문서로 만들 수 있는 것

| 문서 | 담는 내용 |
| --- | --- |
| 프로젝트 개요 | 목적, 구성, 공통 구성요소, 설정을 읽는 방식, 모듈, 외부 라이브러리, 빌드·배포, 코드 규칙 |
| 구성요소 | 화면, 페이지, 경로, 작업, 명령, 창: 입력, 동작, 결과, 제한 및 오류. 탭과 단계는 뷰로 나눕니다 |
| 루틴 | 문서로 만든 구성요소 두 곳 이상이 부르거나 본문을 텍스트로 넘긴 프로시저, 처리기, 공용 함수 |
| 연결 | 프로그램이 닿는 DB, API, 프로세스, 파일 위치와 그 작업, 사용처 |
| DB 페이지 | 문서가 쓰는 테이블. 제공한 스키마의 전체 컬럼·키·인덱스, 화면별 컬럼 의미와 코드 값 |
| 이력 | 실제 변경마다 한 건, 영향을 준 문서와 연결 |

프로필이 스택별 양식을 정합니다. `generic`(모든 언어), `web-app`(페이지, 컴포넌트, 스토어, API 클라이언트, 서버 경로와 액션), `winforms-erp`(업무 화면과 저장 프로시저)입니다. PowerBuilder는 PB 런타임 없이 `.pbl` 라이브러리에서 소스를 바로 꺼내는 도구가 함께 들어 있습니다. 이 도구는 DataWindow마다 컬럼, DB 컬럼, 키, 수정 대상 테이블, SQL도 뽑아 줍니다.

## 위키

`lore export --wiki <폴더>`는 GitHub, VS Code, 옵시디언 같은 노트 앱이 읽을 수 있는 일반 마크다운을 씁니다.

- 폴더는 소스를 따라갑니다. 프로젝트 → 모듈 → 문서, 그리고 프로젝트 → DB → 테이블입니다. `lore project set <id> --tree source`를 켜면 여러 단위를 담은 라이브러리나 파일이 한 단계를 더해 프로젝트 → 모듈 → 라이브러리 → 문서가 됩니다. 모든 페이지 첫 줄에 조상으로 가는 경로가 있습니다.
- 문서·연결·테이블 페이지에는 속성(`type`, `key`, `module`, `aliases`, `tags`)이 있어서 노트 앱에서 프로그램 이름으로 찾을 수 있고, 프로젝트·모듈·라이브러리 페이지에는 태그가 있어서 그래프 색을 종류별로 나눌 수 있습니다.
- 그래프 뷰에는 관계마다 선이 하나만 그려집니다. 페이지는 부모를, 문서는 자기가 쓰는 테이블·루틴·문서·연결을 잇습니다. 자식 목록과 사용처 목록의 링크도 누르면 이동하지만 그래프에는 나오지 않습니다.
- 문서가 쓰는데 가져온 스키마에 없는 테이블은 사유와 함께 나옵니다. 사유는 조회하지 않음, 조회 실패(기록한 원인 포함), 카탈로그에 없음입니다.
- 위키 폴더에는 페이지와 이미지만 있습니다. LORE 자신의 기록은 LORE 데이터 폴더(`~/.lore`)에 둡니다.

## 자주 묻는 질문

**LORE가 내 프로젝트나 DB를 건드리나요?** 아니요. LORE는 DB에 접속하지 않고 소스에 쓰지도 않습니다. 스키마, 코드 마스터, 집계 데이터는 에이전트가 읽기 전용 도구로 꺼낸 메타데이터로만 LORE에 들어옵니다.

**접속 정보는요?** 문서, 장부, 캡처에는 설정 이름만 씁니다. LORE는 텍스트와 메타데이터의 알려진 비밀값과 연결 문자열, 연결 문서의 주소를 거부합니다. 이미지는 검사하지 않습니다.

**문서가 최신인지 어떻게 아나요?** 문서마다 근거가 된 파일의 해시를 기록합니다. 에이전트에게 오래된 문서를 물으면 현재 파일 해시를 `docs_list`에 보내 소스가 바뀐 문서를 받아 오고, 전체 실행이 그 문서를 갱신합니다.

**어떤 에이전트에서 되나요?** stdio 서버를 실행하거나 Streamable HTTP 서버에 붙을 수 있고, 스킬 폴더를 읽을 수 있는 MCP 클라이언트면 됩니다. Claude Code, Codex, Antigravity에서 시험했습니다.

**모델에 따라 달라지나요?** 정확도가 달라집니다. 정답이 있는 벤치마크에서 시험한 모든 모델이 계약 항목은 거의 다 담았지만, 가장 성능이 높은 모델이 오류 경로, 트랜잭션 범위, 복구 절차를 훨씬 덜 틀리게 썼습니다. 문서는 쓸 수 있는 가장 강한 모델로 작성하고, 오류 표는 믿기 전에 검토하세요.

**데이터는 어디에 있나요?** 내 PC의 `LORE_HOME`(기본 `~/.lore`) 아래 SQLite에 있습니다.

## 문서

- [설계서](../design.md): 데이터 모델, 프로필, 검사, 위키 구성
- [도구 설계](../tool-design.md): MCP 도구 계약
- [시험](../testing.md), [로드맵](../roadmap.md)
- [프로필](../../profiles/)과 [시험 데이터 따라 하기](../../examples/README.md)
- 에이전트가 따르는 [스킬](../../.agents/skills/lore/SKILL.md)

## 기여

이슈와 PR은 열려 있고, MIT 라이선스로 포크해도 됩니다. 개인 프로젝트라 지원은 약속하지 않습니다. 등록된 내용에 답하거나, 고치거나, 병합하지 않을 수도 있습니다. 버그를 올릴 때는 LORE 버전, 실행한 명령이나 도구 호출, 기대한 결과를 적어 주세요.

## 라이선스

[MIT](../../LICENSE). [외부 구성요소 고지](../../THIRD_PARTY_NOTICES.md)와 [변경 기록](../../CHANGELOG.md)을 참고하세요.
