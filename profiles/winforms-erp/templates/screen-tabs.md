# {key} {name}

<!-- One field per row and one sentence per cell. 입력: 가능 / 불가 / 자동 / 팝업. 필수: 예 / 아니요; use 예 only for a field with a matching blocking row. -->

## 개요

{누가 어떤 업무를 마치는 화면인지 한 문장으로 적습니다.}

**주의 사항**
- {작업 순서 또는 업무상 제한을 적습니다.}

데이터: {주요 테이블과 업무상 의미를 적습니다.}

### 화면 구성

{어떤 보기에서 어떤 일을 하는지 한 문장으로 적습니다.}

| 탭 | 하는 일 | 언제 열리나 |
| --- | --- | --- |

<!-- lore:views -->
## {view_heading}

<!-- lore:toolbar -->
### 공통 도구 모음

<!-- Add one column for every view when actions differ by view. Use view names without 탭. -->

| 번호 | 이름 | 하는 일 | 관련 |
| --- | --- | --- | --- |
<!-- /lore:toolbar -->

### 기능

| 번호 | 이름 | 하는 일 | 관련 |
| --- | --- | --- | --- |

### 목록

| 번호 | 이름 | 하는 일 | 관련 |
| --- | --- | --- | --- |

| 항목 | 필드명 | 입력 | 필수 | 비고 |
| --- | --- | --- | --- | --- |

#### 입력 항목: {입력 패널 이름}

| 번호 | 이름 | 하는 일 | 관련 |
| --- | --- | --- | --- |

| 항목 | 필드명 | 입력 | 필수 | 비고 |
| --- | --- | --- | --- | --- |

### 입력 규칙

<!-- Optional: use bullets for defaults, automatic calculations, pasting and when editing is locked. -->
<!-- /lore:views -->

## 조회 조건

{사용자가 어떤 조건으로 무엇을 찾는지 적습니다.}

데이터: {조회에 사용하는 데이터를 적습니다.}

| 항목 | 필드명 | 입력 | 필수 | 비고 |
| --- | --- | --- | --- | --- |

## 조회 제외 조건

{어떤 조건에서 결과에 나오지 않는지 적습니다.}

- {결과에서 빠지는 조건이나 빈 결과일 때의 동작을 적습니다.}

## 저장 항목

{언제 어떤 업무 내용이 확정되는지 적습니다.}

데이터: {저장하는 데이터를 적습니다.}

- {신규 저장 또는 기존 내용 수정으로 무엇이 달라지는지 적습니다.}

## 제한 및 오류

{어느 단계에서 저장을 막는지 한 문장으로 적습니다.}

<!-- Use 주의 사항 here for differences between screen and routine checks or a success that changes nothing. -->

<!-- Keep the table header even when there are no blocking cases. Match every populated 상황 cell to a ledger finding row. -->

| 상황 | 메시지 | 막는 곳 | 이유 |
| --- | --- | --- | --- |

## 데이터 흐름

{입력·확정 결과가 어느 다음 업무로 이어지는지 적습니다.}

## 개발 참고

{유지보수 시 확인할 이벤트와 메서드를 적고, 관련 설정이나 리소스가 있을 때만 덧붙입니다.}

| 확인 대상 | 위치 |
| --- | --- |

- {트랜잭션, 전달 데이터 또는 로그 등 구현 세부 사항은 한 항목에 한 가지씩 적습니다.}

## 변경 이력

최초 작성: {날짜}, 근거: 소스와 루틴 본문
