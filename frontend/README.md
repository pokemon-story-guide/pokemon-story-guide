# Frontend

React + Vite + TypeScript로 만든 프론트엔드입니다.

## 실행 방법

화면의 포켓몬·장소·트레이너 정보는 백엔드 API에서 받으므로, **백엔드 서버를 먼저 켭니다** (`backend/api/README.md` 참고, 기본 http://127.0.0.1:8000).

```bash
cd frontend
npm install        # 처음 한 번, 라이브러리 바뀔 때
npm run dev        # http://localhost:5173
npm run build      # 타입 검사 후 배포용 빌드
npm test           # 모의 전투 엔진 회귀 테스트 (vitest, 실제 @pkmn/sim으로 실행)
```

- `/api/...` 요청은 Vite가 백엔드로 넘깁니다 (`vite.config.ts`의 proxy). 백엔드 주소가 다르면 환경 변수 `API_TARGET`으로 바꿉니다.
- 백엔드가 꺼져 있으면 각 화면에 "정보를 불러오지 못했어요" 오류 화면과 [다시 시도] 버튼이 나옵니다.

## 폴더 구조

```text
src/config/menuItems.ts   메인 메뉴 항목(이름, 설명, 경로) 정의
src/config/               화면 설정 (지도 좌표·이동 mapGraph, 트레이너 화면 설정 trainerGroups, 스토리 진행 순서 storyProgress)
src/api/                  백엔드 API 연결 (응답 타입, useApi, 트레이너 묶음)
src/components/           공통 컴포넌트 (DesignFrame, LeaderFlags, EliteIntro, UnlockTrack, StatusView, MenuList)
src/pages/                화면 단위 파일 (trainers/ 아래는 트레이너 정보 화면, battle/ 아래는 모의 전투 화면)
src/battle/               모의 전투 로직 (engine: 전투 엔진 @pkmn/sim 연결, events: 화면 이벤트, effects: 기술 이펙트, sendout: 몬스터볼 내보내기·돌려보내기, bgm: 배틀 BGM(음악 파일), sfx: 맞는 소리·대결 시작 소리)
src/mainBgm.ts            모든 화면의 메인 BGM (첫 입력 때 시작, 대결 중에는 멈췄다가 끝나면 이어서)
src/lib/gameSave.ts       게임 버전(블랙·화이트, 위쪽 바의 PokéNav 로고를 누르면 전환)과 세이브 묵데이터(관장을 누르면 그 시점의 세이브)
src/lib/progress.ts       스토리 진행 상태(열린 체육관·챔피언 해금·깬 N 스토리·버전), 진행 상태 API(/api/progress, Redis)에 저장
src/lib/unlock.ts         자동 잠금 해제 (관장을 고르면 다음 관장, 사천왕 4명을 고르면 챔피언, 진행에 맞춰 N 스토리. 열리는 효과는 화면에 돌아왔을 때)
src/lib/storyAvailability.ts, storyRecommendations.ts  추천 포켓몬의 스토리 순서 (그 상대 전에 구할 수 있는 포켓몬 → 나중에 구하는 포켓몬, 같은 묶음 안에서는 추천 점수 순)
src/components/battle/    모의 전투 컴포넌트 (포켓몬 고르기 창, HP 상자, 기술 메뉴)
src/styles/battle.css     모의 전투 전용 스타일
src/data/                 화면용 이미지·효과음·지도 데이터 (src/data/README.md, BGM 파일은 src/data/battle/bgm/README.md)
public/trainer-images/    인물 그림 (서버 배포 화면에서도 보이도록 저장소에 포함)
src/styles/theme.css      디자인 토큰 (색, 글꼴, 간격). 디자인 확정 시 여기만 수정
src/styles/app.css        화면 구조 스타일 (토큰 변수만 사용)
src/styles/game-theme.css 게임 분위기 테마 (DS 화면 느낌의 배경·패널·버튼·글씨, design.css 다음에 불러와 겉모습만 덮어씀)
src/assets/               로고, 배경 등 이미지 (디자인 확정 후 추가)
```

## 디자인 적용 방법

- 색, 글꼴, 간격은 `src/styles/theme.css`의 변수로만 관리합니다. 값을 바꾸면 전체 화면에 반영됩니다.
- 로고와 배경은 `src/pages/MainMenuPage.tsx`의 `main-menu__logo` 영역과 `theme.css`의 주석 위치에 연결합니다.

## 기능 화면 연결 방법

- 메뉴 이름과 경로는 `src/config/menuItems.ts`에서 관리합니다.
- 화면은 `src/pages/`에 기능별 페이지로 만들고 `src/App.tsx`의 라우트에 연결합니다.
- API 연결은 `src/api/`에 있습니다.
  - `client.ts`: 응답 타입(백엔드 스키마와 같은 모양), 요청 함수, 화면용 훅(`useApi`)
  - `trainers.tsx`: 트레이너 목록과 화면 묶음(체육관 번호, 사천왕, 챔피언, N)
- 백엔드 응답 모양이 바뀌면 `src/api/client.ts`의 타입부터 맞춥니다. 프론트에 데이터 복사본을 두지 않습니다.
- 서버에 없는 화면 전용 정보만 프론트에 둡니다: 지도 좌표(`src/data/map/`), 체육관 시티 이름·버전 전용 인물(`src/config/trainerGroups.ts`), 타입 상성표(`src/data/pokemon/type_chart.json`).
- 스토리 진행 순서(`src/config/storyProgress.ts`)는 서버에 진행 순서 API가 없어 임시로 둡니다. 상대 파티 화면의 추천 포켓몬과 대결하기의 상대 추천 탭이 "그 상대 전에 잡을 수 있는 포켓몬"부터 보여 줄 때 씁니다. 서버에 생기면 지우고 API로 바꿉니다.
  - 시작 포켓몬은 세이브 묵데이터와 같은 뚜꾸리로 봅니다: 1번째 관장은 콘, 꿈터 선물은 야나프, 다른 시작 포켓몬은 구할 수 없음.
  - 장소보다 늦게 잡히는 포켓몬(파도타기·낚시로만, 파도타기로 가는 고레벨 풀숲, 선물)은 `src/data/story/encounter-stages.json`(PokeAPI 블랙·화이트 출현 데이터로 생성, `scripts/build_encounter_stages.py`)을 씁니다.
  - 버전 전용 포켓몬(고디탱·유니란·벌차이·수리둥보 계열)은 위쪽 바 로고로 고른 버전의 것만 구할 수 있다고 봅니다.
