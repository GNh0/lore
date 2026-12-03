# Beacon Station

여울극저온연구센터 시험동 장비 모니터링 프로그램입니다. 칠러와 가스 패널 측정값을 수집해 로컬 SQL Server에 저장하고, 경보 관리·중앙 허브 전송·보고서 출력을 제공합니다.

## 동작 개요
- 장비 측정값은 5초마다 수집합니다.
- 모든 경보는 발생 즉시 담당자에게 메일로 통보됩니다.
- 보고서 작업기(beacon-rw)는 TCP 9310 포트에서 요청을 받는 서비스입니다.
- 교정 이력 화면에서도 목록을 CSV로 내보낼 수 있습니다.

## 빌드
```
dotnet build Beacon.sln
```

## 설정 (App.config)
- `StationId` : 스테이션 식별자
- `PollIntervalSec` : 수집 주기(초)
- `ArchiveHour` : 보관 작업 실행 시각
- `ArchiveKeepDays` : 측정값 보관 일수
- `AlertMailEnabled` : 경보 메일 사용 여부
- `CentralHubUrl` : 중앙 허브 주소
- `HubApiKey` : 중앙 허브 인증 키
- `ChillerLinkEndpoint` : 칠러 변환기 주소
- `GasPanelLine` : 가스 패널 직렬 라인
- `ModbusLine` : 구 Modbus 직렬 라인
- `ReportShareDir` : 보고서·목록 공유 폴더
- `VendorLogPath` : 업체 로그(ChillView) 폴더
- `AlertRelayServer` : 메일 중계 서버
- `AlertRelayPort` : 메일 중계 포트
- `AlertRelayUser` : 메일 중계 사용자
- `AlertRelayPassword` : 메일 중계 비밀번호
- `AlertFrom` : 발신 메일 주소
- `LogDir` : 로컬 로그 폴더
- `WorkerExe` : 보고서 작업기 실행 파일
- `WorkerPort` : 작업기 포트
- `LegacyFtpHost` : 구 FTP 서버
